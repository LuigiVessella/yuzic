import type { PlaybackSession } from './playbackSession';

/** Snapshot in memory while the native player tries to open an explicit preview. */
export function capturePreviewRecovery(session: PlaybackSession, previewId: string, position: number) {
  const queue = session.queue();
  const index = session.currentIndex();
  const current = queue[index];
  if (!current || queue.some(item => item.song.contentKind === 'externalStream' || item.song.contentKind === 'preview')) return;
  const generation = session.playbackGeneration();
  const segments = session.segments();
  const originalQueue = session.originalQueue();
  const shuffle = session.shuffleMode();
  const pending = [...session.pendingQueue()];
  const playing = session.isPlaying();
  const isCurrent = () => generation === session.playbackGeneration() &&
    session.currentResource()?.song.contentKind === 'preview' && session.currentResource()?.song.localId === previewId;
  return {
    previewId,
    isCurrent,
    restore() {
      if (!isCurrent()) return;
      session.markQueueReplaced();
      session.setQueue(queue);
      session.setSegments(segments);
      session.setOriginalQueue(originalQueue);
      session.setShuffleMode(shuffle);
      session.setActive(index, current);
      session.stageRecordings(pending);
      session.bumpQueue();
      return { queue, index, position, playing: playing && session.mayPlayOnHandoff() };
    },
  };
}
