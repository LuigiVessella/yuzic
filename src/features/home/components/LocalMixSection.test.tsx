import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';

import LocalMixHero from './LocalMixSection';
import { useLocalMix } from '../hooks/useLocalMix';
import { useApi } from '@/providers/registry/useApi';
import { useServerReachable } from '@/features/connectivity/useServerReachable';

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
    preferLocalSong: (song: unknown) => song,
  }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  // The collage's artwork key lives in the cover registry, which loads i18n on
  // the way to a server adapter. The plugin is what `src/i18n.ts` hands to
  // `use()`, and a missing one throws there.
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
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

const mockPlaySongs = jest.fn();
const mockPlayRecording = jest.fn();
let mockCanPrepare = false;
jest.mock('@/features/playback/PlayingContext', () => ({
  usePlayingActions: () => ({ playSongs: mockPlaySongs, playRecording: mockPlayRecording }),
  useBridgePlaybackControls: () => ({ canPrepare: mockCanPrepare }),
}));

jest.mock('@/features/entity-actions/SongActionSheetContext', () => ({
  useSongActionSheets: () => ({ openSongOptions: jest.fn() }),
}));

jest.mock('@/features/offline/DownloadContext', () => ({
  useDownloadState: () => ({ isTrackDownloaded: () => false }),
}));

jest.mock('@/features/settings/sources/useSourceUse', () => ({
  useSourceUse: () => false,
}));

jest.mock('@/components/options/SongOptions', () => 'SongOptions');
jest.mock('@/components/MediaImage', () => ({ MediaImage: () => null }));
jest.mock('@/features/theme/useIconSize', () => ({ useIconSize: () => ({ row: 18 }) }));
jest.mock('@/features/song/useSongsById', () => ({
  useSongsById: () => mockSongsById,
}));
jest.mock('@/components/SkeletonListRow', () => 'SkeletonListRow');

jest.mock('@/components/useSheetRef', () => ({
  useSheetRef: () => ({ current: null }),
}));

jest.mock('@/components/toast', () => ({
  notify: { info: jest.fn(), success: jest.fn(), error: jest.fn(), loading: jest.fn(), dismiss: jest.fn() },
}));

