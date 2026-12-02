import type { Song } from '@/domain/entities/Song';
import type { PlaybackIntent, PlaybackSession } from '@/features/playback/playbackSession';
import type { PlayableResource } from '@/features/playback/playableResource';
import type { PlayerBackend } from '@/features/player/backend';

type ReplaceOccurrence = (resource: PlayableResource, intent: PlaybackIntent) => Promise<boolean>;

/** Reopen a finished ephemeral occurrence while preserving the queue and its segments. */
export function listenForBridgeRepeat(
  backend: PlayerBackend,
  session: PlaybackSession,
  play: (song: Song, replace: ReplaceOccurrence) => Promise<void>,
  load: (queue: PlayableResource[], startIndex: number, play: boolean) => Promise<void>,
) {
  let requested: string | undefined;
  const canRepeat = () => session.mayPlayOnHandoff() &&
    (session.repeatMode() === 'one' || (session.repeatMode() === 'all' && session.queue().length === 1));
  return backend.addListener(event => {
    if (event.type !== 'queueEnded' || requested === event.mediaId || !canRepeat()) return;
    const finished = session.currentResource();
    if (!finished?.bridgeReplay || finished.song.localId !== event.mediaId) return;
    requested = event.mediaId;
    void play(finished.bridgeReplay, async (resource, intent) => {
      await backend.whenTransportSettles?.();
      if (intent.signal.aborted || session.currentResource() !== finished || !canRepeat()) return false;
      const index = session.currentIndex();
      const queue = [...session.queue()];
      queue[index] = resource;
      session.setQueue(queue);
      session.setActive(index, resource);
      session.bumpQueue();
      await load(queue, index, intent.shouldPlay());
      return true;
    });
  });
}
