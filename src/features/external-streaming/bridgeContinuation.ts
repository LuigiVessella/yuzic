import type { Song } from '@/domain/entities/Song';
import { autoplayFailure, autoplayTrace, type AutoplayTrace } from '@/features/diagnostics/autoplay';
import { isPlayable, type PlayableResource } from '@/features/playback/playableResource';
import type { PlaybackSession } from '@/features/playback/playbackSession';
import type { PendingRecording } from '@/features/playback/recordingReference';
import type { BackendEvent, PlayerBackend } from '@/features/player/backend';
import type { MediaItem } from '@/features/player/mediaItem';
import { BridgeError } from '@/providers/integration/externalStreaming/client';
import type { BridgePlaybackReporter } from './bridgePlaybackReporter';
import { bridgeRecoveryTrace, createBridgeRetirement, discardProjectedSuccessor, projectBridgeSuccessor,
  releaseUnplayedBridge, watchFutureBridgeLease } from './bridgeRetirement';
import { bridgeEvidenceFields, requireBridgeCompatibility } from './bridgeSourceEvidence';
import type { useBridgePlayback } from './useBridgePlayback';

type Prepare = ReturnType<typeof useBridgePlayback>['prepareSuccessor'];
type Prepared = Awaited<ReturnType<Prepare>>;
type Slot = {
  controller: AbortController;
  entry: PendingRecording;
  occurrenceId: string;
  anchor: string;
  trace: AutoplayTrace;
  generation: number;
  intent: number;
  prepared?: Prepared;
  phase: 'preparing' | 'ready' | 'queued' | 'activating';
  leaseTimer?: ReturnType<typeof setInterval>;
  trigger: 'selection' | 'next' | 'recovery' | 'prefetch';
  manual?: boolean;
  pendingIndex: number;
};

const MAX_ATTEMPTS = 3;
const RECOVERY_MS = 120_000;

