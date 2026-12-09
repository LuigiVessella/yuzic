import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react-native';

import { SearchProvider, useSearch } from './SearchContext';

// Library data hooks — enough of a shape for SearchContext to build its
// lowercased search index over.
jest.mock('@/features/album/useAlbums', () => ({ useAlbums: () => ({ albums: [] }) }));
jest.mock('@/features/artist/useArtists', () => ({ useArtists: () => ({ artists: [] }) }));
jest.mock('@/features/playlist/usePlaylists', () => ({ usePlaylists: () => ({ playlists: [] }) }));
jest.mock('@/features/song/useTracks', () => ({ useTracks: () => ({ tracks: [] }) }));

const mockServerSearch = jest.fn().mockResolvedValue({ albums: [], artists: [], songs: [] });
jest.mock('@/providers/registry/useApi', () => ({
  useApi: () => ({ search: { search: (...args: unknown[]) => mockServerSearch(...args) } }),
}));

jest.mock('@/features/offline/DownloadContext', () => ({
  useDownload: () => ({
    downloadedTracks: [],
    getAllDownloadedCollections: () => [],
  }),
}));

let mockIsOffline = false;
jest.mock('@/features/connectivity/useIsOffline', () => ({
  useIsOffline: () => mockIsOffline,
}));

// MusicBrainz's provider reads the user's server address from the store, and the
// real store can't be built here (react-redux and redux-persist are mocked below).
jest.mock('@/state/redux/store', () => ({
  __esModule: true,
  default: { getState: () => ({ settingsSources: { uses: {}, serverUrls: {} } }) },
}));

let mockServerUnreachable = false;
jest.mock('@/features/connectivity/serverReachability', () => ({
  useServerUnreachable: () => mockServerUnreachable,
}));

// Domain-shaped fixtures — `searchDeezerArtists`/`searchDeezerAlbums` return
// domain `Artist`/`Album` now, not the pre-rewrite flat `{id, artist: string}`
// shape.
const dzAlbum = {
  localId: 'local:album:ext:deezer:dz-1',
  nativeId: 'dz-1',
  provenance: { origin: 'integration', providerId: 'deezer' },
  externalIds: { deezerId: 'dz-1' },
  title: 'Rumours',
  cover: { kind: 'none' },
  artist: {
    localId: 'local:artist:ext:deezer:fm-1',
    nativeId: 'fm-1',
    name: 'Fleetwood Mac',
    cover: { kind: 'none' },
    externalIds: { deezerId: 'fm-1' },
  },
  releaseType: 'album',
  genres: [],
  songIds: [],
};

const mockSearchDeezerArtists = jest.fn().mockResolvedValue([]);
const mockSearchDeezerAlbums = jest.fn().mockResolvedValue([dzAlbum]);
const mockSearchDeezerTracks = jest.fn().mockResolvedValue([]);
jest.mock('@/providers/integration/deezer', () => ({
  searchDeezerArtists: (...args: unknown[]) => mockSearchDeezerArtists(...args),
  searchDeezerAlbums: (...args: unknown[]) => mockSearchDeezerAlbums(...args),
  searchDeezerTracks: (...args: unknown[]) => mockSearchDeezerTracks(...args),
}));

const mockSearchArtist = jest.fn().mockResolvedValue([]);
const mockSearchRecordingByTitle = jest.fn().mockResolvedValue([]);
const mockSearchReleaseGroupByTitle = jest.fn().mockResolvedValue([
  { id: 'mb-1', title: 'Rumours', 'first-release-date': '1977-02-04' },
]);
jest.mock('@/providers/integration/musicbrainz', () => ({
  searchArtist: (...args: unknown[]) => mockSearchArtist(...args),
  searchReleaseGroupByTitle: (...args: unknown[]) => mockSearchReleaseGroupByTitle(...args),
  searchRecordingByTitle: (...args: unknown[]) => mockSearchRecordingByTitle(...args),
}));

