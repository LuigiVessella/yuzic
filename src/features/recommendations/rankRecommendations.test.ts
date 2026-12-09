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

it('lets a relevant outside recording compete and delays the second track from the same album', () => {
  const rows = [
    recommendationFromSong(track('One', 'Rkomi', 'one', true), 'server', 0),
    recommendationFromSong(track('Two', 'Rkomi', 'two', true), 'server', 1),
    recommendationFromSong(track('Three', 'Annalisa', 'three', true), 'server', 2),
    recommendationFromSong(track('Blackout', 'The Kolors', 'four'), 'listenbrainz', 1),
  ];
  expect(rankRecommendations(rows.slice(0, 3), { limit: 3 }).songs.map(song => song.nativeId))
    .toEqual(['one', 'two', 'three']);
  expect(rankRecommendations(rows, { limit: 3, diversify: true }).songs.map(song => song.nativeId))
    .toEqual(['one', 'four', 'three']);
});

it('attributes a corroborated CF recording to its local representative and keeps a stronger peer first', () => {
  const catalogue = track('Blackout', 'The Kolors', 'catalogue', false, 'shared');
  const local = track('Blackout', 'The Kolors', 'library', true, 'shared');
  const peer = track('Esibizionista', 'Annalisa', 'peer', true);
  const rows = [
    recommendationFromSong(peer, 'server', 0),
    recommendationFromSong(local, 'server', 4),
    recommendationFromSong(catalogue, 'listenbrainz-collaborative', 2),
  ];
  rows[2].candidate.score = 99_000;
  const ranked = rankRecommendations(rows, { limit: 3, diversify: true });
  expect(ranked.songs).toEqual([peer, local]);
  expect(ranked.sourcesBySong.get(local.localId)).toEqual(new Set(['server', 'listenbrainz-collaborative']));
  expect(ranked.sourcesBySong.get(peer.localId)).toEqual(new Set(['server']));
});
