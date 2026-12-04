import type { Track } from 'yuzic-engine';
import type { BackendEvent } from './backend';
import { reconcileQueue, shadowNamesTrack, type Shadow } from './engineBackend';

/**
 * Keeping the backend's shadow of the queue level with the engine's.
 *
 * Split from `createEngineBackend` as one concern: the engine is the
 * authority on the queue, the shadow is the app's synchronous copy of it, and
 * everything here is about the moments the two can disagree — an engine
 * reporting a change the app did not make, a queue a car started before the
 * app was listening, and a track change that names a track the shadow does not
 * hold yet.
 */
export function createEngineQueueSync(deps: {
  load: () => { getQueue(): Promise<Track[]>; getActiveIndex(): Promise<number> };
  getShadow: () => Shadow;
  setShadow: (shadow: Shadow) => void;
  emit: (event: BackendEvent) => void;
}) {
  const { load, getShadow, setShadow, emit } = deps;

  /**
   * Take the queue back from the engine, then tell the app it moved.
   *
   * The shadow's edits are predictions of calls already made, and a
   * prediction is only good until the engine says otherwise. `queueChange` is
   * it saying otherwise — and it is also the only way the app hears about a
   * change it did not make: a remote command from the lock screen or the car,
   * a track the engine dropped because it could not be opened, a queue
   * restored into a fresh JavaScript context.
   *
   * The event is emitted *after* the shadow has been replaced, so a listener
   * that reacts by calling `getQueue()` gets the engine's answer rather than
   * the stale prediction it was sent to correct. Emitting first would make
   * this event actively misleading.
   *
   * Failure is silence rather than an error. The queue the app is showing is
   * the one it last set, which is wrong only if the engine has since changed
   * it — and a reconciliation that could not read the engine has nothing
   * better to offer, while a thrown error here would surface as a playback
   * failure the listener's music never actually had.
   *
   * Resolves true when the engine's queue was taken, false when it was not.
   */
  async function reconcileWithEngine(
    { onlyIntoEmptyShadow = false }: { onlyIntoEmptyShadow?: boolean } = {}
  ): Promise<boolean> {
    try {
      const api = load();
      const before = getShadow().queue;
      const [tracks, activeIndex] = await Promise.all([api.getQueue(), api.getActiveIndex()]);
      // See `adoptEngineQueue` below for why a setup-time read may only fill
      // a shadow that is still empty.
      if (onlyIntoEmptyShadow && (getShadow().queue.length > 0 || tracks.length === 0)) return false;
      if (getShadow().queue !== before) return false;
      setShadow(reconcileQueue(getShadow(), tracks, activeIndex));
    } catch {
      return false;
    }
    emit({ type: 'queueChange' });
    return true;
  }

  /**
   * Realign a non-empty shadow with the engine when JavaScript returns.
   *
   * The engine keeps playing while JavaScript is suspended, and the events
   * that would have told the app so reach no listener. `adoptEngineQueue`
   * only fills an empty shadow, so a return over a populated one kept a stale
   * active index until the next transition — the app showed the wrong song
   * over the engine's music. This asks the engine once, on the foreground
   * return the caller signals, and takes only what the engine owns:
   * membership, order and the active index. The app's items — resolved URLs,
   * headers, ephemeral Bridge resources — are kept by id, never re-resolved.
   *
   * A snapshot is ignored when a queue edit or a live transition landed during
   * the read: that state is newer than the answer being applied. An empty
   * answer is never taken as a clear, for the same reason `adoptEngineQueue`
   * refuses one — the engine may simply not have received the app's queue yet.
   *
   * When the index moves, the outgoing figures become the left track's own
   * last-known playhead, with no listened figure: the true ones went with the
   * suspended events, and reusing the previous transition's would file one
   * track's listen against another. The playhead understates what was heard
   * while suspended — an undercount, never a double report.
   */
  async function reconcileAfterResume(): Promise<void> {
    try {
      const api = load();
      const before = getShadow();
      const [tracks, activeIndex] = await Promise.all([api.getQueue(), api.getActiveIndex()]);
      const current = getShadow();
      if (current.queue !== before.queue || current.activeIndex !== before.activeIndex) return;
      if (tracks.length === 0) return;
      const next = reconcileQueue(current, tracks, activeIndex);
      const queueChanged = next.queue.length !== current.queue.length
        || next.queue.some((item, at) => item.mediaId !== current.queue[at]?.mediaId);
      const indexChanged = next.activeIndex !== current.activeIndex;
      if (!queueChanged && !indexChanged) return;
      setShadow(indexChanged
        ? { ...next, outgoingProgress: current.progress, outgoingListenedSec: undefined }
        : next);
      if (queueChanged) emit({ type: 'queueChange' });
      if (indexChanged) emit({ type: 'trackChange', index: next.activeIndex });
    } catch {
      // Silence, as reconcileWithEngine: a read that failed has nothing better
      // to offer than the queue the app is already showing.
    }
  }

  /**
   * Take a queue the engine already holds when this context starts listening.
   *
   * The car can start playback before the app's JavaScript hears anything —
   * a selection plays natively, and its events reach no listener while the
   * runtime is asleep. Without this the app woke up believing nothing was
   * queued, and the persisted-queue restore then loaded last session's queue
   * over the one the car was playing.
   *
   * Only into an empty shadow, and only a non-empty answer: calls the app
   * made before setup finished are replayed right after this read goes out,
   * so an engine that answers "empty" here may simply not have received them
   * yet, and taking that answer would wipe a queue the app is about to set.
   *
   * A queue taken this way is followed by the track change that started it.
   * That change went to no listener, and it is the only thing that sets what
   * is playing: without it the app showed the queue with nothing playing,
   * over the car's music, until the next track.
   */
  function adoptEngineQueue() {
    void reconcileWithEngine({ onlyIntoEmptyShadow: true }).then(adopted => {
      if (adopted) emit({ type: 'trackChange', index: getShadow().activeIndex });
      markEngineQueueKnown();
    });
  }

  /** See `PlayerBackend.engineQueueKnown`. Also reached when setup fails, so nothing waits forever. */
  let engineQueueChecked = false;
  function markEngineQueueKnown() {
    if (engineQueueChecked) return;
    engineQueueChecked = true;
    emit({ type: 'engineQueueKnown' });
  }

  /** Report a track change once the shadow can say what the track is — see `shadowNamesTrack`. */
  function reportTrackChange(index: number, id: string | null | undefined) {
    if (shadowNamesTrack(getShadow(), index, id)) {
      emit({ type: 'trackChange', index });
      return;
    }
    void reconcileWithEngine().then(adopted => {
      const current = getShadow();
      if (adopted && (!id || current.queue[current.activeIndex]?.mediaId === id)) {
        emit({ type: 'trackChange', index: current.activeIndex });
      }
    });
  }

  function recoverNativeTrack(id: string) {
    const shadow = getShadow();
    const index = shadow.queue.findIndex(item => item.mediaId === id);
    if (index < 0 || shadow.queue.findIndex((item, at) => at > index && item.mediaId === id) >= 0) return false;
    if (shadow.activeIndex !== index) {
      setShadow({ ...shadow, activeIndex: index });
      emit({ type: 'trackChange', index });
    }
    return true;
  }

  return {
    reconcileWithEngine,
    reconcileAfterResume,
    adoptEngineQueue,
    markEngineQueueKnown,
    reportTrackChange,
    recoverNativeTrack,
    engineQueueKnown: () => engineQueueChecked,
  };
}