let mockSearchScope: 'client' | 'server' = 'server';
jest.mock('react-redux', () => ({
  useSelector: (selector: (state: unknown) => unknown) => selector({
    settingsSearch: { searchScope: mockSearchScope },
  }),
}));
jest.mock('@/features/settings/search/state', () => ({
  selectSearchScope: (s: { settingsSearch: { searchScope: string } }) => s.settingsSearch.searchScope,
}));

function wrapper({ children }: { children: React.ReactNode }) {
  return <SearchProvider>{children}</SearchProvider>;
}

describe('SearchContext handleSearchWithFilters', () => {
  it('cancels superseded external searches without letting their answer replace the latest results', async () => {
    let finish!: (albums: unknown[]) => void;
    mockSearchDeezerAlbums.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const { result } = await renderHook(() => useSearch(), { wrapper });
    let oldSearch!: Promise<void>;
    await act(async () => {
      oldSearch = result.current.handleSearchWithFilters('old', { resultScope: 'other', sourceIds: ['deezer'] });
    });
    const signal = mockSearchDeezerAlbums.mock.calls[0][2] as AbortSignal;
    await act(async () => {
      await result.current.handleSearchWithFilters('latest', { resultScope: 'other', sourceIds: ['deezer'] });
    });
    expect(signal.aborted).toBe(true);
    await act(async () => { finish([]); await oldSearch; });
    expect(result.current.searchResults).toHaveLength(1);
    expect(result.current.hasError).toBe(false);
  });
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsOffline = false;
    mockServerUnreachable = false;
    mockSearchDeezerArtists.mockResolvedValue([]);
    mockSearchDeezerAlbums.mockResolvedValue([dzAlbum]);
    mockSearchDeezerTracks.mockResolvedValue([]);
    mockSearchArtist.mockResolvedValue([]);
    mockSearchRecordingByTitle.mockResolvedValue([]);
    mockServerSearch.mockResolvedValue({ albums: [], artists: [], songs: [] });
    mockSearchReleaseGroupByTitle.mockResolvedValue([
      { id: 'mb-1', title: 'Rumours', 'first-release-date': '1977-02-04' },
    ]);
  });

  it('never calls an external source for the default library scope', async () => {
    const { result } = await renderHook(() => useSearch(), { wrapper });

    await act(async () => {
      await result.current.handleSearchWithFilters('rumours', {
        resultScope: 'library',
        sourceIds: ['deezer'],
      });
    });

    expect(mockSearchDeezerAlbums).not.toHaveBeenCalled();
    expect(mockSearchReleaseGroupByTitle).not.toHaveBeenCalled();
    // Only the library/server leg's results, never external ones.
    expect(result.current.searchResults.every(r => r.source === 'local')).toBe(true);
  });

  it('queries the enabled source when scope is "other"', async () => {
    const { result } = await renderHook(() => useSearch(), { wrapper });

    await act(async () => {
      await result.current.handleSearchWithFilters('rumours', {
        resultScope: 'other',
        sourceIds: ['deezer'],
      });
    });

    expect(mockSearchDeezerAlbums).toHaveBeenCalledWith('rumours', 6, expect.any(AbortSignal));
    expect(mockSearchReleaseGroupByTitle).not.toHaveBeenCalled();
  });

  it('reuses permitted core metadata without caching results from the other catalogue', async () => {
    const { result } = await renderHook(() => useSearch(), { wrapper });
    for (let run = 0; run < 2; run++) {
      await act(async () => {
        await result.current.handleSearchWithFilters('rumours', {
          resultScope: 'other', sourceIds: ['deezer', 'musicbrainz'], entityTypes: ['album'],
        });
      });
    }
    expect(mockSearchReleaseGroupByTitle).toHaveBeenCalledTimes(1);
    expect(mockSearchDeezerAlbums).toHaveBeenCalledTimes(2);
  });

  it('keeps unresolved editions separate in one logical feed', async () => {
    mockServerSearch.mockResolvedValue({ albums: [], artists: [], songs: [{
      nativeId: 'local-song', title: 'Lontano', artist: { name: 'Sfera Ebbasta' }, cover: { kind: 'none' },
      album: { title: 'Originale' }, durationSeconds: 210, contentKind: 'song',
    }] });
    mockSearchDeezerTracks.mockResolvedValue([{ nativeId: 'dz-song', title: 'Lontano',
      artist: { name: 'Sfera Ebbasta' }, cover: { kind: 'none' }, externalIds: { deezerId: 'dz-song' },
      album: { title: 'Extended' }, durationSeconds: 229, contentKind: 'preview',
    }]);
    const { result } = await renderHook(() => useSearch(), { wrapper });
    await act(async () => {
      await result.current.handleSearchWithFilters('Lontano', { resultScope: 'all', sourceIds: ['deezer'] });
    });
    expect(result.current.searchResults).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'local-song', type: 'song', source: 'local' }),
      expect.objectContaining({ id: 'dz-song', type: 'song', source: 'external', externalSource: 'deezer' }),
    ]));
  });

  it('shows Deezer while MusicBrainz is still answering', async () => {
    let finishMusicBrainz!: () => void;
    mockSearchRecordingByTitle.mockImplementationOnce(() => new Promise(resolve => {
      finishMusicBrainz = () => resolve([]);
    }));
    const { result } = await renderHook(() => useSearch(), { wrapper });
    let pending!: Promise<void>;
    await act(async () => {
      pending = result.current.handleSearchWithFilters('Lontano', {
        resultScope: 'all', sourceIds: ['deezer', 'musicbrainz'],
      });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.searchResults.some(r => r.externalSource === 'deezer')).toBe(true));
    expect(result.current.isLoading).toBe(true);
    expect(result.current.sourceStatuses).toEqual({ deezer: 'ready', musicbrainz: 'pending' });
    await act(async () => { finishMusicBrainz(); await pending; });
    expect(result.current.isLoading).toBe(false);
  });

  it('retries only the failed source and keeps results from healthy sources', async () => {
    mockSearchReleaseGroupByTitle.mockRejectedValueOnce(new Error('timeout'));
    const { result } = await renderHook(() => useSearch(), { wrapper });
    await act(async () => {
      await result.current.handleSearchWithFilters('Rumours', {
        resultScope: 'other', sourceIds: ['deezer', 'musicbrainz'],
      });
    });

    expect(result.current.sourceStatuses).toEqual({ deezer: 'ready', musicbrainz: 'failed' });
    expect(result.current.searchResults.some(item => item.externalSource === 'deezer')).toBe(true);
    const deezerRequests = mockSearchDeezerAlbums.mock.calls.length;
    await act(async () => { result.current.retrySource('musicbrainz'); });
    await waitFor(() => expect(result.current.sourceStatuses.musicbrainz).toBe('ready'));
    expect(result.current.searchResults.some(item => item.externalSource === 'musicbrainz')).toBe(true);
    expect(mockSearchDeezerAlbums).toHaveBeenCalledTimes(deezerRequests);
  });

  it('retains the Annalisa artist when the same catalogue times out on albums', async () => {
    mockSearchArtist.mockResolvedValue([{ id: 'annalisa', name: 'Annalisa' }]);
    mockSearchReleaseGroupByTitle.mockRejectedValueOnce(new Error('timeout'));
    const { result } = await renderHook(() => useSearch(), { wrapper });
    await act(async () => {
      await result.current.handleSearchWithFilters('Annalisa', {
        resultScope: 'other', sourceIds: ['deezer', 'musicbrainz'],
      });
    });
    expect(result.current.sourceStatuses).toEqual({ deezer: 'ready', musicbrainz: 'failed' });
    expect(result.current.searchResults[0]).toMatchObject({ title: 'Annalisa', type: 'artist' });
    expect(result.current.searchResults.some(row => row.externalSource === 'deezer')).toBe(true);
  });

  it.each([
    { entityTypes: ['song', 'album'] as const, expected: ['song', 'album'] },
    { entityTypes: ['song'] as const, expected: ['song'] },
    { entityTypes: ['album'] as const, expected: ['album'] },
  ])('keeps Esibizionista recordings and releases in their requested kinds', async ({ entityTypes, expected }) => {
    const credit = [{ artist: { name: 'Annalisa' } }];
    mockSearchRecordingByTitle.mockResolvedValue([{ id: 'recording', title: 'Esibizionista', 'artist-credit': credit }]);
    mockSearchReleaseGroupByTitle.mockResolvedValue([{ id: 'release-group', title: 'Esibizionista', 'artist-credit': credit }]);
    const { result } = await renderHook(() => useSearch(), { wrapper });
    await act(async () => {
      await result.current.handleSearchWithFilters('Esibizionista', {
        resultScope: 'other', sourceIds: ['musicbrainz'], entityTypes: [...entityTypes],
      });
    });
    expect(result.current.searchResults.map(row => row.type)).toEqual(expected);
    expect(result.current.searchResults.every(row => row.artistName === 'Annalisa')).toBe(true);
  });

  it('never mixes library and external results in one response', async () => {
    const { result } = await renderHook(() => useSearch(), { wrapper });

    await act(async () => {
      await result.current.handleSearchWithFilters('rumours', {
        resultScope: 'other',
        sourceIds: ['deezer'],
      });
    });

    expect(result.current.searchResults.length).toBeGreaterThan(0);
    expect(result.current.searchResults.every(r => r.source === 'external')).toBe(true);
  });

  it('preserves provenance per source and keeps editions from different sources separate', async () => {
    const { result } = await renderHook(() => useSearch(), { wrapper });

    await act(async () => {
      await result.current.handleSearchWithFilters('rumours', {
        resultScope: 'other',
        sourceIds: ['deezer', 'musicbrainz'],
      });
    });

    const sources = result.current.searchResults.map(r => r.externalSource);
    expect(sources).toContain('deezer');
    expect(sources).toContain('musicbrainz');
    // Two distinct records for the same album title, one per source — not
    // collapsed into a single merged row.
    expect(result.current.searchResults.filter(r => r.type === 'album')).toHaveLength(2);
  });

  it("the Filters selection limits which sources are queried", async () => {
    const { result } = await renderHook(() => useSearch(), { wrapper });

    await act(async () => {
      await result.current.handleSearchWithFilters('rumours', {
        resultScope: 'other',
        sourceIds: ['musicbrainz'],
      });
    });

    expect(mockSearchDeezerAlbums).not.toHaveBeenCalled();
    expect(mockSearchReleaseGroupByTitle).toHaveBeenCalled();
  });

  it('the Filters entity-type selection limits which entity types are asked for', async () => {
    const { result } = await renderHook(() => useSearch(), { wrapper });

    await act(async () => {
      await result.current.handleSearchWithFilters('rumours', {
        resultScope: 'other',
        sourceIds: ['deezer'],
        entityTypes: ['artist'],
      });
    });

    expect(mockSearchDeezerAlbums).not.toHaveBeenCalled();
  });

  it('marks external results as degraded rather than errored when offline', async () => {
    mockIsOffline = true;
    const { result } = await renderHook(() => useSearch(), { wrapper });

    await act(async () => {
      await result.current.handleSearchWithFilters('rumours', {
        resultScope: 'other',
        sourceIds: ['deezer'],
      });
    });

    expect(mockSearchDeezerAlbums).not.toHaveBeenCalled();
    expect(result.current.degraded).toBe(true);
    expect(result.current.hasError).toBe(false);
  });

  it('does nothing for an empty query', async () => {
    const { result } = await renderHook(() => useSearch(), { wrapper });

    await act(async () => {
      await result.current.handleSearchWithFilters('   ', {
        resultScope: 'other',
        sourceIds: ['deezer'],
      });
    });

    expect(mockSearchDeezerAlbums).not.toHaveBeenCalled();
    expect(result.current.searchResults).toEqual([]);
  });

  it('falls back to the local index for the library scope when the server is unreachable', async () => {
    mockServerUnreachable = true;
    mockSearchScope = 'server';
    const { result } = await renderHook(() => useSearch(), { wrapper });

    await act(async () => {
      await result.current.handleSearchWithFilters('rumours', {
        resultScope: 'library',
        sourceIds: [],
      });
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.degraded).toBe(true);
  });
});
