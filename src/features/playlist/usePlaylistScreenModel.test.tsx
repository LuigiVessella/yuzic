import { renderHook } from '@testing-library/react-native';

import { buildCatalogStore, type CatalogStore } from '@/features/library/catalogStore';
import type { DownloadedCollectionEntry } from '@/features/offline/downloadStore';
import type { Album } from '@/domain/entities/Album';
import type { Artist } from '@/domain/entities/Artist';
import type { Playlist } from '@/domain/entities/Playlist';
import type { Song } from '@/domain/entities/Song';
import type { FavoriteExternal } from '@/state/redux/slices/favoritesExternalSlice';
import { makeLocalId } from '@/domain/identity/LocalId';
import { serverProvenance } from '@/domain/identity/Provenance';

/**
 * The offline-first query is mocked to hand back whatever `fallbackValue` it
 * was given, which is the real `selectOfflineFirstData`'s answer when this
 * query has no data of its own — the case under test. The fallback is also
 * captured so the assertion can be about what was *passed*, not just what
 * came out.
 */
/* eslint-disable no-var -- hoisted for the jest.mock factories below */
var capturedFallback: { playlist?: Playlist; songs?: Song[] } | undefined;
var mockStore: CatalogStore | undefined;
var mockCollections: DownloadedCollectionEntry[] = [];
var mockStarredSongs: Song[] = [];
var mockStarredAlbums: Album[] = [];
var mockFavorites: FavoriteExternal[] = [];
/* eslint-enable no-var */

jest.mock('@/state/query/useOfflineFirstQuery', () => ({
  hasValue: (value: unknown) => value !== null && value !== undefined,
  useOfflineFirstQuery: (options: { fallbackValue?: { playlist?: Playlist; songs?: Song[] } }) => {
    capturedFallback = options.fallbackValue;
    return {
      // No data of its own (never fetched, offline): the fallback is the
      // answer, exactly as `selectOfflineFirstData` decides.
      data: options.fallbackValue ?? null,
      isLoading: false,
      error: null,
      isOffline: true,
      serverUnreachable: false,
      degraded: true,
      query: { isFetching: false, refetch: jest.fn() },
    };
  },
}));

jest.mock('@/features/library/useCatalogStore', () => ({
  useCatalogStore: () => mockStore,
}));

jest.mock('@/features/offline/DownloadContext', () => ({
  useDownloadState: () => ({ getAllDownloadedCollections: () => mockCollections }),
}));

jest.mock('@/features/playlist/usePlaylists', () => ({
  usePlaylists: () => ({ playlists: [] }),
}));

jest.mock('@/features/library/useStarredSongs', () => ({
  useStarredSongs: () => ({ songs: mockStarredSongs, albums: mockStarredAlbums, isLoading: false, error: null, degraded: false }),
}));

jest.mock('@/providers/registry/useApi', () => ({
  useApi: () => ({ playlists: {} }),
}));

jest.mock('react-redux', () => ({
  useSelector: (selector: (state: any) => unknown) => selector({
    servers: { activeServerId: 'srv-1', servers: [{ id: 'srv-1', isAuthenticated: true }] },
    favoritesExternal: { byServer: { 'srv-1': mockFavorites } },
  }),
}));

jest.mock('expo-router', () => ({
  useFocusEffect: (_effect: () => void) => {},
}));

import { usePlaylistScreenModel } from './usePlaylistScreenModel';

const provenance = serverProvenance('srv-1');
const songId = (n: string) => makeLocalId('song', provenance, n);
const albumId = (n: string) => makeLocalId('album', provenance, n);
const artistId = (n: string) => makeLocalId('artist', provenance, n);
const playlistId = (n: string) => makeLocalId('playlist', provenance, n);

const artist = (nativeId: string): Artist => ({
  localId: artistId(nativeId), nativeId, provenance, externalIds: {},
  name: `Artist ${nativeId}`, cover: { kind: 'none' }, tags: [], albumIds: [],
});

const album = (nativeId: string): Album => ({
  localId: albumId(nativeId), nativeId, provenance, externalIds: {},
  title: `Album ${nativeId}`, cover: { kind: 'none' },
  artist: artist('a1'), releaseType: 'album', genres: [], songIds: [],
});

