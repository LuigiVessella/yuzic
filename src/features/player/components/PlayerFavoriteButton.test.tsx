import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import type { Song } from '@/domain/entities/Song';
import type { FavoriteExternal } from '@/state/redux/slices/favoritesExternalSlice';

const mockStar = jest.fn().mockResolvedValue(undefined);
const mockUnstar = jest.fn().mockResolvedValue(undefined);
const mockError = jest.fn();
const mockDispatch = jest.fn();
let mockSongs: Song[] = [];
let mockFavorites: FavoriteExternal[] = [];
let mockLocalSong: Song | null = null;
jest.mock('react-redux', () => ({
  useSelector: (selector: (state: any) => unknown) => selector({
    servers: { activeServerId: 'server', servers: [{ id: 'server' }] },
    favoritesExternal: { byServer: { server: mockFavorites } },
  }),
  useDispatch: () => mockDispatch,
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/features/library/useStarSong', () => ({ useStarSong: () => ({ mutateAsync: mockStar }) }));
jest.mock('@/features/library/useUnstarSong', () => ({ useUnstarSong: () => ({ mutateAsync: mockUnstar }) }));
jest.mock('@/features/library/useStarredSongs', () => ({ useStarredSongs: () => ({ songs: mockSongs }) }));
jest.mock('@/features/library/useLocalFirst', () => ({
  useLocalFirst: () => ({ localSong: () => mockLocalSong }),
}));
jest.mock('@/features/connectivity/useIsOffline', () => ({ useIsOffline: () => true }));
jest.mock('@/components/haptics', () => ({ selection: () => {} }));
jest.mock('@/components/toast', () => ({ notify: { success: () => {}, error: (...args: unknown[]) => mockError(...args) } }));
jest.mock('@/components/Touchable', () => require('react-native').Pressable);

import PlayerFavoriteButton from './PlayerFavoriteButton';
const song = {
  localId: 'local:song:srv:server:native',
  nativeId: 'native',
  title: 'Title',
  provenance: { origin: 'server', serverId: 'server' },
  externalIds: { mbid: 'recording-1' },
  artist: {
    localId: 'local:artist:srv:server:artist', nativeId: 'artist', name: 'Artist',
    cover: { kind: 'none' }, externalIds: {},
  },
  album: {
    localId: 'local:album:srv:server:album', nativeId: 'album', title: 'Album',
    cover: { kind: 'none' }, externalIds: {},
  },
  cover: { kind: 'none' },
  durationSeconds: 180,
  contentKind: 'song',
  genres: [],
} as unknown as Song;

beforeEach(() => {
  mockSongs = [];
  mockFavorites = [];
  mockLocalSong = null;
  mockStar.mockClear();
  mockUnstar.mockClear();
  mockError.mockClear();
  mockDispatch.mockClear();
});

it('uses the existing offline-aware favorite mutation', async () => {
  const screen = await render(<PlayerFavoriteButton song={song} />);
  await fireEvent.press(screen.getByRole('button'));
  expect(mockStar).toHaveBeenCalledWith(song);
});

it('shows the shared favorite state and removes by server id', async () => {
  mockSongs = [song];
  const screen = await render(<PlayerFavoriteButton song={song} />);
  await fireEvent.press(screen.getByRole('button', { selected: true }));
  expect(mockUnstar).toHaveBeenCalledWith('native');
});

it('does not send foreign server or integration ids to the active server', async () => {
  const foreign = { ...song, provenance: { origin: 'integration', providerId: 'deezer' } } as Song;
  const screen = await render(<PlayerFavoriteButton song={foreign} />);
  // Brano esterno: il cuore controlla i Preferiti esterni (dispatch mockato),
  // mai la mutation Jellyfin (mockStar).
  expect(screen.queryByRole('button')).not.toBeNull();
  expect(mockStar).not.toHaveBeenCalled();
});

const favoriteFor = (song: Song, localId = song.localId): FavoriteExternal => ({
  localId,
  externalIds: song.externalIds,
  unit: 'track',
  title: song.title,
  artist: song.artist.name,
  cover: song.cover,
  serverId: 'server',
  createdAt: 1,
  updatedAt: 1,
});

it('removes both the server star and the matching external favorite', async () => {
  const externalFavorite = favoriteFor(song, 'local:song:ext:deezer:other-copy' as Song['localId']);
  mockSongs = [song];
  mockFavorites = [externalFavorite];

  const screen = await render(<PlayerFavoriteButton song={song} />);
  await fireEvent.press(screen.getByRole('button', { selected: true }));

  expect(mockUnstar).toHaveBeenCalledWith('native');
  expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({
    type: 'favoritesExternal/removeFavoriteExternal',
    payload: { serverId: 'server', localId: externalFavorite.localId },
  }));
});

it('removes an external favorite by pressing its actual heart', async () => {
  const external = {
    ...song,
    localId: 'local:song:ext:deezer:track-1' as Song['localId'],
    provenance: { origin: 'integration', providerId: 'deezer' },
  } as Song;
  mockFavorites = [favoriteFor(external)];

  const screen = await render(<PlayerFavoriteButton song={external} />);
  await fireEvent.press(screen.getByRole('button', { selected: true }));

  expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({
    type: 'favoritesExternal/removeFavoriteExternal',
    payload: { serverId: 'server', localId: external.localId },
  }));
  expect(mockUnstar).not.toHaveBeenCalled();
});

it('unstars a matching server recording from its external result', async () => {
  const external = {
    ...song,
    localId: 'local:song:ext:deezer:track-1' as Song['localId'],
    provenance: { origin: 'integration', providerId: 'deezer' },
  } as Song;
  mockSongs = [song];
  mockLocalSong = song;

  const screen = await render(<PlayerFavoriteButton song={external} />);
  await fireEvent.press(screen.getByRole('button', { selected: true }));

  expect(mockUnstar).toHaveBeenCalledWith('native');
});