export function createBridgeContinuation({
  session, backend, prepare, confirmAmbiguous, buildItem, resolveLocal, reporter, enabled, refill,
}: {
  session: PlaybackSession;
  backend: PlayerBackend;
  prepare: Prepare;
  confirmAmbiguous?: (signal: AbortSignal) => Promise<boolean>;
  buildItem: (resource: PlayableResource) => MediaItem;
  resolveLocal: (song: Song) => PlayableResource | null;
  reporter: BridgePlaybackReporter;
  enabled: () => boolean;
  refill: () => void | Promise<void>;
}) {
  let slot: Slot | undefined;
  let lastMediaId: string | undefined;
  let playing = false;
  let suspended = false;
  let switchingIntent = false;
  let jumping = false;
  let requested: { id?: string; play: boolean; timer: ReturnType<typeof setTimeout> } | undefined;
  let recovery: { timer: ReturnType<typeof setTimeout>; refill: 'idle' | 'loading' | 'done'; expires: number } | undefined;
  let restart: ReturnType<typeof bridgeRecoveryTrace>;
  let failedAttempts = 0;
  const rejectedOccurrences = new Set<string>();
  const retirement = createBridgeRetirement(session, backend, reporter, pump);

  function forget(request: Slot) {
    if (slot !== request) return;
    slot = undefined;
    request.controller.abort();
    clearInterval(request.leaseTimer);
  }

  function stopPending(restore = false) {
    const request = slot;
    if (!request) return;
    forget(request);
    const prepared = request.prepared;
    if (!prepared) return;
    if (request.phase === 'preparing' || request.phase === 'ready') {
      releaseUnplayedBridge(prepared.connection, prepared.sessionId, request.trace);
    } else {
      discardProjectedSuccessor(session, backend, reporter, prepared.resource.song.localId,
        restore && request.generation === session.queueGeneration() ? { entry: request.entry, index: request.pendingIndex } : undefined);
    }
  }

  function clearWait() {
    clearTimeout(recovery?.timer);
    clearTimeout(requested?.timer);
    recovery = undefined;
    requested = undefined;
    session.setContinuationStatus();
  }

  function cancel() {
    suspended = true;
    restart = undefined;
    clearWait();
    stopPending(true);
  }

  function unavailable(state: 'unavailable' | 'intervention-required' = 'unavailable') {
    cancel();
    session.setContinuationStatus({ state });
  }

  function failSelection(id: string) {
    clearTimeout(requested?.timer);
    requested = undefined;
    stopPending();
    session.setPendingUnavailable(id);
    session.setContinuationStatus(recovery ? { state: 'waiting' } : undefined);
    pump();
  }

  function disable() {
    clearWait();
    const projected = slot?.phase === 'queued' || slot?.phase === 'activating';
    if (!projected || slot?.prepared?.resource.song.localId !== backend.getActiveMediaItem()?.mediaId) stopPending();
  }

  function nextCandidate(id = requested?.id) {
    return session.pendingQueue().find(({ reference, song }) => {
      if (id) return reference.occurrenceId === id;
      if (reference.state !== 'unavailable' && !rejectedOccurrences.has(reference.occurrenceId)) return true;
      const local = resolveLocal(song);
      return local && isPlayable(local);
    });
  }

  const expected = (id: string) => nextCandidate()?.reference.occurrenceId === id;

  async function jump(id: string, play: boolean, intent: number, anchor: string, ref?: Slot) {
    if (jumping) return;
    jumping = true;
    try {
      await backend.whenTransportSettles?.();
      if (suspended || !enabled() || session.playbackGeneration() !== intent || lastMediaId !== anchor || session.currentResource()?.song.localId !== anchor || (ref && slot !== ref)) return;
      const index = session.queue().findIndex(item => item.reference?.occurrenceId === id);
      if (index < 0) return;
      if (recovery) restart = bridgeRecoveryTrace(session, index, id, recovery.expires - RECOVERY_MS);
      if (backend.getActiveMediaItemIndex() !== index) backend.skipToIndex(index);
      if (play && session.mayPlayOnHandoff()) backend.play();
      clearWait();
    } finally { jumping = false; }
  }

  async function start(entry: PendingRecording, anchor: string) {
    const trigger = requested?.id ? 'selection' : requested ? 'next' : recovery ? 'recovery' : 'prefetch';
    const request: Slot = {
      controller: new AbortController(), entry, occurrenceId: entry.reference.occurrenceId, anchor,
      trace: autoplayTrace(entry.contextId, entry.reference.occurrenceId),
      generation: session.queueGeneration(), intent: session.playbackGeneration(), phase: 'preparing', trigger,
      manual: Boolean(requested), pendingIndex: 0,
    };
    slot = request;
    const started = performance.now();
    const wallStarted = Date.now();
    request.trace('bridge-preparation', { outcome: 'started', trigger, automaticAttempt: trigger === 'selection' ? undefined : failedAttempts + 1 });
    try {
      const prepared = await prepare(entry.song, request.controller.signal);
      if (slot !== request) {
        request.trace('bridge-preparation', { outcome: 'stale-response' });
        releaseUnplayedBridge(prepared.connection, prepared.sessionId, request.trace);
        return;
      }
      request.prepared = prepared;
      request.phase = 'ready';
      if (!enabled() || !isCurrent(request) || lastMediaId !== anchor || !expected(request.occurrenceId)) {
        stopPending();
        clearWait();
        return;
      }
      request.trace('bridge-ready', { preparationMs: Math.round(prepared.readyAt - started), elapsedMs: Date.now() - wallStarted });
      request.trace('bridge-source', bridgeEvidenceFields(prepared.compatibility, prepared.ready.selectedSource));
      const compatible = prepared.compatibility.outcome === 'compatible';
      const confirmed = prepared.compatibility.outcome === 'ambiguous' && requested?.id === request.occurrenceId &&
        confirmAmbiguous && await confirmAmbiguous(request.controller.signal);
      if (slot !== request) return;
      if (!isCurrent(request) || !enabled() || !expected(request.occurrenceId)) { stopPending(); clearWait(); return; }
      requireBridgeCompatibility(prepared.compatibility, confirmed);
      const selectionId = prepared.ready.selectedSource?.selectionId;
      if (!selectionId) throw new BridgeError('AMBIGUOUS_SOURCE');
      const mediaId = prepared.resource.song.localId;
      request.pendingIndex = session.pendingQueue().findIndex(row => row.reference.occurrenceId === request.occurrenceId);
      reporter.register(mediaId, prepared.connection, prepared.sessionId, prepared.resource.song.durationSeconds,
        compatible ? prepared.listenMode : null, selectionId, request.trace,
        { occurrenceId: prepared.occurrenceId, queueOccurrenceId: request.occurrenceId });
      if (!projectBridgeSuccessor(session, backend, buildItem, entry, prepared.resource)) {
        reporter.discard(mediaId); stopPending(); return;
      }
      reporter.commit(mediaId);
      request.phase = 'queued';
      request.leaseTimer = watchFutureBridgeLease(prepared.connection, prepared.sessionId, request.controller.signal, () => {
        if (slot !== request) return; stopPending(true); pump();
      });
      request.trace('native-projection', {
        outcome: 'queued',
        preparationAndProjectionMs: Math.round(performance.now() - started),
        readyToProjectionMs: Math.round(performance.now() - prepared.readyAt),
      });
      if (requested || recovery) await jump(request.occurrenceId, requested?.play ?? true, request.intent, anchor, request);
    } catch (error) {
      if (slot !== request) return;
      if (!enabled() || !isCurrent(request) || session.currentResource()?.song.localId !== anchor) {
        stopPending();
        return;
      }
      const explicit = requested?.id === request.occurrenceId;
      const failure = error instanceof BridgeError ? error : undefined;
      const reason = failure?.code;
      if (reason === 'AMBIGUOUS_SOURCE' || reason === 'INCOMPATIBLE_SOURCE') rejectedOccurrences.add(request.occurrenceId);
      const countsTowardBudget = !explicit || request.trigger !== 'selection';
      if (countsTowardBudget) failedAttempts++;
      request.trace('bridge-preparation', { ...autoplayFailure(error), reason, trigger: request.trigger,
        explicit, countsTowardBudget, automaticFailures: failedAttempts });
      if (failure?.requiresConnectionChange) return unavailable('intervention-required');
      if (failure?.retryablePreparation && !requested && !recovery) {
        stopPending();
        session.setContinuationStatus({ state: 'retryable', occurrenceId: request.occurrenceId });
        return;
      }
      if (explicit) { failSelection(request.occurrenceId); return; }
      stopPending();
      session.removePending(request.occurrenceId);
      pump();
    }
  }

  function isCurrent(request: Slot) {
    return request.generation === session.queueGeneration() && request.intent === session.playbackGeneration();
  }

  async function activate(request: Slot, prepared: Prepared) {
    request.phase = 'activating';
    const mediaId = prepared.resource.song.localId;
    const confirmed = await reporter.activate(mediaId);
    if (slot !== request || lastMediaId !== mediaId) return;
    forget(request);
    if (!confirmed) { failedAttempts = MAX_ATTEMPTS; return; }
    clearWait();
    retirement.observeCurrent(mediaId, request.anchor);
    if (enabled()) void refill();
  }

// Rientro da background: attiva il brano ponte pronto nel motore nativo.
function reconcileAfterResume(): void {
  const backendActive = backend.getActiveMediaItem();
  if (!backendActive) return;
  if (slot && slot.phase === 'queued' && slot.prepared &&
    slot.prepared.resource.song.localId === backendActive.mediaId) {
    lastMediaId = backendActive.mediaId;
    playing = true;
    void activate(slot, slot.prepared);
  }
}

  function pump() {
    const anchor = lastMediaId;
    if (!enabled() || suspended || !anchor || session.currentResource()?.song.localId !== anchor ||
      (!playing && !requested && !recovery)) return;
    if (!requested && session.repeatMode() !== 'off') return;
    if (recovery && Date.now() >= recovery.expires) { unavailable(); return; }
    if (slot) {
      if (slot.phase === 'queued' && (requested || recovery)) {
        void jump(slot.occurrenceId, requested?.play ?? true, slot.intent, anchor, slot);
      }
      return;
    }
    if (!requested && session.currentIndex() !== session.queue().length - 1) return;
    const current = session.currentResource()?.song;
    if (current?.contentKind === 'externalStream' && !reporter.isActive(anchor)) return;
    if (!requested?.id && failedAttempts >= MAX_ATTEMPTS) { if (recovery || requested) unavailable(); return; }
    const next = nextCandidate();
    if (!next) {
      if (requested) { unavailable(); return; }
      if (!recovery) { void refill(); return; }
      if (recovery.refill === 'loading') return;
      if (recovery.refill === 'done') { clearWait(); return; }
      const waiting = recovery;
      waiting.refill = 'loading';
      void Promise.resolve(refill()).finally(() => {
        if (recovery !== waiting) return;
        waiting.refill = 'done';
        pump();
      }).catch(() => {});
      return;
    }
    const library = resolveLocal(next.song);
    if (library && isPlayable(library)) {
      if (projectBridgeSuccessor(session, backend, buildItem, next, library) && (requested || recovery)) {
        void jump(next.reference.occurrenceId, requested?.play ?? true, session.playbackGeneration(), anchor);
      }
      return;
    }
    if (!retirement.occupied()) void start(next, anchor);
  }

  const unsubscribe = session.subscribeTransport(event => {
    if (switchingIntent) return;
    if (event === 'intent' || requested || recovery) {
      suspended = true;
      restart = undefined;
      clearWait();
      if (slot?.phase === 'preparing' || slot?.phase === 'ready') stopPending();
    }
  });
  let queueVersion = session.getSnapshot().queueVersion;
  let queueGeneration = session.queueGeneration();
  const unsubscribeQueue = session.subscribe(() => {
    const generation = session.queueGeneration();
    if (generation !== queueGeneration) {
      queueGeneration = generation;
      rejectedOccurrences.clear();
    }
    const version = session.getSnapshot().queueVersion;
    if (version === queueVersion) return;
    queueVersion = version;
    const id = requested?.id;
    if (id && !nextCandidate(id) && !session.queue().some(row => row.reference?.occurrenceId === id)) cancel();
    if (slot && (slot.generation !== session.queueGeneration() ||
      (slot.phase === 'preparing' && !expected(slot.occurrenceId)))) stopPending();
    void Promise.resolve().then(pump);
  });

  function recoverEnd(mediaId: string) {
    if (!enabled() || (lastMediaId && mediaId !== lastMediaId) || mediaId !== session.currentResource()?.song.localId ||
      !session.mayPlayOnHandoff() || suspended || !session.pendingQueue().length && !slot) return false;
    lastMediaId = mediaId;
    playing = false;
    if (!recovery) {
      recovery = { expires: Date.now() + RECOVERY_MS, refill: 'idle', timer: setTimeout(unavailable, RECOVERY_MS) };
      session.setContinuationStatus({ state: 'waiting', occurrenceId: requested?.id });
    }
    pump();
    return true;
  }

  return {
    cancel,
    disable,
    recoverEnd,
    reconcileAfterResume,
    dispose() { unsubscribe(); unsubscribeQueue(); suspended = true; clearWait(); stopPending(true); },
    advance(id?: string) {
      if (!enabled() || (requested && requested.id === id) || (id && !nextCandidate(id))) return;
      const play = session.mayPlayOnHandoff();
      clearWait();
      suspended = false;
      lastMediaId = session.currentResource()?.song.localId;
      switchingIntent = true;
      const intent = session.beginPlaybackIntent();
      switchingIntent = false;
      session.setPlayOnHandoff(play);
      requested = { id, play, timer: setTimeout(() => id ? failSelection(id) : unavailable(), RECOVERY_MS) };
      if (slot && slot.phase !== 'ready' && expected(slot.occurrenceId)) { slot.intent = intent.generation; slot.manual = true; }
      else stopPending(true);
      session.setContinuationStatus({ state: 'preparing', occurrenceId: id });
      pump();
    },
    observe(event: BackendEvent) {
      if (event.type === 'positionSample' && event.playing && event.mediaId === restart?.id) {
        restart.trace('recovery-engine-playing', { elapsedMs: Date.now() - restart.endedAt });
        restart = undefined;
      }
      if (event.type === 'positionSample' && event.playing && slot?.phase === 'queued' &&
        slot.prepared?.resource.song.localId === event.mediaId && slot.generation === session.queueGeneration()) {
        lastMediaId = event.mediaId;
        playing = true;
        failedAttempts = 0;
        suspended = false;
        slot.trace('native-playback', { outcome: 'advancing' });
        void activate(slot, slot.prepared);
        return;
      }
      if (!enabled()) { disable(); return; }
      if (session.repeatMode() !== 'off' && !slot?.manual && !requested) { clearWait(); stopPending(true); return; }
      if (slot && (slot.generation !== session.queueGeneration() ||
        (slot.phase === 'preparing' && (!isCurrent(slot) || !expected(slot.occurrenceId))))) {
        stopPending();
      }
      if (event.type === 'stateChange') {
        if (event.nativeStatus === 'idle') { cancel(); return; }
        if (event.nativeStatus === 'paused' && (requested?.play || recovery)) { cancel(); return; }
        playing = event.playing;
      }
      if (event.type === 'queueEnded') { recoverEnd(event.mediaId); return; }
      if (event.type !== 'positionSample') return;
      retirement.check();
      playing = event.playing;
      if (lastMediaId !== event.mediaId) {
        if (slot?.phase === 'preparing' && slot.anchor !== event.mediaId) { clearWait(); stopPending(); }
        if (slot?.phase === 'activating' && slot.prepared?.resource.song.localId !== event.mediaId) stopPending();
        lastMediaId = event.mediaId;
        failedAttempts = 0;
        suspended = false;
        if (!requested && !recovery) session.setContinuationStatus();
      }
      if (event.playing) retirement.observeCurrent(event.mediaId);
      pump();
    },
  };
}
