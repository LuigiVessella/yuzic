import type { Song } from '@/domain/entities/Song';
import { makeLocalId } from '@/domain/identity/LocalId';
import { integrationProvenance, serverProvenance } from '@/domain/identity/Provenance';
import { rankRecommendations, recommendationFromSong } from './rankRecommendations';

function track(title: string, artist: string, id: string, local = false, mbid = id): Song {
  const provenance = local ? serverProvenance('test') : integrationProvenance('deezer');
  return {
    localId: makeLocalId('song', provenance, id), nativeId: id, title, provenance, externalIds: { mbid },
    artist: { name: artist }, album: { title: 'Album' }, durationSeconds: 240, contentKind: local ? 'song' : 'preview',
    streamId: local ? undefined : 'https://example.test/clip',
  } as Song;
}

it.each([
  ['Roads', 'Portishead', 'Teardrop', 'Massive Attack'],
  ['Teardrop', 'Massive Attack', 'Roads', 'Portishead'],
  ['Get Lucky', 'Daft Punk', 'Lose Yourself to Dance', 'Daft Punk'],
  ['Napule è', 'Pino Daniele', 'Quello che non ho', 'Fabrizio De André'],
  ['Esibizionista', 'Annalisa', 'Furore', 'Paola & Chiara'],
])('ranks a mixed fixture for %s, drops resume duplicates and retains a distinct edit', (title, artist, other, otherArtist) => {
  const seed = track(title, artist, 'seed');
  const next = track(other, otherArtist, 'other');
  const same = track(other, otherArtist, 'owned', true, 'other');
  const edit = track(`${other} (Radio Edit)`, otherArtist, 'edit');
  const rows = [
    recommendationFromSong(seed, 'deezer', 0),
    recommendationFromSong(next, 'listenbrainz', 0),
    recommendationFromSong(same, 'server', 1),
    recommendationFromSong(edit, 'deezer', 2),
  ];
  rows[3].candidate.score = 9000;
  const result = rankRecommendations(rows, { limit: 6, exclude: [seed] });
  expect(result.songs.map(song => song.nativeId)).toEqual(['owned', 'edit']);
  expect(result.duplicates).toBe(1);
  expect(result.songs.every(song => !song.streamId)).toBe(true);
});

it('keeps a single provider useful and limits artist repetition without history', () => {
  const songs = [
    track('One', 'Artist A', 'a'), track('Two', 'Artist A', 'b'),
    track('Three', 'Artist A', 'c'), track('Four', 'Artist B', 'd'),
  ];
  const rows = songs.map((song, rank) => recommendationFromSong(song, 'deezer', rank));
  expect(rankRecommendations(rows, { limit: 6 }).songs.map(song => song.nativeId)).toEqual(['a', 'b', 'd']);
});
