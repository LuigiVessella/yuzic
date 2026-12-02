import type { PlayerBackend } from '@/features/player/backend';
import type { MediaItem } from '@/features/player/mediaItem';
import type { PlayableResource } from '@/features/playback/playableResource';
import type { Song } from '@/domain/entities/Song';
import type { LocalId } from '@/domain/identity/LocalId';
import type { ListenerModel } from '@/features/listening/listenerModel';
import { entityKey } from '@/features/listening/listenerKey';
import { playableOnly } from '@/features/playback/playableResource';
import { normalizeName } from '@/domain/identity/matching';
import { recordingReference, type PendingRecording } from './recordingReference';
import { musicMatch, songIdentity } from '@/domain/identity/musicIdentity';
import { buildFillRequest, remainingAfterCurrent } from './autoplayFill';
import { tagSegment, type QueueSegment } from './playingQueue';
import type { QueueFillProvider } from './queueProviders';
import { reportRecommendation } from '@/features/diagnostics/recommendations';
import { detailOf } from '@/features/diagnostics/errorDetail';
import type { Fields } from '@/features/diagnostics/record';
import { autoplayFailure, autoplayTrace, type AutoplayTrace } from '@/features/diagnostics/autoplay';
import { observeDiscoveryBatch, type DiscoveryStatus } from './discoveryStatus';

/**
 * Extending a queue with tracks nobody chose.
 *
 * Two features share almost all of this and differ only in where the new
 * tracks go:
 *
 * - **Autoplay** appends when the queue runs low, so the music does not stop.
 *   The added stretch is tagged `autoplay-fill` — Smart Shuffle reads that tag
 *   to tell what was never part of the listener's selection.
 * - **Smart Shuffle** is a one-shot injection: fetch related tracks and
 *   shuffle them through the *rest* of the queue, leaving the already-played
 *   prefix alone. Someone who has heard six tracks of an album has heard them,
 *   and reshuffling those six would replay them.
 *
 * Both go through `fetchExtension`, which is the part with the identity trap
 * in it — see below.
 */
export interface AutoplayDeps {
  backend: () => PlayerBackend;
  /** Ordered by preference: the similarity service when connected, native similarity otherwise. */
  providers: () => QueueFillProvider[];
  queue: () => PlayableResource[];
  setQueue: (resources: PlayableResource[]) => void;
  segments: () => QueueSegment[];
  setSegments: (segments: QueueSegment[]) => void;
  currentIndex: () => number;
  resolvePlayableSong: (song: Song) => PlayableResource | null;
  /**
   * Reorder a fetched batch by how well it fits this listener.
   *
   * The provider decides *which* tracks are candidates — it knows the music.
   * This decides the order they go in, from the listener's own history, which
   * the provider knows nothing about. Injected rather than imported so this
   * coordinator stays free of the store and the whole policy stays testable
   * on its own; see `features/listening/listeningRanking`.
   *
   * Reordering only. A batch comes back the same length it went in, so a thin
   * history can never empty a queue.
   */
  /**
   * What is known about this listener.
   *
   * One dependency rather than a ranker and a shuffler, because both ask the
   * same question — *what order suits this person* — for different purposes,
   * and keeping them apart is how two features end up with two opinions about
   * what a skip is worth. A function rather than a value: the model is rebuilt
   * whenever the log grows and this coordinator outlives that. Injected, so
   * this file stays free of the store. See `features/listening/listenerModel`.
   */
  listener: () => ListenerModel;
  toMediaItems: (resources: PlayableResource[]) => MediaItem[];
  bumpQueue: () => void;
  /** Hand a whole queue to the player. Smart Shuffle replaces rather than appends. */
  loadQueue: (
    resources: PlayableResource[],
    startIndex: number,
    play: boolean,
    seekToPosition?: number
  ) => Promise<void>;
  logWarning: (message: string, fields?: Fields) => void;
  playbackGeneration?: () => number;
  playbackScope?: () => string;
  queueGeneration?: () => number;
  canFillSingle?: () => boolean;
  pendingQueue?: () => readonly PendingRecording[];
  stageRecordings?: (entries: PendingRecording[]) => void;
  canStageExternal?: () => boolean;
  setDiscoveryStatus?: (status?: DiscoveryStatus) => void;
  singleCandidates?: (seed: Song, signal: AbortSignal, listener: ListenerModel, recent: Song[], exclude: Song[], trace: AutoplayTrace) => Promise<Song[]>;
  radioCandidates?: (seed: Song, signal?: AbortSignal) => Promise<Song[]>;
}

