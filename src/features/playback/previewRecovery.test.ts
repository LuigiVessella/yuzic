import { capturePreviewRecovery } from './previewRecovery';
import { createPlaybackSession } from './playbackSession';
import type { PlayableResource } from './playableResource';

const resource = (id: string, contentKind: 'song' | 'preview' | 'externalStream' = 'song'): PlayableResource => ({
  song: { localId: id, nativeId: id, contentKind } as PlayableResource['song'],
  streamUrl: 'https://example.test/track',
});

it.each([false, true])('restores a library queue after a failed preview (was playing: %s)', playing => {
  const session = createPlaybackSession();
  const queue = [resource('a'), resource('b')];
  const preview = resource('preview', 'preview');
  session.setQueue(queue);
  session.setActive(1, queue[1]);
  session.setShuffleMode('shuffle');
  session.setIsPlaying(playing);
  session.beginPlaybackIntent();
  const recovery = capturePreviewRecovery(session, preview.song.localId, 17);
  session.markQueueReplaced();
  session.setQueue([preview]);
  session.setActive(0, preview);

  expect(recovery?.restore()).toEqual({ queue, index: 1, position: 17, playing });
  expect(session.currentResource()).toBe(queue[1]);
  expect(session.shuffleMode()).toBe('shuffle');
  expect(recovery?.restore()).toBeUndefined();
});

it('cannot restore over a newer playback intent', () => {
  const session = createPlaybackSession();
  const library = resource('library');
  const preview = resource('preview', 'preview');
  session.setQueue([library]);
  session.setActive(0, library);
  session.beginPlaybackIntent();
  const recovery = capturePreviewRecovery(session, preview.song.localId, 17);
  session.setQueue([preview]);
  session.setActive(0, preview);
  session.beginPlaybackIntent();
  expect(recovery?.restore()).toBeUndefined();
  expect(session.currentResource()).toBe(preview);
});
