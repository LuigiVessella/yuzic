import type { Song } from '@/domain/entities/Song';
import { createPlaybackSession } from '@/features/playback/playbackSession';
import type { BackendEvent, PlayerBackend } from '@/features/player/backend';
import { listenForBridgeRepeat } from './bridgeRepeat';

const song = { localId: 'original', title: 'Track' } as Song;
const finished = { song: { ...song, localId: 'external-1' as Song['localId'] }, streamUrl: 'previous', bridgeReplay: song };
const replay = { song: { ...song, localId: 'external-2' as Song['localId'] }, streamUrl: 'fresh', bridgeReplay: song };

function harness() {
  const session = createPlaybackSession();
  session.setQueue([finished]);
  session.setActive(0, finished);
  session.setRepeatMode('one');
  let dispatch!: (event: BackendEvent) => void;
  const backend = { addListener: (listener: typeof dispatch) => { dispatch = listener; return () => {}; } } as PlayerBackend;
  const load = jest.fn().mockResolvedValue(undefined);
  const play = jest.fn<Promise<void>, Parameters<Parameters<typeof listenForBridgeRepeat>[2]>>()
    .mockResolvedValue(undefined);
  listenForBridgeRepeat(backend, session, play, load);
  const ended = (mediaId: string = finished.song.localId) => dispatch({ type: 'queueEnded', mediaId });
  return { session, load, play, ended };
}

it('replaces only the finished occurrence and coalesces duplicate native endings', async () => {
  const { session, load, play, ended } = harness();
  ended('unrelated');
  ended();
  ended();
  expect(play).toHaveBeenCalledTimes(1);
  expect(play.mock.calls[0][0]).toBe(song);
  const intent = session.beginPlaybackIntent();
  expect(await play.mock.calls[0][1](replay, intent)).toBe(true);
  expect(session.queue()).toEqual([replay]);
  expect(load).toHaveBeenCalledWith([replay], 0, true);
});

it('does not replace the queue when a newer playback intent wins', async () => {
  const { session, load, play, ended } = harness();
  ended();
  const pending = session.beginPlaybackIntent();
  session.beginPlaybackIntent();
  expect(await play.mock.calls[0][1](replay, pending)).toBe(false);
  expect(load).not.toHaveBeenCalled();
});