interface AutoplayCoordinator {
  /** Top the queue up if it is running low. Safe to call on every track change. */
  fillQueueIfLow: () => Promise<void>;
  /**
   * Whether a fill is in flight.
   *
   * `shouldFillQueue` asks, because a fill takes a network round trip and the
   * track changes that trigger one arrive more than once inside it. The guard
   * inside `fillQueueIfLow` makes the second call harmless either way; this
   * lets the caller skip deciding at all, and — more to the point — means
   * there is no second copy of this flag anywhere to fall out of step.
   */
  isFilling: () => boolean;
  /** Shuffle related tracks through what is left of the queue. */
  injectSmartShuffleTracks: (wasPlaying: boolean, savedPosition: number) => Promise<void>;
  /** Try configured similarity providers for the given seed in order. */
  relatedTo: (song: Song, count: number, signal?: AbortSignal) => Promise<PlayableResource[]>;
  setRadioSeed: (seed: Song, contextId: string) => void;
  clearRadio: () => void;
  hasRadio: () => boolean;
  setSingleSeed: (seed: Song, contextId: string, signal: AbortSignal) => void;
  confirmSingle: (contextId: string) => void;
  clearSingle: () => void;
  hasSingle: () => boolean;
}

export function createAutoplayCoordinator(deps: AutoplayDeps): AutoplayCoordinator {
  /**
   * A fill already in flight.
   *
   * Closure state rather than a provider ref, because nothing else has any
   * business reading it. It is a re-entry guard: a fill takes a network round
   * trip, and the track changes that trigger it can easily arrive twice inside
   * one — which would append the same tracks twice.
   */
  let filling: symbol | undefined;
  let radio: { seed: Song; contextId: string; seen: Set<LocalId>; controller: AbortController } | undefined;
  let single: {
    seed: Song; contextId: string; scope?: string; controller: AbortController; ready: boolean;
    pool?: PendingRecording[]; seen: Song[]; emptyBatches: number; nextBatchAt: number; ordinal: number;
    trace: AutoplayTrace;
    lastStop?: string;
    batchLimitation?: DiscoveryStatus;
    emptyStatus?: DiscoveryStatus;
    retry?: ReturnType<typeof setTimeout>;
  } | undefined;
  const activeSingle = () => single && deps.segments().some(({ source }) =>
    'contextId' in source && source.contextId === single?.contextId) ? single : undefined;
  const clearSingle = () => {
    if (single) filling = undefined;
    clearTimeout(single?.retry);
    single?.controller.abort();
    single = undefined;
    deps.setDiscoveryStatus?.();
  };
  function stopSingle(selection: NonNullable<typeof single>, reason: string) {
    if (selection.lastStop === reason) return;
    selection.lastStop = reason;
    selection.trace('coordinator-stop', { reason });
  }
  const activeRadio = () => radio && deps.segments().some(({ source }) => 'contextId' in source && source.contextId === radio?.contextId)
    ? radio : undefined;

  /**
   * Ask a provider for more tracks, and turn them into something playable.
   *
   * The identity trap is in the two id arguments and they are not the same
   * kind. Seeds go out as `nativeId`, because both providers hand them
   * straight to a server that only knows its own ids. Exclusions are matched
   * on `localId`, because a queue can hold tracks from more than one origin at
   * once and two origins can easily both call something `42` — excluding on
   * the native id would drop the wrong track.
   */
  const fetchExtension = async (
    provider: QueueFillProvider,
    recentSongs: { song: Song }[],
    excludeLocalIds: Iterable<LocalId | undefined>,
    count: number,
    onEmpty?: (outcome: 'no-candidates' | 'no-playable-candidates') => void,
  ): Promise<PlayableResource[]> => {
    const extension = await provider.fetchExtension({
      recentSongs: recentSongs.map(entry => ({
        nativeId: entry.song.nativeId,
        artistName: entry.song.artist?.name,
      })),
      excludeIds: new Set([...excludeLocalIds].filter((id): id is LocalId => Boolean(id))),
      count,
    });
    const playable = playableOnly(
      extension
        .map(deps.resolvePlayableSong)
        .filter((resource): resource is PlayableResource => Boolean(resource))
    );
    if (!playable.length) onEmpty?.(extension.length ? 'no-playable-candidates' : 'no-candidates');
    return playable;
  };

  /**
 * How a queue entry is named to the listener model.
 *
 * Through `entityKey`, which is the same function the log is written with. This
 * was briefly `localId` — which also carries provenance and reads tidier — and
 * that was a silent bug: the log is keyed `serverId:nativeId`, so every lookup
 * missed, the model reported knowing nothing about everything, and each of
 * these orderings quietly became the identity. Nothing threw and every gate
 * passed.
 */
const keyOfResource = (resource: PlayableResource): string => entityKey(resource.song);

/**
 * The tracks both features start from, or an empty list if there is nothing to add.
 *
 * Every tier is asked in turn until one answers with something playable. This
 * used to ask only the first, and an empty answer from it ended the queue:
 * similar-songs is empty for any track its source does not know, and on the
 * last track of a queue nothing ever asks again.
 */
  const nextTracks = async (): Promise<PlayableResource[]> => {
    const request = buildFillRequest(deps.queue(), deps.currentIndex());
    let fetched: PlayableResource[] = [];
    let lastError: unknown = null;
    let answered = false;
    for (const provider of deps.providers().filter(p => p.isAvailable())) {
      try {
        fetched = await fetchExtension(
          provider,
          request.recentResources,
          deps.queue().map(resource => resource.song.localId),
          request.count
        );
        answered = true;
      } catch (error) {
        lastError = error;
        deps.logWarning('queue fill failed', { provider: provider.id, detail: detailOf(error) });
        continue;
      }
      if (fetched.length) break;
    }
    // Every tier failing is worth the caller's warning. A tier answering with
    // nothing is not: the end of what the library can suggest is the ordinary
    // end of a queue, and rethrowing an earlier tier's error over it made that
    // log "Autoplay fill failed" on a night that worked exactly as designed.
    if (!fetched.length && lastError && !answered) throw lastError;
    // The track the queue is continuing from, which is what a habit is
    // measured against — "you play B after A" needs to know what A was.
    const after = deps.queue()[deps.currentIndex()] ?? null;
    return deps.listener().order(fetched, keyOfResource, 'continue', {
      after: after ? keyOfResource(after) : null,
    });
  };

  async function relatedTo(song: Song, count: number, signal?: AbortSignal,
    exclude: Iterable<LocalId> = [song.localId]): Promise<PlayableResource[]> {
    for (const provider of deps.providers()) {
      if (signal?.aborted) break;
      if (provider.id === 'library') continue;
      if (!provider.isAvailable()) {
        reportRecommendation(provider.id, 'song-radio', 'unavailable');
        continue;
      }
      try {
        const tracks = await fetchExtension(provider, [{ song }], exclude, count, outcome => {
          if (!signal?.aborted) reportRecommendation(provider.id, 'song-radio', outcome);
        });
        if (signal?.aborted) break;
        if (tracks.length) return tracks;
      } catch (error) {
        if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) break;
        reportRecommendation(provider.id, 'song-radio', 'network-error');
      }
    }
    return [];
  }

  async function nextRadioTracks(radioSession: NonNullable<typeof radio>) {
    const request = buildFillRequest(deps.queue(), deps.currentIndex());
    const exclude = new Set([...radioSession.seen, ...request.excludeIds]);
    const signal = radioSession.controller.signal;
    const songs = await deps.radioCandidates?.(radioSession.seed, signal) ?? [];
    if (signal?.aborted) return [];
    const fromLabs = playableOnly(songs.filter(song => !exclude.has(song.localId))
      .map(deps.resolvePlayableSong).filter((track): track is PlayableResource => !!track));
    const recent = request.recentResources.slice(-2).map(track => track.song.artist.localId);
    const after = request.recentResources.at(-1);
    const picked: PlayableResource[] = [];
    const recordingId = (song: Song) => song.externalIds.mbid || song.localId;
    const recordings = new Set(deps.queue().map(resource => recordingId(resource.song)));
    const add = (candidates: PlayableResource[]) => {
      const ordered = deps.listener().order(candidates, keyOfResource, 'continue', {
        after: after ? keyOfResource(after) : null,
      });
      for (const track of ordered) {
        if (picked.length >= request.count) break;
        const artist = track.song.artist.localId;
        if (recent.length >= 2 && recent.slice(-2).every(id => id === artist)) continue;
        const key = recordingId(track.song);
        if (exclude.has(track.song.localId) || recordings.has(key)) continue;
        exclude.add(track.song.localId);
        recordings.add(key);
        picked.push(track);
        recent.push(artist);
      }
    };
    add(fromLabs);
    if (!picked.length) add(await relatedTo(radioSession.seed, request.count * 2, signal, exclude));
    if (!picked.length) reportRecommendation('library', 'song-radio', 'no-playable-candidates');
    return picked;
  }

  async function nextSingleTracks(selection: NonNullable<typeof single>) {
    const { signal } = selection.controller;
    const playable: PlayableResource[] = [];
    const pending: PendingRecording[] = [];
    const queue = deps.queue();
    const previousPending = deps.pendingQueue?.() ?? [];
    const availablePending = previousPending.filter(item => item.reference.state !== 'unavailable').length;
    let slots = 4 - remainingAfterCurrent(queue.length + availablePending, deps.currentIndex());
    if (slots <= 0 || queue.length + previousPending.length >= 256) {
      stopSingle(selection, slots <= 0 ? 'queue-full' : 'queue-limit');
      return { playable, pending };
    }
    const consumed = selection.seen.map(songIdentity);
    const remaining = selection.pool?.filter(entry => !consumed.some(other => musicMatch(entry.reference.recording, other)));
    const needsBatch = !remaining || (remaining.length <= 3 && selection.emptyBatches < 2 && Date.now() >= selection.nextBatchAt);
    if (needsBatch) {
      const recent = queue.slice(Math.max(0, deps.currentIndex() - 3), deps.currentIndex() + 1).map(item => item.song);
      deps.setDiscoveryStatus?.('loading');
      selection.trace('batch-start', { batchSize: 16, retryAfterEmpty: selection.emptyBatches });
      const batch = observeDiscoveryBatch(selection.trace);
      let songs: Song[];
      try {
        songs = await deps.singleCandidates?.(selection.seed, signal, deps.listener(), recent, [...selection.seen], batch.observe) ?? [];
      } catch (error) {
        batch.observe('provider-result', autoplayFailure(error));
        songs = [];
      }
      if (signal.aborted) return { playable, pending };
      selection.batchLimitation = batch.limitation();
      const known = [...consumed, ...(remaining ?? []).map(entry => entry.reference.recording)];
      const fresh = songs.filter(song => {
        const identity = songIdentity(song);
        if (known.some(other => musicMatch(identity, other))) return false;
        known.push(identity);
        return true;
      });
      selection.trace('batch-candidates', { candidates: songs.length, afterDeduplication: fresh.length, duplicateCount: songs.length - fresh.length });
      selection.emptyBatches = fresh.length ? 0 : selection.emptyBatches + 1;
      selection.nextBatchAt = Date.now() + 30_000 * Math.max(1, selection.emptyBatches);
      selection.pool = [...(remaining ?? []), ...fresh.map(song => ({
        song, contextId: selection.contextId,
        reference: recordingReference(song, `${selection.contextId}:next:${selection.ordinal++}`, 'autoplay', 'unresolved'),
      }))].slice(0, 16);
    }
    if (deps.canFillSingle?.() === false) return { playable, pending };
    const previous = [...deps.queue(), ...(deps.pendingQueue?.() ?? [])];
    const available = previous.filter(item => item.reference?.state !== 'unavailable').length;
    slots = Math.max(0, 4 - remainingAfterCurrent(available, deps.currentIndex()));
    const seen = [...selection.seen.map(songIdentity), ...previous.map(item => item.reference?.recording ?? songIdentity(item.song))];
    const recentArtists = previous.slice(-5).map(item => normalizeName(item.song.artist.name));
    let duplicates = 0, artistLimit = 0, audioUnavailable = 0, externalDisabled = 0;
    for (const entry of selection.pool ?? []) {
      if (playable.length + pending.length === slots) break;
      const { song, reference } = entry;
      const identity = reference.recording;
      const artist = normalizeName(song.artist.name);
      if (seen.some(other => musicMatch(identity, other))) { duplicates++; continue; }
      if (recentArtists.slice(-5).filter(name => name === artist).length >= 2) { artistLimit++; continue; }
      const resource = song.provenance.origin === 'server' && song.contentKind === 'song' ? deps.resolvePlayableSong(song) : null;
      if (resource && playableOnly([resource]).length) {
        if (previousPending.length || pending.length) pending.push(entry);
        else playable.push({ ...resource, reference: { ...reference, state: 'ready' } });
      } else if (song.provenance.origin === 'integration' && song.contentKind !== 'externalStream') {
        if (!deps.canStageExternal?.()) { externalDisabled++; continue; }
        pending.push(entry);
      } else { audioUnavailable++; continue; }
      recentArtists.push(artist);
      seen.push(identity);
    }
    if (needsBatch || playable.length || pending.length) {
      selection.trace('queue-filter', {
        localReady: playable.length, references: pending.length, duplicates, artistLimit, audioUnavailable, externalDisabled,
      });
    }
    selection.emptyStatus = selection.batchLimitation
      ?? (externalDisabled ? 'external-disabled' : audioUnavailable ? 'audio-unavailable'
        : selection.seen.length > 1 ? 'exhausted' : 'no-candidates');
    return { playable, pending };
  }

  const coordinator: AutoplayCoordinator = {
    setSingleSeed(seed, contextId, signal) {
      clearSingle();
      filling = undefined;
      if (signal.aborted) return;
      const controller = new AbortController();
      // The first candidate request belongs to the playback intent until a new
      // queue commits. Later refills belong to the already-committed selection.
      const stop = () => {
        if (!single?.pool && single?.controller === controller) controller.abort();
      };
      signal.addEventListener('abort', stop, { once: true });
      controller.signal.addEventListener('abort', () => signal.removeEventListener('abort', stop), { once: true });
      single = { seed, contextId, scope: deps.playbackScope?.(), controller, ready: false, seen: [seed],
        emptyBatches: 0, nextBatchAt: 0, ordinal: 0, trace: autoplayTrace(contextId) };
    },
    confirmSingle(contextId) {
      if (single?.contextId === contextId) single.ready = true;
    },
    clearSingle,
    hasSingle: () => Boolean(activeSingle()),
    isFilling: () => Boolean(filling),
    setRadioSeed(seed, contextId) {
      radio?.controller.abort();
      filling = undefined;
      radio = { seed, contextId, seen: new Set([seed.localId]), controller: new AbortController() };
    },
    clearRadio() {
      if (radio) filling = undefined;
      radio?.controller.abort();
      radio = undefined;
    },
    hasRadio: () => Boolean(activeRadio()),
    relatedTo,

    async fillQueueIfLow() {
      if (filling || deps.queue()[deps.currentIndex()]?.song.contentKind === 'preview') return;
      const attempt = Symbol();
      filling = attempt;
      const selection = activeSingle();
      let mutating = false;
      try {
        // What this fill is a continuation *of*. Asking the tiers takes
        // several round trips, and a listener can start something else in
        // that time — tap an album, switch server, clear the queue. The
        // tracks coming back were chosen from the queue as it was, so
        // appending them to whatever is playing now drops a stranger's
        // records onto the end of it. Advancing a track is fine and common,
        // which is why this asks whether the anchor is still *in* the queue
        // rather than still current.
        const anchor = deps.queue()[deps.currentIndex()] ?? null;
        const scope = deps.playbackScope?.();
        const queueGeneration = deps.queueGeneration?.();

        const radioSession = activeRadio();
        if (selection && (!selection.ready || selection.scope !== scope || deps.canFillSingle?.() === false)) {
          stopSingle(selection, !selection.ready ? 'seed-handoff-pending' : selection.scope !== scope ? 'scope-changed' : 'autoplay-not-eligible');
          deps.setDiscoveryStatus?.();
          return;
        }
        const { playable, pending } = selection ? await nextSingleTracks(selection) : {
          playable: radioSession ? await nextRadioTracks(radioSession) : await nextTracks(), pending: [],
        };
        if (filling !== attempt || scope !== deps.playbackScope?.() || radioSession !== activeRadio() ||
          selection !== activeSingle() || (selection && (selection.controller.signal.aborted || deps.canFillSingle?.() === false)) ||
          queueGeneration !== deps.queueGeneration?.() ||
          (anchor && !deps.queue().some(resource => resource.song.localId === anchor.song.localId))) {
          selection?.trace('queue-rejected', { reason: 'stale-response' });
          deps.logWarning('autoplay fill discarded', { reason: 'the queue it was filling is gone' });
          return;
        }
        if (!playable.length && !pending.length) {
          if (selection) {
            const atEnd = deps.queue().length - 1 <= deps.currentIndex() &&
              !deps.pendingQueue?.().some(item => item.reference.state !== 'unavailable');
            if (atEnd) {
              deps.setDiscoveryStatus?.(selection.emptyStatus);
              stopSingle(selection, selection.emptyStatus ?? 'no-candidates');
              if (selection.emptyStatus === 'temporarily-unavailable' && selection.emptyBatches === 1 &&
                Date.now() < selection.nextBatchAt && !selection.retry) {
                selection.retry = setTimeout(() => {
                  selection.retry = undefined;
                  if (selection === activeSingle() && queueGeneration === deps.queueGeneration?.()) void coordinator.fillQueueIfLow();
                }, Math.max(0, selection.nextBatchAt - Date.now()));
              }
            } else deps.setDiscoveryStatus?.();
          }
          return;
        }

        const insertAt = deps.queue().length;
        mutating = true;
        if (selection) selection.seen.push(...[...playable, ...pending].map(track => track.song));
        if (radioSession) playable.forEach(track => radioSession.seen.add(track.song.localId));
        deps.stageRecordings?.(pending);
        if (playable.length) {
          deps.setQueue([...deps.queue(), ...playable]);
          deps.setSegments(tagSegment(deps.segments(), insertAt, playable.length, {
            kind: 'autoplay-fill',
            contextId: selection?.contextId ?? radioSession?.contextId ?? `autoplay-${insertAt}`,
          }));
          deps.backend().addMediaItems(deps.toMediaItems(playable));
        }
        deps.bumpQueue();
        if (selection) {
          selection.lastStop = undefined;
          deps.setDiscoveryStatus?.();
          selection.trace('queue-commit', { added: playable.length + pending.length, native: playable.length,
            unresolved: pending.length, external: pending.filter(entry => entry.song.provenance.origin === 'integration').length });
        }
      } catch (error) {
        // Autoplay failing is the music stopping at the end of the queue,
        // which is also what happens without the feature. Not worth a toast.
        if (selection) {
          selection.trace(mutating ? 'queue-mutation-error' : 'discovery-error', autoplayFailure(error));
          if (selection === activeSingle()) {
            deps.setDiscoveryStatus?.(mutating ? 'audio-unavailable' : 'temporarily-unavailable');
          }
        } else deps.logWarning('autoplay fill failed', { detail: detailOf(error) });
      } finally {
        if (filling === attempt) filling = undefined;
      }
    },

    async injectSmartShuffleTracks(wasPlaying: boolean, savedPosition: number) {
      try {
        const generation = deps.playbackGeneration?.();
        const playable = await nextTracks();
        if (!playable.length || generation !== deps.playbackGeneration?.()) return;

        // The prefix is what has already been heard, and it stays put:
        // reshuffling it would replay tracks the listener has just finished.
        const played = deps.queue().slice(0, deps.currentIndex() + 1);
        const remaining = deps.queue().slice(deps.currentIndex() + 1);
        const shuffled = deps.listener().order(
          [...remaining, ...playable],
          keyOfResource,
          'shuffle',
        );
        const full = [...played, ...shuffled];

        deps.setQueue(full);
        // One segment over the whole thing. After a smart shuffle there is no
        // album or playlist left to speak of — the tracks are interleaved —
        // and claiming otherwise would have Smooth Transitions drawing
        // boundaries through a deliberately continuous mix.
        deps.setSegments([{
          startIndex: 0,
          length: full.length,
          source: { kind: 'user', contextId: 'smart-shuffled', contextType: 'adhoc' },
        }]);
        deps.bumpQueue();
        // Reloaded rather than appended, and resumed where it was: the queue
        // after the current track is entirely different now.
        await deps.loadQueue(full, deps.currentIndex(), wasPlaying, savedPosition);
      } catch (error) {
        deps.logWarning('smart shuffle inject failed', { detail: detailOf(error) });
      }
    },
  };
  return coordinator;
}
