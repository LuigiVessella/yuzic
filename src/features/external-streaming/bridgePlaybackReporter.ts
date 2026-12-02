import type { BackendEvent } from '@/features/player/backend';
import type { MediaItem } from '@/features/player/mediaItem';
import {
  activateBridgeTrack, BridgeError, cancelBridgeTrack, getBridgeLease, renewBridgeLease, reportBridgePlayback, waitForBridgeAudio,
  type BridgeConnection, type BridgeListenBrainzMode,
} from '@/providers/integration/externalStreaming/client';
import { log } from '@/features/diagnostics/log';
import type { AutoplayTrace } from '@/features/diagnostics/autoplay';

const UPDATE_INTERVAL_MS = 5_000;
const FIRST_UPDATE_MS = 1_000;
// The engine sends a progress observation every second. Discard runtime
// suspension and other gaps where audible playback cannot be established.
const MAX_SAMPLE_GAP_MS = 2_500;

type OpenSession = {
  connection: BridgeConnection;
  sessionId: string;
  durationMs: number;
  listenedMs: number;
  acknowledgedMs: number;
  acknowledgedDurationMs: number;
  lastAttemptAt: number | null;
  playingSinceSample: number | null;
  committed: boolean;
  activated: boolean;
  started: boolean;
  retired: boolean;
  expired?: boolean;
  selectionId?: string;
  promotion?: Promise<boolean>;
  activationController?: AbortController;
  closing: boolean;
  flushPending: boolean;
  readMode: (() => BridgeListenBrainzMode) | null;
  uncertain: boolean;
  inFlight?: Promise<void>;
  trace?: AutoplayTrace;
};

function milliseconds(seconds: number) {
  return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : 0;
}

