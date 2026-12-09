import type { Song } from '@/domain/entities/Song';

jest.mock('@/providers/registry/useApi', () => ({ useApi: () => ({}) }));
jest.mock('@/features/connectivity/useServerReachable', () => ({ useServerReachable: () => true }));
jest.mock('@/features/song/useSongsById', () => ({ useSongsById: () => new Map() }));
jest.mock('@/state/redux/selectors/statsSelectors', () => ({ selectSongPlayCounts: () => ({}) }));
jest.mock('@/features/playback/PlayingContext', () => ({}));
jest.mock('@/features/offline/DownloadContext', () => ({}));
jest.mock('@/features/listening/useListenerModel', () => ({}));
jest.mock('@/features/recommendations/useRecommendationCandidates', () => ({}));

import { chooseDailySeeds, rankLocalMix } from './useLocalMix';
import { integrationProvenance, serverProvenance } from '@/domain/identity/Provenance';
import { recommendationFromSong } from '@/features/recommendations/rankRecommendations';

const song = (id: string) => ({ localId: id, nativeId: id }) as Song;
const library = (...ids: string[]) => new Map(ids.map(id => [id, song(id)]));

it('lets both seed batches contribute before repeating a release and retains the original songs', () => {
  const track = (id: string, artist: string): Song => ({
    ...song(id), title: id, artist: { name: artist }, album: { title: artist },
    provenance: serverProvenance('library'), externalIds: {}, streamId: `stream-${id}`,
  } as Song);
  const first = track('One', 'Rkomi');
  const second = track('Two', 'Rkomi');
  const other = track('Three', 'Annalisa');
  expect(rankLocalMix([[first, second], [other, first]], [])).toEqual([first, other, second]);
});

it('blends CF with seed similarity and plays the local copy of a shared recording', () => {
  const track = (id: string, artist: string): Song => ({
    ...song(id), title: id, artist: { name: artist }, album: { title: artist },
    provenance: serverProvenance('library'), externalIds: { mbid: id }, contentKind: 'song', streamId: `stream-${id}`,
  } as Song);
  const owned = track('One', 'Rkomi');
  const sameAlbum = track('Two', 'Rkomi');
  const external = { ...track('Three', 'Daft Punk'), provenance: integrationProvenance('listenbrainz'), streamId: undefined };
  const duplicate = { ...owned, localId: song('outside').localId, provenance: external.provenance, streamId: undefined };
  const rows = [external, duplicate].map((item, rank) => recommendationFromSong(item, 'listenbrainz-collaborative', rank));
  expect(rankLocalMix([[owned, sameAlbum]], [], rows)).toEqual([owned, external, sameAlbum]);
});

/**
 * The local mix keeps its seeds for the day.
 *
 * A scrobble at the end of every song changed the play counts the seeds are
 * picked from, which re-picked them, changed the query key and re-fetched the
 * mix behind a skeleton at every track change.
 */
describe('chooseDailySeeds', () => {
  it('holds a chosen seed by its native catalogue key', () => {
    const seed = { ...song('native'), localId: song('scoped').localId };
    const index = new Map([['native', seed]]);
    const held = chooseDailySeeds(null, [seed], 'day', index);
    expect(chooseDailySeeds(held, [], 'day', index)).toBe(held);
  });
  it('keeps the held seeds when play counts suggest different ones on the same day', () => {
    const held = chooseDailySeeds(null, [song('a'), song('b')], 'Mon:0', library('a', 'b', 'c'));
    const next = chooseDailySeeds(held, [song('c'), song('a')], 'Mon:0', library('a', 'b', 'c'));
    expect(next).toBe(held);
    expect(next.seeds.map(s => s.localId)).toEqual(['a', 'b']);
  });

  it('picks again on a new day or a manual refresh', () => {
    const held = chooseDailySeeds(null, [song('a'), song('b')], 'Mon:0', library('a', 'b', 'c'));
    expect(chooseDailySeeds(held, [song('c')], 'Tue:0', library('a', 'b', 'c')).seeds.map(s => s.localId)).toEqual(['c']);
    expect(chooseDailySeeds(held, [song('c')], 'Mon:1', library('a', 'b', 'c')).seeds.map(s => s.localId)).toEqual(['c']);
  });

  it('picks once there is something to pick, after starting with nothing', () => {
    const empty = chooseDailySeeds(null, [], 'Mon:0', library('a'));
    expect(chooseDailySeeds(empty, [song('a')], 'Mon:0', library('a')).seeds.map(s => s.localId)).toEqual(['a']);
  });

  it('picks again when a held seed has left the library', () => {
    const held = chooseDailySeeds(null, [song('a'), song('b')], 'Mon:0', library('a', 'b'));
    // Another server's library, or the song removed.
    expect(chooseDailySeeds(held, [song('x')], 'Mon:0', library('x')).seeds.map(s => s.localId)).toEqual(['x']);
  });
});
