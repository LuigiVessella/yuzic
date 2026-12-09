import type { Album } from '@/domain/entities/Album';
import type { Song } from '@/domain/entities/Song';
import { makeLocalId } from '@/domain/identity/LocalId';
import { integrationProvenance, serverProvenance } from '@/domain/identity/Provenance';
import { allocateHomeFeed, homeCredits } from './homeFeed';

const server = serverProvenance('test');
const cover = { kind: 'url', url: 'https://covers.example.test/cover' } as const;
function album(title: string, name: string, nativeId = title): Album {
  return {
    title, nativeId, localId: makeLocalId('album', server, nativeId), provenance: server, cover, externalIds: {},
    artist: { name, nativeId: name, localId: makeLocalId('artist', server, name), externalIds: {}, cover },
  } as Album;
}
function track(title: string, release: Album): Song {
  return {
    title, nativeId: title, localId: makeLocalId('song', server, title), provenance: server, contentKind: 'song',
    externalIds: {}, artist: release.artist, album: release, cover, durationSeconds: 240, genres: [],
  } as Song;
}
const shelves = { recentlyAdded: [], mostPlayed: [], setAside: [] };
const input = { quick: [], recent: [], recommended: [], mix: [], artists: [], discoveryAlbums: [], discoverySongs: [], library: shelves };

it('backfills Taxi Driver and Sinatra across shelves without changing history or the catalogue', () => {
  const taxi = album('Taxi Driver', 'Rkomi');
  const sinatra = album('Sinatra', 'Guè');
  const recent = album('Recent', 'Artist A');
  const added = album('Added', 'Artist B');
  const popular = album('Popular', 'Artist C');
  const rediscover = album('Rediscover', 'Artist D');
  const history = [taxi, recent].map(data => ({ kind: 'album' as const, data, ts: 1 }));
  const library = { recentlyAdded: [taxi, added], mostPlayed: [sinatra, added, popular], setAside: [sinatra, rediscover] };
  const feed = allocateHomeFeed({ ...input, quick: [track('Luna Piena', taxi), track('Doppio whisky', sinatra)], recent: history, library });
  expect(feed.recent.map(item => item.data.title)).toEqual(['Recent']);
  expect(Object.values(feed.library).flat().map(x => x.title)).toEqual(['Added', 'Popular', 'Rediscover']);
  expect(history.map(item => item.data.title)).toEqual(['Taxi Driver', 'Recent']);
  expect(library.setAside).toEqual([sinatra, rediscover]);
  // The independent shelves render ten slots over six albums.
  const before = ['Taxi Driver', 'Sinatra', ...history.map(item => item.data.title), ...Object.values(library).flat().map(x => x.title)];
  const after = [...feed.quick.map(song => song.album.title), ...feed.recent.map(item => item.data.title),
    ...Object.values(feed.library).flat().map(x => x.title)];
  expect([before.length, new Set(before).size, after.length, new Set(after).size]).toEqual([11, 6, 6, 6]);
});

it('spreads dominant recommendations across artists and backfills the mix after exact recording overlaps', () => {
  const albumTracks = album('Discovery', 'Daft Punk');
  const repeated = ['Instant Crush', 'Veridis Quo', 'One More Time', 'Get Lucky', 'Beyond', 'Within', 'Alive', 'Voyager']
    .map(title => track(title, albumTracks));
  const varied = ['Annalisa', 'Rkomi', 'Guè', 'Ernia', 'Portishead'].map(name => track(name, album(name, name)));
  const bridgeCopy = { ...repeated[0], provenance: integrationProvenance('outside'), localId: makeLocalId('song', integrationProvenance('outside'), 'same') };
  const distinct = { ...track('Instant Crush (Radio Edit)', albumTracks), durationSeconds: 180 };
  const extra = track('Elsewhere', album('New release', 'Another Artist'));
  const feed = allocateHomeFeed({ ...input, recommended: [...repeated, ...varied], mix: [bridgeCopy, ...repeated.slice(1, 3), distinct, extra, ...varied] });
  expect(new Set(feed.recommended.slice(0, 6).map(song => song.artist.name)).size).toBe(6);
  expect(feed.recommended.filter(song => song.artist.name === 'Daft Punk')).toHaveLength(2);
  expect(feed.mix).toContain(distinct);
  expect(feed.mix.map(song => song.title)).not.toContain('Instant Crush');
  expect([...feed.recommended, ...feed.mix]).toHaveLength(10);
});

