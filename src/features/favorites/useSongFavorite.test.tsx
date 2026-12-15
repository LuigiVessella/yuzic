import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';

import type { Song } from '@/domain/entities/Song';
import type { FavoriteExternal } from '@/state/redux/slices/favoritesExternalSlice';

const mockStar = jest.fn().mockResolvedValue(undefined);
const mockUnstar = jest.fn().mockResolvedValue(undefined);
const mockDispatch = jest.fn();
const mockNotifySuccess = jest.fn();
const mockNotifyError = jest.fn();
let mockStarredSongs: Song[] = [];
let mockFavorites: FavoriteExternal[] = [];

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('react-redux', () => ({
  useSelector: (selector: (state: any) => unknown) => selector({
    servers: { activeServerId: 'server', servers: [{ id: 'server' }] },
    favoritesExternal: { byServer: { server: mockFavorites } },
    wants: { byServer: { server: [] } },
  }),
  useDispatch: () => mockDispatch,
}));
jest.mock('@/features/library/useStarredSongs', () => ({
  useStarredSongs: () => ({ songs: mockStarredSongs, albums: [] }),
}));
jest.mock('@/features/library/useStarSong', () => ({ useStarSong: () => ({ mutateAsync: mockStar, isPending: false }) }));
jest.mock('@/features/library/useUnstarSong', () => ({ useUnstarSong: () => ({ mutateAsync: mockUnstar, isPending: false }) }));
jest.mock('@/features/connectivity/useIsOffline', () => ({ useIsOffline: () => false }));
jest.mock('@/components/haptics', () => ({ selection: () => {} }));
// Indirections, not the mocks themselves: this factory runs when the module is
// first required, which is above the `const` declarations below.
jest.mock('@/components/toast', () => ({
  notify: {
    success: (...args: unknown[]) => mockNotifySuccess(...args),
    error: (...args: unknown[]) => mockNotifyError(...args),
  },
}));

import { useSongFavorite } from './useSongFavorite';

const serverSong: Song = {
  localId: 'local:song:srv:server:track' as any,
  nativeId: 'track',
  provenance: { origin: 'server', serverId: 'server' },
  externalIds: { mbid: 'recording-1' },
  title: 'Server Track',
  artist: { localId: 'local:artist:srv:server:artist' as any, nativeId: 'artist', name: 'Artist', cover: { kind: 'none' }, externalIds: {} },
  album: { localId: 'local:album:srv:server:album' as any, nativeId: 'album', title: 'Album', cover: { kind: 'none' }, externalIds: {} },
  cover: { kind: 'none' },
  durationSeconds: 180,
  contentKind: 'song',
  genres: [],
};
const externalSong: Song = {
  ...serverSong,
  localId: 'local:song:ext:deezer:track-1' as any,
  nativeId: 'track-1',
  provenance: { origin: 'integration', providerId: 'deezer' },
  contentKind: 'preview',
};

const favorite = (over: Partial<FavoriteExternal> = {}): FavoriteExternal => ({
  localId: externalSong.localId,
  externalIds: externalSong.externalIds,
  unit: 'track',
  title: externalSong.title,
  artist: externalSong.artist.name,
  cover: externalSong.cover,
  serverId: 'server',
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

/** The hook under test, with one press to drive it. */
function Harness({ song }: { song: Song | null }) {
  const { isFavorite, toggle } = useSongFavorite(song);
  return (
    <Text
      testID="state"
      onPress={() => toggle({
        t: (key: string) => key,
        favorite: { title: song?.title ?? '', artist: song?.artist.name ?? '', cover: { kind: 'none' } },
        addedKey: 'added',
        removedKey: 'removed',
        failedKey: 'failed',
      })}
      accessibilityState={{ selected: isFavorite }}
    >
      {String(isFavorite)}
    </Text>
  );
}

const press = async (view: Awaited<ReturnType<typeof render>>) => {
  await fireEvent.press(view.getByTestId('state'));
  // The removal of the saved copies is sequenced behind the server's answer, so
  // the promise chain has to be drained before the dispatch is observable.
  await act(async () => { await Promise.resolve(); });
};

beforeEach(() => {
  mockStar.mockClear().mockResolvedValue(undefined);
  mockUnstar.mockClear().mockResolvedValue(undefined);
  mockDispatch.mockClear();
  mockNotifySuccess.mockClear();
  mockNotifyError.mockClear();
  mockStarredSongs = [];
  mockFavorites = [];
});

describe('useSongFavorite — adding', () => {
  it('writes the library star for a track the library holds, and no saved record', async () => {
    const view = await render(<Harness song={serverSong} />);
    await press(view);

    expect(mockStar).toHaveBeenCalledWith(serverSong);
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(view.getByTestId('state').props.accessibilityState.selected).toBe(false);
  });

  it('saves the external record, with its identifiers, for a track it does not', async () => {
    const view = await render(<Harness song={externalSong} />);
    await press(view);

    expect(mockStar).not.toHaveBeenCalled();
    expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: 'favoritesExternal/addFavoriteExternal',
      payload: expect.objectContaining({
        serverId: 'server',
        favorite: expect.objectContaining({ localId: externalSong.localId, unit: 'track', externalIds: { mbid: 'recording-1' } }),
      }),
    }));
  });

  it('never starts an acquisition from the heart', async () => {
    const view = await render(<Harness song={externalSong} />);
    await press(view);

    for (const action of mockDispatch.mock.calls.map(call => call[0])) {
      expect(String(action?.type)).not.toMatch(/^wants\//);
    }
  });
});