jest.mock('@/components/MediaListRow', () => {
  const { Text: RNText, Pressable: RNPressable } = require('react-native');
  // Carries `onPress`/`disabled` through, which the shelf's whole bug was
  // about: the real row disables itself when given neither a handler nor a
  // collection, and a mock that drops both cannot see that.
  return function MockMediaListRow({ title, onPress, disabled }: any) {
    return (
      <RNPressable testID={`row-${title}`} onPress={onPress} disabled={disabled}>
        <RNText>{title}</RNText>
      </RNPressable>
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

jest.mock('@/features/connectivity/useServerReachable', () => ({
  useServerReachable: jest.fn(() => true),
}));

// `useSongsById` now reads the catalog through `useTracks`, which goes
// through `useOfflineFirstQuery` and so calls the real `useNetInfo` — this
// suite doesn't exercise offline behavior, so it's always "online" here.
jest.mock('@react-native-community/netinfo', () => ({
  useNetInfo: () => ({ isConnected: true, isInternetReachable: true }),
}));

// The shelf's own gating (seeds present, similarity capability present,
// server reachable) is what's worth asserting here — the actual
// fetch/merge is the same pattern already covered elsewhere (queueProviders,
// ServerRandomSection). Mocking `useQuery` keeps this synchronous.
const mockUseQuery = jest.fn();
const mockQueryClient = {};
jest.mock('@tanstack/react-query', () => ({
  useQuery: (...args: unknown[]) => mockUseQuery(...args),
  useQueryClient: () => mockQueryClient,
}));
jest.mock('@/features/recommendations/useRecommendationCandidates', () => ({
  useRecommendationCandidates: () => ({ collectCollaborative: jest.fn() }),
}));
jest.mock('@/features/recommendations/useCollaborativeRecommendations', () => ({
  useCollaborativeRecommendations: (_refresh: number, enabled: boolean) => ({
    entries: enabled ? mockPersonalEntries : [],
    pending: false,
  }),
}));
jest.mock('@/features/listening/useListenerModel', () => ({ useListenerModel: () => ({ informed: false }) }));

/** The library the local mix seeds from, keyed the way `useSongsById` keys it. */
let mockSongsById = new Map<string, Song>();

const mockGetSimilarSongs = jest.fn();
import type { Song } from '@/domain/entities/Song';
import { makeLocalId } from '@/domain/identity/LocalId';
import { integrationProvenance, serverProvenance } from '@/domain/identity/Provenance';
import { recommendationFromSong, type RecommendationEntry } from '@/features/recommendations/rankRecommendations';

jest.mock('@/providers/registry/useApi', () => ({
  useApi: jest.fn(),
}));

const provenance = serverProvenance('server-A');

/** A domain song, built the way a mapper would build one. */
function domainSong(nativeId: string, title: string, artistName: string): Song {
  return {
    localId: makeLocalId('song', provenance, nativeId),
    nativeId,
    provenance,
    externalIds: {},
    title,
    artist: {
      localId: makeLocalId('artist', provenance, 'a1'),
      nativeId: 'a1',
      externalIds: {},
      name: artistName,
      cover: { kind: 'none' },
    },
    album: {
      localId: makeLocalId('album', provenance, 'al1'),
      nativeId: 'al1',
      externalIds: {},
      title: 'Album',
      cover: { kind: 'none' },
    },
    cover: { kind: 'none' },
    durationSeconds: 180,
    contentKind: 'song',
    genres: [],
  };
}

const sampleSimilarSong = domainSong('s1', 'Similar Song', 'Some Artist');
let mockPersonalEntries: RecommendationEntry[] = [];

/** What the local-mix query itself resolves to; set per test. */
let similarQueryResult: { data: Song[] | undefined; isLoading: boolean } = { data: [], isLoading: false };

function LocalMixSection({ sectionKey }: { sectionKey: string }) {
  const { songs, isLoading } = useLocalMix();
  return <LocalMixHero sectionKey={sectionKey} refreshKey={0} songs={songs} pending={isLoading} />;
}

function renderWithStore(
  ui: React.ReactElement,
  {
    songPlays = { 's1:seed1': 5 },
    tracks = [domainSong('seed1', 'Seed Song', 'Seed Artist')],
  }: { songPlays?: Record<string, number>; tracks?: Song[] } = {}
) {
  // There is no Redux catalog slice to seed any more; the seeds come from the
  // lookup hook, which reads the query-backed catalog.
  mockSongsById = new Map(tracks.map(song => [song.nativeId, song]));
  mockUseQuery.mockReturnValue(similarQueryResult);

  // The local half of a play count comes from the listening log now, not from
  // a counter in `stats` — so a seed the shelf needs has to be a rollup here.
  const totals = Object.fromEntries(
    Object.entries(songPlays).map(([key, plays]) => [
      key,
      { plays, starts: plays, rejections: 0, seconds: plays * 200, firstAt: 1, lastAt: 1 },
    ]),
  );

  const store = configureStore({
    reducer: {
      stats: (state = {
        serverSongPlays: {},
        serverSongLastPlayedAt: {},
      }) => state,
      listening: (state = { events: [], totals, albums: {}, artists: {}, playlists: {} }) => state,
      servers: (state = { activeServerId: 's1' }) => state,
    },
  });

  return render(<Provider store={store}>{ui}</Provider>);
}

describe('LocalMixSection', () => {
  beforeEach(() => {
    mockUseQuery.mockReset();
    mockPlaySongs.mockReset();
    mockPlayRecording.mockReset();
    mockPersonalEntries = [];
    mockCanPrepare = false;
    mockGetSimilarSongs.mockReset();
    (useApi as jest.Mock).mockReturnValue({
      similar: { getSimilarSongs: mockGetSimilarSongs },
    });
    (useServerReachable as jest.Mock).mockReturnValue(true);
  });

  it('seeds the library fallback from play-stats and server similarity', async () => {
    similarQueryResult = { data: [sampleSimilarSong], isLoading: false };

    const view = await renderWithStore(<LocalMixSection sectionKey="localMix" />);

    expect(view.getByText('Similar Song')).toBeTruthy();
    // The query fn is passed to useQuery rather than invoked directly here,
    // but the call must be enabled — proving it depends on seeds + adapter
    // presence, not on any external-discovery flag.
    const options = mockUseQuery.mock.calls[0]?.[0];
    expect(options.enabled).toBe(true);
  });

  it('hides when there is no play history to seed from', async () => {
    similarQueryResult = { data: [], isLoading: false };

    const view = await renderWithStore(<LocalMixSection sectionKey="localMix" />, {
      songPlays: {},
      tracks: [],
    });

    expect(view.toJSON()).toBeNull();
    const options = mockUseQuery.mock.calls[0]?.[0];
    expect(options.enabled).toBe(false);
  });

  it('hides when the server adapter has no similarity capability', async () => {
    (useApi as jest.Mock).mockReturnValue({ similar: {} });
    similarQueryResult = { data: [], isLoading: false };

    const view = await renderWithStore(<LocalMixSection sectionKey="localMix" />);

    expect(view.toJSON()).toBeNull();
    const options = mockUseQuery.mock.calls[0]?.[0];
    expect(options.enabled).toBe(false);
  });

  it('stays hidden when the similarity expansion has no results', async () => {
    similarQueryResult = { data: [], isLoading: false };

    const view = await renderWithStore(<LocalMixSection sectionKey="localMix" />);

    expect(view.toJSON()).toBeNull();
  });

  it('shows a loading skeleton while the query is in flight', async () => {
    similarQueryResult = { data: [], isLoading: true };

    const view = await renderWithStore(<LocalMixSection sectionKey="localMix" />);

    expect(view.toJSON()).not.toBeNull();
  });

  it('is not gated behind external-discovery enablement', async () => {
    // No Deezer/ListenBrainz mock reads any setting here — presence depends
    // only on play-stats + server similarity + reachability, asserted above.
    // This test documents that guarantee explicitly for reviewers.
    similarQueryResult = { data: [sampleSimilarSong], isLoading: false };

    const view = await renderWithStore(<LocalMixSection sectionKey="localMix" />);

    expect(view.getByText('Similar Song')).toBeTruthy();
  });

  it('plays the mix from the tapped song, rather than sitting there inert (#264)', async () => {
    // The shelf passed `SongRow` neither `onPress` nor `collection`, and the
    // row disables itself on exactly that pair — so every track was
    // untappable and only the shuffle button on the full screen worked.
    similarQueryResult = { data: [sampleSimilarSong], isLoading: false };

    const view = await renderWithStore(<LocalMixSection sectionKey="localMix" />);
    fireEvent.press(view.getByTestId('row-Similar Song'));

    expect(mockPlaySongs).toHaveBeenCalledWith(
      [expect.objectContaining({ title: 'Seed Song' }), expect.objectContaining({ title: 'Similar Song' })],
      expect.objectContaining({ startIndex: 1, contextId: 'local-mix' }),
    );
  });

  it('leaves its rows enabled', async () => {
    similarQueryResult = { data: [sampleSimilarSong], isLoading: false };

    const view = await renderWithStore(<LocalMixSection sectionKey="localMix" />);

    expect(view.getByTestId('row-Similar Song').props.disabled).toBeFalsy();
  });

  it('opens external tracks individually and keeps library playback in the local mix queue', async () => {
    similarQueryResult = { data: [sampleSimilarSong], isLoading: false };
    const external = {
      ...domainSong('personal', 'Personal Recording', 'Another Artist'),
      provenance: integrationProvenance('listenbrainz'),
    };
    mockCanPrepare = true;
    mockPersonalEntries = [recommendationFromSong(external, 'listenbrainz-collaborative', 0)];
    const view = await renderWithStore(<LocalMixSection sectionKey="localMix" />);

    fireEvent.press(view.getByTestId('row-Personal Recording'));
    expect(mockPlayRecording).toHaveBeenCalledWith(external, 'discovery');
    expect(mockPlaySongs).not.toHaveBeenCalled();

    fireEvent.press(view.getByTestId('row-Similar Song'));
    expect(mockPlaySongs).toHaveBeenCalledWith([expect.objectContaining({ title: 'Seed Song' }), sampleSimilarSong],
      { startIndex: 1, contextId: 'local-mix' });
    fireEvent.press(view.getByTestId('home-mix-play'));
    expect(mockPlaySongs).toHaveBeenLastCalledWith([expect.objectContaining({ title: 'Seed Song' }), sampleSimilarSong],
      { shuffle: false, contextId: 'local-mix' });

    mockCanPrepare = false;
    const fallback = await renderWithStore(<LocalMixSection sectionKey="localMix" />);
    expect(fallback.queryByText('Personal Recording')).toBeNull();
    expect(fallback.getByText('Similar Song')).toBeTruthy();
  });
});