export function createBridgePlaybackReporter(now = () => performance.now()) {
  const sessions = new Map<string, OpenSession>();
  const releases = new Map<string, { session: OpenSession; final: Promise<boolean>; recovery?: Promise<boolean> }>();

  async function remove(session: OpenSession) {
    try {
      await cancelBridgeTrack(session.connection, session.sessionId);
      session.trace?.('bridge-release', { outcome: 'released' });
      return true;
    } catch {
      session.trace?.('bridge-release', { outcome: 'unconfirmed' });
      return false;
    }
  }

  function send(session: OpenSession, flush: boolean) {
    const listenedMs = Math.floor(session.listenedMs);
    const { lastAttemptAt, durationMs } = session;
    if (!session.activated || session.expired || !session.readMode || !listenedMs || session.uncertain ||
      (listenedMs <= session.acknowledgedMs && durationMs === session.acknowledgedDurationMs)) return;
    if (!flush && (listenedMs < FIRST_UPDATE_MS ||
      (lastAttemptAt !== null && now() - lastAttemptAt < UPDATE_INTERVAL_MS))) return;
    if (session.inFlight) {
      session.flushPending ||= flush;
      return;
    }
    session.lastAttemptAt = now();
    const listenBrainzMode = session.readMode();
    session.trace?.('bridge-reporting', { outcome: 'sending', listenedMs, listenBrainzMode });
    session.inFlight = reportBridgePlayback(session.connection, session.sessionId, { listenedMs, durationMs, listenBrainzMode })
      .then(result => {
        session.acknowledgedMs = Math.max(result.listenedMs, session.acknowledgedMs);
        session.acknowledgedDurationMs = durationMs;
        log.integration.info('bridge playback acknowledgement', {
          listenedMs, durationMs, listenBrainzMode, historyRecorded: result.historyRecorded, scrobbleEligible: result.scrobbleEligible,
        });
        session.trace?.('bridge-reporting', { outcome: 'acknowledged', listenedMs,
          historyRecorded: result.historyRecorded, scrobbleEligible: result.scrobbleEligible });
      })
      // A transient failure is retried using the newest cumulative value.
      .catch(error => {
        session.uncertain = error instanceof BridgeError && error.code === 'UPSTREAM_PLAYBACK_UNCERTAIN';
        if (error instanceof BridgeError && error.code === 'NOT_FOUND') session.expired = true;
        log.integration.info('bridge playback failed', {
          listenedMs, durationMs, listenBrainzMode, status: error instanceof BridgeError ? error.status : undefined,
        });
        session.trace?.('bridge-reporting', { outcome: session.uncertain ? 'uncertain' : 'failed',
          status: error instanceof BridgeError ? error.status : undefined });
      })
      .finally(() => {
        session.inFlight = undefined;
        const pending = session.flushPending;
        session.flushPending = false;
        if (pending && !session.closing) send(session, true);
      });
  }

  async function close(session: OpenSession): Promise<boolean> {
    session.closing = true;
    await session.promotion;
    await session.inFlight;
    if (session.expired) return true;
    send(session, true);
    await session.inFlight;
    // Leave the server's expiry to clean up if its final update could not be
    // delivered, instead of deleting a session whose history is still pending.
    if (!session.readMode || !Math.floor(session.listenedMs) ||
      (session.acknowledgedMs >= Math.floor(session.listenedMs) && session.acknowledgedDurationMs === session.durationMs)) {
      return remove(session);
    }
    return false;
  }

  function releaseDetached(mediaId: string) {
    const releasing = releases.get(mediaId);
    if (releasing) return releasing.final;
    const session = sessions.get(mediaId);
    if (!session?.committed) return Promise.resolve(!session);
    sessions.delete(mediaId);
    const release = close(session);
    releases.set(mediaId, { session, final: release });
    // Keep recent completions so the continuation can join a release started
    // first by the bridged queue-change event.
    if (releases.size > 32) {
      const oldest = releases.keys().next().value;
      if (oldest) releases.delete(oldest);
    }
    return release;
  }

  function activate(mediaId: string) {
    const session = sessions.get(mediaId);
    if (!session?.committed || !session.started || session.retired) return Promise.resolve(false);
    if (session.activated) return Promise.resolve(true);
    if (session.promotion) return session.promotion;
    const selectionId = session.selectionId;
    if (!selectionId) return Promise.resolve(false);
    const controller = new AbortController();
    session.activationController = controller;
    session.trace?.('bridge-activation', { outcome: 'sending' });
    session.promotion = activateBridgeTrack(session.connection, session.sessionId, selectionId, controller.signal)
      .then(() => true)
      .catch(async () => {
        // A lost response cannot authorise another occurrence. Inspect the
        // existing session and accept only its own active or retiring selection.
        const status = await waitForBridgeAudio(session.connection, session.sessionId, new AbortController().signal, () => {})
          .catch(() => null);
        return Boolean((status?.active || status?.retiring) && status.selectedSource?.selectionId === selectionId);
      })
      .then(confirmed => {
        session.activationController = undefined;
        session.activated = confirmed;
        session.trace?.('bridge-activation', { outcome: confirmed ? 'activated' : 'unconfirmed' });
        if (confirmed && !session.closing) send(session, false);
        return confirmed;
      });
    return session.promotion;
  }

  return {
    isActive(mediaId: string) {
      const session = sessions.get(mediaId);
      return Boolean(session?.committed && session.activated && !session.expired);
    },
    async maintainActive(mediaId: string) {
      const session = sessions.get(mediaId);
      if (!session?.committed || !session.activated || session.expired) return;
      try {
        const lease = await getBridgeLease(session.connection, session.sessionId);
        if (sessions.get(mediaId) === session && lease.idleRemainingMs <= 10 * 60_000) {
          await renewBridgeLease(session.connection, session.sessionId);
        }
      } catch (error) {
        if (error instanceof BridgeError && error.code === 'NOT_FOUND') session.expired = true;
      }
    },
    register(
      mediaId: string, connection: BridgeConnection, sessionId: string, durationSeconds: number,
      readMode: (() => BridgeListenBrainzMode) | null = () => 'disabled',
      selectionId?: string, trace?: AutoplayTrace, identity?: { occurrenceId: string; queueOccurrenceId?: string },
    ) {
      const sessionTrace: AutoplayTrace | undefined = trace && ((stage, fields) => trace(stage, {
        ...identity, mediaId, bridgeSessionId: sessionId, bridgeSelectionId: selectionId, ...fields,
      }));
      sessions.set(mediaId, {
        connection, sessionId, durationMs: milliseconds(durationSeconds), listenedMs: 0,
        acknowledgedMs: 0, acknowledgedDurationMs: 0, lastAttemptAt: null, playingSinceSample: null,
        committed: false, activated: !selectionId, started: false, retired: false, selectionId,
        closing: false, flushPending: false, readMode, uncertain: false, trace: sessionTrace,
      });
      sessionTrace?.('bridge-registration');
    },

    commit(mediaId: string) {
      const session = sessions.get(mediaId);
      if (!session) return;
      session.committed = true;
      if (session.activated) send(session, false);
      else if (session.started) void activate(mediaId);
    },

    activate,
    discard(mediaId: string) {
      sessions.get(mediaId)?.activationController?.abort();
      sessions.delete(mediaId);
    },

    observe({ mediaId, playing, durationSeconds, closesStretch, listenedMs, retired }: Extract<BackendEvent, { type: 'bridgePlaybackSample' }>) {
      const session = sessions.get(mediaId);
      if (!session || session.retired) return;
      // A truncated file can report its short physical length as duration.
      // Never lower the musical duration and thereby shorten scrobble eligibility.
      session.durationMs = Math.max(session.durationMs, milliseconds(durationSeconds));
      const time = now();
      const previous = session.playingSinceSample;
      if (!session.started && (playing || (listenedMs !== undefined && Number.isSafeInteger(listenedMs) && listenedMs > 0))) {
        session.started = true;
        session.trace?.('bridge-first-observation', { mediaId, listenedMs, playing });
      }
      if (retired) session.retired = true;
      session.playingSinceSample = playing && listenedMs === undefined ? time : null;
      if (listenedMs !== undefined) {
        if (Number.isSafeInteger(listenedMs) && listenedMs >= 0) session.listenedMs = Math.max(listenedMs, session.listenedMs);
      } else if (previous !== null && (playing || closesStretch)) {
        const elapsed = time - previous;
        if (elapsed > 0 && elapsed <= MAX_SAMPLE_GAP_MS) session.listenedMs += elapsed;
      }
      if (!session.committed) return;
      if (session.started && !session.activated) void activate(mediaId);
      send(session, !playing);
    },

    reconcileQueue(queue: MediaItem[]) {
      for (const [mediaId, session] of sessions) {
        if (!session.committed || queue.some(item => item.mediaId === mediaId)) continue;
        void releaseDetached(mediaId);
      }
    },
    async waitForRelease(mediaId: string, nativeQueue: MediaItem[]) {
      if (nativeQueue.some(item => item.mediaId === mediaId)) return false;
      const final = releaseDetached(mediaId);
      const release = releases.get(mediaId);
      if (await final) return true;
      if (!release) return false;
      if (!release.session.uncertain && release.session.readMode &&
        release.session.acknowledgedMs < Math.floor(release.session.listenedMs)) return false;
      // A retired slot must be reclaimed once detached. Join the final report
      // and issue a bounded DELETE without retrying the listening event.
      release.recovery ??= remove(release.session);
      return release.recovery;
    },

    async hasExpired(mediaId: string) {
      const session = releases.get(mediaId)?.session;
      if (!session) return false;
      try {
        await getBridgeLease(session.connection, session.sessionId);
        return false;
      } catch (error) {
        return error instanceof BridgeError && error.code === 'NOT_FOUND';
      }
    },
  };
}

export type BridgePlaybackReporter = ReturnType<typeof createBridgePlaybackReporter>;
