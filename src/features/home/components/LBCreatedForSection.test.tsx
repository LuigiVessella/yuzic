import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';

import LBCreatedForSection from './LBCreatedForSection';
import type { Song } from '@/domain/entities/Song';

const mockLocalCopies = new Map<string, Song>();
const mockPlaySongs = jest.fn().mockResolvedValue(undefined);
const mockPlayRecording = jest.fn();
jest.mock('@/features/entity-actions/SongActionSheetContext', () => ({
  useSongActionSheets: () => ({ openSongOptions: jest.fn() }),
}));
jest.mock('@/components/haptics', () => ({ selection: () => {} }));
// The heart is the row's own; its writer is stubbed here so this screen's test
// does not pull the mutation graph (`useStarSong` reaches the provider registry,
// which needs a live i18n instance).
jest.mock('@/features/favorites/useSongFavorite', () => ({
  useSongFavorite: () => ({ isFavorite: false, isBusy: false, isServerFavorite: false, toggle: jest.fn() }),
}));

jest.mock('@/features/library/useLocalFirst', () => ({
  useLocalFirst: () => ({
    index: {
      songs: { size: 0, find: () => null },
      albums: { size: 0, find: () => null },
      artists: { size: 0, find: () => null },
    },
    localSong: () => null,
    localAlbum: () => null,
    localArtist: () => null,
    preferLocalSong: (song: Song) => mockLocalCopies.get(song.nativeId) ?? song,
  }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('@/features/theme/useTheme', () => ({
  useTheme: () => ({ colors: { secondary: '#000', subtext: '#666' } }),
}));

jest.mock('@/features/theme/useListDensity', () => ({
  useListDensity: () => ({ rowPadding: 8, trackRowPadding: 8, rowGap: 8 }),
}));

jest.mock('@/features/theme/useRadius', () => ({
  useRadius: () => ({ thumb: 8, pill: 999, pillFor: () => 999, card: 8 }),
}));

jest.mock('@/features/playback/PlayingContext', () => ({
  usePlayingActions: () => ({ playSongs: mockPlaySongs, playRecording: mockPlayRecording }),
}));


jest.mock('@/features/offline/DownloadContext', () => ({
  useDownloadState: () => ({ isTrackDownloaded: () => false }),
}));

jest.mock('@/features/settings/sources/useSourceUse', () => ({
  useSourceUse: () => false,
}));

jest.mock('@/components/options/SongOptions', () => 'SongOptions');

jest.mock('@/components/SkeletonListRow', () => 'SkeletonListRow');

jest.mock('@/components/useSheetRef', () => ({
  useSheetRef: () => ({ current: null }),
}));

jest.mock('@/components/toast', () => ({
  notify: { info: jest.fn(), success: jest.fn(), error: jest.fn(), loading: jest.fn(), dismiss: jest.fn() },
}));

jest.mock('@/components/MediaListRow', () => {
  const { Text: RNText, View: RNView } = require('react-native');
  return function MockMediaListRow({ title }: any) {
    return (
      <RNView>
        <RNText>{title}</RNText>
      </RNView>
    );
  };
});

jest.mock('react-native-reanimated', () => {
  const RN = require('react-native');
  return {
    __esModule: true,
    default: { View: RN.View, Text: RN.Text },
    useSharedValue: (v: unknown) => ({ value: v }),
    useAnimatedStyle: (fn: () => unknown) => fn(),
    withTiming: (v: unknown) => v,
  };
});

// The shelf's own enablement gate (discovery setting + username) is what's
// worth asserting here; the actual fetch+filter is getCreatedForPlaylists's
// own well-tested surface. Mocking `useQuery` keeps this test synchronous
// and avoids standing up a real QueryClient's background timers, which
// otherwise outlive the test and hang the runner waiting for them to settle.
const mockUseQuery = jest.fn();
jest.mock('@tanstack/react-query', () => ({
  useQuery: (...args: unknown[]) => mockUseQuery(...args),
}));

jest.mock('@/providers/integration/listenbrainz', () => ({
  getCreatedForPlaylists: jest.fn(),
}));

function renderWithStore(
  ui: React.ReactElement,
  { discoveryEnabled = true, username = 'listener' }: { discoveryEnabled?: boolean; username?: string | null } = {}
) {
  const store = configureStore({
    reducer: {
      settingsSources: (state = { uses: { "listenbrainz.homeShelves": discoveryEnabled } }) => state,
      listenbrainz: (state = { byServer: { s1: { username, token: 't' } } }) => state,
      servers: (state = { activeServerId: 's1' }) => state,
    },
  });

  return render(<Provider store={store}>{ui}</Provider>);
}

const sampleTrack: Song = {
  localId: 'local:song:ext:listenbrainz:t1' as Song['localId'],
  nativeId: 't1',
  provenance: { origin: 'integration', providerId: 'listenbrainz' },
  externalIds: {},
  title: 'Song One',
  artist: {
    localId: 'local:artist:ext:listenbrainz:a1' as Song['artist']['localId'],
    nativeId: 'a1',
    name: 'Artist One',
    cover: { kind: 'none' },
    externalIds: {},
  },
  album: {
    localId: 'local:album:ext:listenbrainz:al1' as Song['album']['localId'],
    nativeId: '',
    title: '',
    cover: { kind: 'none' },
    externalIds: {},
  },
  cover: { kind: 'none' },
  durationSeconds: 0,
  contentKind: 'preview',
  genres: [],
};

describe('LBCreatedForSection', () => {
  beforeEach(() => {
    mockUseQuery.mockReset();
    mockLocalCopies.clear();
    mockPlaySongs.mockClear();
    mockPlayRecording.mockClear();
  });

  it('plays only library copies, keeping the tapped song after missing entries', async () => {
    const owned = { ...sampleTrack, localId: 'local:song:server:s1:server-42', nativeId: 'server-42',
      provenance: { origin: 'server', serverId: 's1' }, contentKind: 'song' } as Song;
    const missing = { ...sampleTrack, localId: 'local:song:ext:listenbrainz:missing' as Song['localId'],
      nativeId: 'missing', title: 'Missing Song' };
    mockLocalCopies.set(sampleTrack.nativeId, owned);
    mockUseQuery.mockReturnValue({ data: [missing, sampleTrack], isLoading: false });
    const view = await renderWithStore(<LBCreatedForSection sectionKey="mix" mixType="daily-jams" />);
    await fireEvent.press(view.getByText('Song One'));
    expect(mockPlaySongs).toHaveBeenCalledWith([owned], { startIndex: 0, contextId: 'lb-created-for-daily-jams' });
  });

  it('opens acquisition actions for an unowned recording without sending it to the player', async () => {
    mockUseQuery.mockReturnValue({ data: [sampleTrack], isLoading: false });
    const view = await renderWithStore(<LBCreatedForSection sectionKey="mix" mixType="daily-jams" />);
    await fireEvent.press(view.getByText('Song One'));
    expect(mockPlayRecording).toHaveBeenCalledWith(sampleTrack);
    expect(mockPlaySongs).not.toHaveBeenCalled();
  });

  it('shares the same query across mix types', async () => {
    mockUseQuery.mockReturnValue({ data: [], isLoading: false });
    await renderWithStore(<>
      <LBCreatedForSection sectionKey="daily" mixType="daily-jams" />
      <LBCreatedForSection sectionKey="weekly" mixType="weekly-jams" />
    </>);
    const [daily, weekly] = mockUseQuery.mock.calls.map(call => call[0]);
    expect(daily.queryKey).toEqual(weekly.queryKey);
    expect(daily.select([{ mixType: 'weekly-jams', tracks: [sampleTrack] }])).toEqual([]);
    expect(weekly.select([{ mixType: 'weekly-jams', tracks: [sampleTrack] }])).toEqual([sampleTrack]);
  });

  it('renders a shelf with the mix tracks once loaded', async () => {
    mockUseQuery.mockReturnValue({ data: [sampleTrack], isLoading: false });

    const view = await renderWithStore(
      <LBCreatedForSection sectionKey="lbCreatedForDailyJams" mixType="daily-jams" />
    );

    expect(view.getByText('Song One')).toBeTruthy();
  });

  it('renders nothing when ListenBrainz discovery is disabled', async () => {
    mockUseQuery.mockReturnValue({ data: [sampleTrack], isLoading: false });

    const view = await renderWithStore(
      <LBCreatedForSection sectionKey="lbCreatedForDailyJams" mixType="daily-jams" />,
      { discoveryEnabled: false }
    );

    expect(view.toJSON()).toBeNull();
    // enabled: false in the useQuery call, so it never asked for data.
    const options = mockUseQuery.mock.calls[0]?.[0];
    expect(options.enabled).toBe(false);
  });

  it('renders nothing without a configured LB username', async () => {
    mockUseQuery.mockReturnValue({ data: [], isLoading: false });

    const view = await renderWithStore(
      <LBCreatedForSection sectionKey="lbCreatedForDailyJams" mixType="daily-jams" />,
      { username: '' }
    );

    expect(view.toJSON()).toBeNull();
    const options = mockUseQuery.mock.calls[0]?.[0];
    expect(options.enabled).toBe(false);
  });

  it('stays hidden when the mix has no tracks', async () => {
    mockUseQuery.mockReturnValue({ data: [], isLoading: false });

    const view = await renderWithStore(
      <LBCreatedForSection sectionKey="lbCreatedForDailyJams" mixType="daily-jams" />
    );

    expect(view.toJSON()).toBeNull();
  });

  it('shows a loading skeleton while the query is in flight', async () => {
    mockUseQuery.mockReturnValue({ data: undefined, isLoading: true });

    const view = await renderWithStore(
      <LBCreatedForSection sectionKey="lbCreatedForDailyJams" mixType="daily-jams" />
    );

    expect(view.toJSON()).not.toBeNull();
  });
});