const song = (nativeId: string): Song => ({
  localId: songId(nativeId), nativeId, provenance, externalIds: {},
  title: `Song ${nativeId}`, cover: { kind: 'none' },
  artist: artist('a1'), album: album('al1'), durationSeconds: 100,
  contentKind: 'song', genres: [],
});

const playlist = (nativeId: string, songIds: unknown[] = []): Playlist => ({
  localId: playlistId(nativeId), nativeId, provenance, externalIds: {},
  title: `Playlist ${nativeId}`, cover: { kind: 'none' }, isOwned: true,
  songIds: songIds as Song['localId'][],
});

const favorite = (over: Partial<FavoriteExternal> & Pick<FavoriteExternal, 'localId' | 'unit'>): FavoriteExternal => ({
  localId: over.localId,
  externalIds: over.externalIds ?? {},
  unit: over.unit,
  title: over.title ?? 'Favorite',
  artist: over.artist ?? 'Artist a1',
  cover: over.cover ?? { kind: 'none' },
  serverId: 'srv-1',
  createdAt: 1,
  updatedAt: 1,
});

beforeEach(() => {
  capturedFallback = undefined;
  mockCollections = [];
  mockStarredSongs = [];
  mockStarredAlbums = [];
  mockFavorites = [];
});

describe('usePlaylistScreenModel — offline fallback', () => {
  it('rebuilds a downloaded playlist from its collection tracks, in playlist order', async () => {
    mockStore = buildCatalogStore({
      playlists: [playlist('p1')],
      artists: [artist('a1')],
      albums: [album('al1')],
      songs: [song('s1'), song('s2'), song('s3')],
    });
    // `downloadPlaylistById` records the collection under the playlist's
    // `nativeId`, with `localId`s in playlist order.
    mockCollections = [{ id: 'p1', type: 'playlist', trackIds: [songId('s2'), songId('s1')], downloadedAt: 1 }];

    const { result } = await renderHook(() => usePlaylistScreenModel({ id: 'p1' }));

    expect(capturedFallback?.playlist?.nativeId).toBe('p1');
    expect(result.current.songs.map(s => s.nativeId)).toEqual(['s2', 's1']);
    expect(result.current.status).toBe('ready');
  });

  it('resolves the playlist’s own songIds when it carries them (generated/favorites)', async () => {
    mockStore = buildCatalogStore({
      playlists: [playlist('p1', [songId('s3'), songId('s1')])],
      artists: [artist('a1')],
      albums: [album('al1')],
      songs: [song('s1'), song('s2'), song('s3')],
    });
    mockCollections = [];

    const { result } = await renderHook(() => usePlaylistScreenModel({ id: 'p1' }));

    expect(result.current.songs.map(s => s.nativeId)).toEqual(['s3', 's1']);
  });

  it('opens empty when the playlist is known but neither carries nor has downloaded songs', async () => {
    mockStore = buildCatalogStore({
      playlists: [playlist('p1')],
      artists: [artist('a1')],
      albums: [album('al1')],
      songs: [song('s1'), song('s2')],
    });
    mockCollections = [];

    const { result } = await renderHook(() => usePlaylistScreenModel({ id: 'p1' }));

    expect(result.current.playlist?.nativeId).toBe('p1');
    expect(result.current.songs).toEqual([]);
  });

  it('skips ids the catalog no longer holds rather than leaving holes in the list', async () => {
    mockStore = buildCatalogStore({
      playlists: [playlist('p1')],
      artists: [artist('a1')],
      albums: [album('al1')],
      songs: [song('s1'), song('s2')],
    });
    mockCollections = [
      { id: 'p1', type: 'playlist', trackIds: [songId('s2'), songId('gone'), songId('s1')], downloadedAt: 1 },
    ];

    const { result } = await renderHook(() => usePlaylistScreenModel({ id: 'p1' }));

    expect(result.current.songs.map(s => s.nativeId)).toEqual(['s2', 's1']);
  });

  it('builds Favorites with one row per recording and real album/artist entities', async () => {
    const owned = {
      ...song('server-track'),
      externalIds: { mbid: 'recording-1' },
    };
    mockStarredSongs = [owned];
    mockStarredAlbums = [album('server-album')];
    mockFavorites = [
      favorite({
        localId: 'local:song:ext:deezer:external-track' as Song['localId'],
        unit: 'track',
        title: owned.title,
        artist: owned.artist.name,
        externalIds: { mbid: 'recording-1' },
      }),
      favorite({
        localId: 'local:album:ext:deezer:external-album' as Album['localId'],
        unit: 'album',
        title: 'External Album',
        externalIds: { deezerId: 'external-album' },
      }),
      favorite({
        localId: 'local:artist:ext:deezer:external-artist' as Artist['localId'],
        unit: 'artist',
        title: 'External Artist',
        externalIds: { deezerId: 'external-artist' },
      }),
    ];

    const { result } = await renderHook(() => usePlaylistScreenModel({ id: 'favorites' }));

    expect(result.current.songs.map(song => song.localId)).toEqual([owned.localId]);
    expect(result.current.songs.every(song => song.contentKind === 'song')).toBe(true);
    expect(result.current.albums?.map(album => album.title)).toEqual(['Album server-album', 'External Album']);
    expect(result.current.artists?.map(artist => artist.name)).toEqual(['External Artist']);
  });

  it('collapses one recording saved from two providers into one row', async () => {
    // The namespace in the id differs because the browse did; the recording
    // MBID is the same, and that is the certified statement that it is.
    mockFavorites = [
      favorite({
        localId: 'local:song:ext:deezer:one' as Song['localId'],
        unit: 'track',
        externalIds: { deezerId: 'one', mbid: 'recording-1' },
        title: 'One Recording',
        artist: 'Artist a1',
      }),
      favorite({
        localId: 'local:song:ext:listenbrainz:two' as Song['localId'],
        unit: 'track',
        externalIds: { mbid: 'recording-1', isrc: 'USIR10001' },
        title: 'One Recording',
        artist: 'Artist a1',
      }),
    ];

    const { result } = await renderHook(() => usePlaylistScreenModel({ id: 'favorites' }));

    expect(result.current.songs.map(song => song.title)).toEqual(['One Recording']);
    // The first saved record wins, and the other stays in the collection: a
    // merged row is not a deleted favourite.
    expect(result.current.songs[0].localId).toBe('local:song:ext:deezer:one');
    expect(mockFavorites).toHaveLength(2);
  });

  it('keeps two recordings that only read the same, because their ids disagree', async () => {
    // A live take and the studio recording share a title and a credit line and
    // disagree about the MBID. Merging them would lose one favourite.
    mockFavorites = [
      favorite({
        localId: 'local:song:ext:deezer:studio' as Song['localId'],
        unit: 'track',
        externalIds: { mbid: 'recording-1' },
        title: 'Same Name',
        artist: 'Artist a1',
      }),
      favorite({
        localId: 'local:song:ext:deezer:live' as Song['localId'],
        unit: 'track',
        externalIds: { mbid: 'recording-2' },
        title: 'Same Name',
        artist: 'Artist a1',
      }),
    ];

    const { result } = await renderHook(() => usePlaylistScreenModel({ id: 'favorites' }));

    expect(result.current.songs.map(song => song.localId)).toEqual([
      'local:song:ext:deezer:studio',
      'local:song:ext:deezer:live',
    ]);
  });

  it('queues tracks only, while counting every kind the collection holds', async () => {
    mockStarredSongs = [song('server-track')];
    mockFavorites = [
      favorite({ localId: 'local:album:ext:deezer:external-album' as Album['localId'], unit: 'album', title: 'External Album' }),
      favorite({ localId: 'local:artist:ext:deezer:external-artist' as Artist['localId'], unit: 'artist', title: 'External Artist' }),
      favorite({ localId: 'local:song:ext:deezer:external-track' as Song['localId'], unit: 'track', title: 'External Track' }),
    ];

    const { result } = await renderHook(() => usePlaylistScreenModel({ id: 'favorites' }));

    // Pressing play on the collection must not put an album or an artist — which
    // have no audio of their own — into the queue.
    expect(result.current.songs.map(item => item.localId)).toEqual([
      song('server-track').localId,
      'local:song:ext:deezer:external-track',
    ]);
    expect(result.current.playlist?.songIds).toEqual(result.current.songs.map(item => item.localId));
    expect(result.current.playlist?.songCount).toBe(4);
  });
});