describe('useSongFavorite — removing', () => {
  it('clears the library star and every saved record of the same identity', async () => {
    mockStarredSongs = [serverSong];
    // Saved from a browse, under a different id: the same recording, so one
    // press has to retire both halves of it.
    mockFavorites = [favorite({ localId: 'local:song:ext:deezer:other-copy' as any })];

    const view = await render(<Harness song={serverSong} />);
    expect(view.getByTestId('state').props.accessibilityState.selected).toBe(true);
    await press(view);

    expect(mockUnstar).toHaveBeenCalledWith('track');
    expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: 'favoritesExternal/removeFavoriteExternal',
      payload: { serverId: 'server', localId: 'local:song:ext:deezer:other-copy' },
    }));
  });

  it('keeps the saved records when the server refuses the un-star', async () => {
    mockStarredSongs = [serverSong];
    mockFavorites = [favorite({ localId: 'local:song:ext:deezer:other-copy' as any })];
    mockUnstar.mockRejectedValueOnce(new Error('Jellyfin said no'));

    const view = await render(<Harness song={serverSong} />);
    await press(view);

    // A heart the library still holds must not report itself empty: the saved
    // copy is the only thing left saying the recording is a favourite.
    expect(mockDispatch).not.toHaveBeenCalledWith(expect.objectContaining({
      type: 'favoritesExternal/removeFavoriteExternal',
    }));
    expect(mockNotifyError).toHaveBeenCalled();
  });

  it('removes a saved record by pressing the heart of the copy that holds it', async () => {
    mockFavorites = [favorite()];

    const view = await render(<Harness song={externalSong} />);
    expect(view.getByTestId('state').props.accessibilityState.selected).toBe(true);
    await press(view);

    expect(mockUnstar).not.toHaveBeenCalled();
    expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: 'favoritesExternal/removeFavoriteExternal',
      payload: { serverId: 'server', localId: externalSong.localId },
    }));
  });

  it('leaves a lookalike recording alone', async () => {
    // Same title and credit line, no shared identifier: a live version is not
    // the studio recording, and un-favouriting one may not delete the other.
    mockFavorites = [favorite({ localId: 'local:song:ext:deezer:live' as any, externalIds: {} })];

    const view = await render(<Harness song={externalSong} />);
    await press(view);

    expect(view.getByTestId('state').props.accessibilityState.selected).toBe(false);
    expect(mockDispatch).not.toHaveBeenCalledWith(expect.objectContaining({
      type: 'favoritesExternal/removeFavoriteExternal',
    }));
  });
});

describe('useSongFavorite — one kind at a time', () => {
  it('is not filled by a saved album sharing the track record id', async () => {
    mockFavorites = [favorite({ localId: 'local:album:ext:deezer:album' as any, unit: 'album' })];

    const view = await render(<Harness song={externalSong} />);

    expect(view.getByTestId('state').props.accessibilityState.selected).toBe(false);
  });

  it('reports no favourite for a missing song', async () => {
    const view = await render(<Harness song={null} />);
    await press(view);

    expect(view.getByTestId('state').props.accessibilityState.selected).toBe(false);
    expect(mockStar).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();
  });
});