it('retains typed release editions and excludes only identity-backed duplicated albums', () => {
  const first = { ...album('Discovery', 'Daft Punk'), externalIds: { mbidType: 'release' as const, mbid: '11111111-1111-4111-8111-111111111111' } };
  const copy = { ...first, nativeId: 'copy', localId: makeLocalId('album', integrationProvenance('outside'), 'copy') };
  const edition = { ...album('Discovery', 'Daft Punk', 'edition'), externalIds: { mbidType: 'release' as const, mbid: '22222222-2222-4222-8222-222222222222' } };
  expect(allocateHomeFeed({ ...input, quick: [track('One', first)], discoveryAlbums: [copy, edition] }).discoveryAlbums).toEqual([edition]);
});

it('keeps homonymous artists with different identities and removes their authenticated duplicates', () => {
  const name = 'Shared Name';
  const first = { ...album('A', name).artist, externalIds: { mbid: '11111111-1111-4111-8111-111111111111' } };
  const second = { ...first, nativeId: 'other', localId: makeLocalId('artist', server, 'other'),
    externalIds: {} };
  const copy = { ...first, nativeId: 'copy', localId: makeLocalId('artist', integrationProvenance('outside'), 'copy') };
  expect(allocateHomeFeed({ ...input, artists: [first, copy, second] }).artists).toEqual([first, second]);
});

it('repairs a placeholder only by corroborated artist identity and distinguishes unresolved artwork', () => {
  const release = album('Discovery', 'Daft Punk');
  const item = track('One', release);
  const placeholder = { ...item, artist: { ...item.artist, name: 'Artista sconosciuto' } };
  const credits = homeCredits([release.artist]);
  const fixed = credits(placeholder);
  expect(fixed?.artist.name).toBe('Daft Punk');
  expect(placeholder.artist.name).toBe('Artista sconosciuto');
  const mbid = '33333333-3333-4333-8333-333333333333';
  const corroborated = homeCredits([{ ...release.artist, externalIds: { mbid } }]);
  const elsewhere = { ...placeholder, artist: { ...placeholder.artist, nativeId: '', externalIds: { mbid } } };
  expect(corroborated(elsewhere)?.artist.name).toBe('Daft Punk');
  const unidentified = { ...placeholder, artist: album('Other', 'Unknown Artist').artist };
  const absent = { ...item, cover: { kind: 'none' } as const, album: { ...item.album, cover: { kind: 'none' } as const } };
  const resolving = { ...track('Two', release), cover: { kind: 'none', subject: { kind: 'recording', mbid: 'id', artistName: 'Daft Punk' } } as const };
  const feed = allocateHomeFeed({ ...input, recommended: [unidentified, absent, resolving] });
  expect(feed.recommended).toEqual([resolving]);
  expect(feed.omitted).toMatchObject({ credit: 1, artwork: 1 });
});

it('produces stable results independent of when lower pools arrive', () => {
  const item = track('Focus', album('Focus', 'Artist'));
  const partial = { ...input, quick: [item] };
  const extra = track('Elsewhere', album('Other', 'Artist B'));
  const complete = { ...partial, mix: [item, extra], recommended: [extra] };
  expect(allocateHomeFeed(partial).quick).toEqual(allocateHomeFeed(complete).quick);
  expect(allocateHomeFeed(complete)).toEqual(allocateHomeFeed({ ...complete }));
  expect(allocateHomeFeed(complete).mix).toEqual([]);
});
