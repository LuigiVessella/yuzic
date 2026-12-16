import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import type { Song } from '@/domain/entities/Song';
import type { FavoriteExternal } from '@/state/redux/slices/favoritesExternalSlice';
import type { Want } from '@/state/redux/slices/wantsSlice';
import { FAVORITES_ID } from '@/constants/favorites';

const mockDownload = jest.fn();
const mockStar = jest.fn().mockResolvedValue(undefined);
const mockUnstar = jest.fn().mockResolvedValue(undefined);
const mockDispatch = jest.fn();
let mockDownloader = false;
let mockHubEnabled = true;
let mockWantStatus: { kind: string; progress?: number } = { kind: 'saved' };
let mockWants: Want[] = [];
let mockFavorites: FavoriteExternal[] = [];
let mockStarredSongs: Song[] = [];
let mockLocalSong: Song | null = null;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('react-redux', () => ({
  useSelector: (selector: (state: any) => unknown) => selector({
    servers: { activeServerId: 'server', servers: [{ id: 'server' }] },
    favoritesExternal: { byServer: { server: mockFavorites } },
    wants: { byServer: { server: mockWants } },
  }),
  useDispatch: () => mockDispatch,
}));
jest.mock('@/features/theme/useTheme', () => ({
  useTheme: () => ({ colors: { secondary: '#fff', subtext: '#aaa', muted: '#777', placeholder: '#666' } }),
}));
jest.mock('@/features/theme/useIconSize', () => ({
  useIconSize: () => ({ row: 20, secondary: 18, badge: 12 }),
}));
jest.mock('@/components/MediaListRow', () => {
  const React = require('react');
  const { Text, View } = require('react-native');
  // Renders the slots the real row fills — the status badge lives on the
  // subtitle line, so a stub without it cannot see the thing under test.
  return function MediaListRow({ title, subtitle, subtitleTrailing, trailing }: any) {
    return (
      <View>
        <Text>{title}</Text>
        <View>
          <Text>{subtitle}</Text>
          {subtitleTrailing}
        </View>
        {trailing}
      </View>
    );
  };
});
jest.mock('@/components/Touchable', () => require('react-native').Pressable);
jest.mock('@/components/toast', () => ({ notify: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/components/haptics', () => ({ selection: jest.fn() }));
jest.mock('@/features/playback/PlayingContext', () => ({
  usePlayingActions: () => ({ playRecording: jest.fn() }),
}));
jest.mock('@/features/entity-actions/SongActionSheetContext', () => ({
  useSongActionSheets: () => ({ openSongOptions: jest.fn() }),
}));
jest.mock('@/features/playlist/useAddSongToPlaylist', () => ({
  useAddSongToPlaylist: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock('@/features/library/useLocalFirst', () => ({
  useLocalFirst: () => ({ localSong: () => mockLocalSong }),
}));
jest.mock('@/features/library/useStarredSongs', () => ({
  useStarredSongs: () => ({ songs: mockStarredSongs }),
}));
jest.mock('@/features/library/useStarSong', () => ({
  useStarSong: () => ({ mutateAsync: mockStar, isPending: false }),
}));
jest.mock('@/features/library/useUnstarSong', () => ({
  useUnstarSong: () => ({ mutateAsync: mockUnstar, isPending: false }),
}));
jest.mock('@/features/connectivity/useIsOffline', () => ({ useIsOffline: () => false }));
jest.mock('@/features/downloaders/registry', () => ({
  useAnyTrackDownloaderConnected: () => mockDownloader,
}));
jest.mock('@/features/external-streaming/useHubStatus', () => ({
  useHubStatus: () => ({ status: { access: mockHubEnabled ? 'enabled' : 'unavailable' } }),
}));
jest.mock('@/features/wants/useWantRowStatus', () => ({
  useWantRowStatus: () => () => mockWantStatus,
}));
jest.mock('@/features/wants/WantStatusBadge', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return function WantStatusBadge({ status }: any) {
    return <Text testID={`want-status-${status.kind}`}>{status.kind}</Text>;
  };
});

import { ExternalRow, LocalRow } from './Rows';

const artist: Song['artist'] = {
  localId: 'local:artist:srv:server:artist' as Song['artist']['localId'], nativeId: 'artist', name: 'Artist',
  cover: { kind: 'none' }, externalIds: {},
};
const album: Song['album'] = {
  localId: 'local:album:srv:server:album' as Song['album']['localId'], nativeId: 'album', title: 'Album',
  cover: { kind: 'none' }, externalIds: {},
};
const serverSong: Song = {
  localId: 'local:song:srv:server:track' as Song['localId'], nativeId: 'track',
  provenance: { origin: 'server', serverId: 'server' }, externalIds: { mbid: 'recording-1' },
  title: 'Server Track', artist, album, cover: { kind: 'none' },
  durationSeconds: 180, contentKind: 'song', genres: [],
};
const externalSong: Song = {
  ...serverSong,
  localId: 'local:song:ext:deezer:external-track' as Song['localId'],
  nativeId: 'external-track',
  provenance: { origin: 'integration', providerId: 'deezer' },
  contentKind: 'preview',
};

beforeEach(() => {
  mockDownload.mockClear();
  mockStar.mockClear();
  mockUnstar.mockClear();
  mockDispatch.mockClear();
  mockDownloader = false;
  mockHubEnabled = true;
  mockWantStatus = { kind: 'saved' };
  mockWants = [];
  mockFavorites = [];
  mockStarredSongs = [];
  mockLocalSong = null;
});

describe('ExternalRow acquisition affordance', () => {
  it('opens Get with only the Hub enabled, without requiring a downloader', async () => {
    const screen = await render(<ExternalRow song={externalSong} hasDownloader={false} onDownload={mockDownload} />);

    await fireEvent.press(screen.getByLabelText('a11y.playlist.downloadSong'));

    expect(mockDownload).toHaveBeenCalledWith(externalSong);
  });

  it('shows the live Get state instead of another acquisition button', async () => {
    mockWantStatus = { kind: 'downloading', progress: 42 };
    mockWants = [{
      localId: externalSong.localId,
      externalIds: externalSong.externalIds,
      unit: 'track', title: externalSong.title, artist: externalSong.artist.name,
      origin: 'search', createdAt: 1, updatedAt: 1,
    }];

    const screen = await render(<ExternalRow song={externalSong} hasDownloader={false} onDownload={mockDownload} />);

    expect(screen.getByTestId('want-status-downloading')).toBeTruthy();
    expect(screen.queryByLabelText('a11y.playlist.downloadSong')).toBeNull();
    expect(mockDownload).not.toHaveBeenCalled();
  });
});

describe('LocalRow favorite contract', () => {
  it('uses the shared Favorite action rather than a separate add-to-playlist heart', async () => {
    const screen = await render(<LocalRow song={serverSong} playlistId="playlist-1" />);

    await fireEvent.press(screen.getByLabelText('a11y.rows.addToFavorites'));

    expect(mockStar).toHaveBeenCalledWith(serverSong);
  });
});

describe('LocalRow add-to-playlist inside Favorites', () => {
  it('hides the "add to playlist" button when inside the Preferiti collection', async () => {
    const screen = await render(<LocalRow song={serverSong} playlistId={FAVORITES_ID} />);

    expect(screen.queryByLabelText('a11y.playlist.addSong')).toBeNull();
    // The heart stays: it is the only add/remove control for the collection.
    expect(screen.getByLabelText('a11y.rows.addToFavorites')).toBeTruthy();
  });

  it('keeps the "add to playlist" button for an ordinary playlist', async () => {
    const screen = await render(<LocalRow song={serverSong} playlistId="playlist-1" />);

    expect(screen.queryByLabelText('a11y.playlist.addSong')).toBeTruthy();
  });
});
