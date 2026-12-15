import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { Album } from '@/domain/entities/Album';
import type { Playlist } from '@/domain/entities/Playlist';
import type { Song } from '@/domain/entities/Song';
import { ExternalRecommendedSection } from './ExternalRecommendedSection';

const mockFetchAlbum = jest.fn();
const mockReview = jest.fn((_props: { album: Album; track?: { title: string; artist: string } }) => null);
let mockHasTrackDownloader = true;
let mockHubEnabled = false;
const provenance = { origin: 'integration', providerId: 'deezer' } as const;
const mockSongs = [
  { localId: 'song-1', provenance, externalIds: {}, title: 'Selected song', artist: { name: 'Artist A' }, album: { nativeId: 'album-1' } },
  { localId: 'song-2', provenance, externalIds: {}, title: 'Another song', artist: { name: 'Artist B' }, album: { nativeId: 'album-1' } },
] as Song[];
const playlistSongs = [{ ...mockSongs[0], localId: 'seed', title: 'Seed' }] as Song[];

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('react-redux', () => ({ useSelector: () => true }));
jest.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: mockSongs, isLoading: false, isFetching: false }) }));
jest.mock('@/features/theme/useTheme', () => ({ useTheme: () => ({ colors: {} }) }));
jest.mock('@/features/theme/useIconSize', () => ({ useIconSize: () => ({ row: 20 }) }));
jest.mock('@/features/connectivity/useIsOffline', () => ({ useIsOffline: () => false }));
jest.mock('@/features/downloaders/registry', () => ({ useAnyTrackDownloaderConnected: () => mockHasTrackDownloader }));
jest.mock('@/features/external-streaming/useHubStatus', () => ({
  useHubStatus: () => ({ status: { access: mockHubEnabled ? 'enabled' : 'unavailable' }, refresh: jest.fn() }),
}));
jest.mock('@/providers/registry/pageSources', () => ({
  SCROBBLES_AVAILABLE: true,
  fetchCatalogueAlbum: (...args: unknown[]) => mockFetchAlbum(...args),
}));
jest.mock('@/providers/registry/artistSources', () => ({ ARTIST_CATALOGUE: { badge: { letter: 'D', color: '#888' } } }));
jest.mock('@/components/useSheetRef', () => ({ useSheetRef: () => ({ current: { present: jest.fn() } }) }));
jest.mock('@/components/options/GetReviewSheet', () => ({ __esModule: true, default: (props: Parameters<typeof mockReview>[0]) => mockReview(props) }));
jest.mock('@/components/toast', () => ({ notify: { error: jest.fn() } }));
jest.mock('@/components/SourceBadge', () => () => null);
jest.mock('@/components/SectionHeader', () => () => null);
jest.mock('@/components/IconActionButton', () => () => null);
jest.mock('@/components/SkeletonListRow', () => () => null);
jest.mock('./Rows', () => ({
  // A plain press target: whether the row *offers* the acquisition is the row's
  // own contract (Rows.test.tsx). This screen is tested for what it does when a
  // press arrives, so a stub that gated the press on `hasDownloader` would be
  // testing the parent through the child's answer.
  ExternalRow: ({ song, onDownload }: { song: Song; onDownload: (song: Song) => void }) => {
    const { Pressable, Text } = require('react-native');
    return <Pressable onPress={() => onDownload(song)}><Text>{song.title}</Text></Pressable>;
  },
}));

beforeEach(() => {
  mockHasTrackDownloader = true;
  mockHubEnabled = false;
  mockReview.mockClear();
  mockFetchAlbum.mockReset().mockResolvedValue({ nativeId: 'album-1', title: 'Containing album' });
});

it('reviews the selected recommendation as one track, even when two songs share an album', async () => {
  const view = await render(<ExternalRecommendedSection playlist={{ localId: 'favourites' } as Playlist} songs={playlistSongs} onRefreshExternal={jest.fn()} />);
  await act(async () => { await fireEvent.press(view.getByText('Selected song')); });
  // The track's own identity travels with its name: a hub acquisition is
  // addressed by the provider id and the want's row is found by the local id.
  await waitFor(() => expect(mockReview).toHaveBeenLastCalledWith(expect.objectContaining({
    track: expect.objectContaining({ title: 'Selected song', artist: 'Artist A', localId: 'song-1' }),
  })));
  await act(async () => { await fireEvent.press(view.getByText('Another song')); });
  await waitFor(() => expect(mockReview).toHaveBeenLastCalledWith(expect.objectContaining({
    track: expect.objectContaining({ title: 'Another song', artist: 'Artist B', localId: 'song-2' }),
  })));
});

it('does not offer a track request without a track-capable downloader', async () => {
  mockHasTrackDownloader = false;
  const view = await render(<ExternalRecommendedSection playlist={{ localId: 'favourites' } as Playlist} songs={playlistSongs} onRefreshExternal={jest.fn()} />);
  await act(async () => { await fireEvent.press(view.getByText('Selected song')); });
  expect(mockFetchAlbum).not.toHaveBeenCalled();
  expect(mockReview).not.toHaveBeenCalled();
});

it('opens Get with the hub alone, without a downloader connected', async () => {
  mockHasTrackDownloader = false;
  mockHubEnabled = true;
  const view = await render(<ExternalRecommendedSection playlist={{ localId: 'favourites' } as Playlist} songs={playlistSongs} onRefreshExternal={jest.fn()} />);
  await act(async () => { await fireEvent.press(view.getByText('Selected song')); });
  await waitFor(() => expect(mockReview).toHaveBeenLastCalledWith(expect.objectContaining({
    track: expect.objectContaining({ title: 'Selected song', artist: 'Artist A', localId: 'song-1' }),
  })));
});
