import React, { type PropsWithChildren } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import listenbrainz, { setUsername, setCollaborativeEnabled } from '@/state/redux/slices/listenbrainzSlice';
import { buildLibraryIndex } from '@/features/library/localFirst';
import { UNINFORMED_MODEL as mockUninformedModel } from '@/features/listening/listenerModel';
import type { RecommendationCandidate } from '@/domain/playback/RecommendationCandidate';
import type { DiscoveryContext } from '@/providers/registry/contextDiscovery';
import { useContextDiscovery } from './useContextDiscovery';
import { candidateSong } from './recommendationSong';

const mockPublic = jest.fn();
const mockCollectPersonal = jest.fn();
const mockCatalog = { match: buildLibraryIndex({ songs: [], artists: [], albums: [] }), artists: new Map(), songByNativeId: new Map() };
jest.mock('@/providers/registry/contextDiscovery', () => ({
  CONTEXT_TAG_USE: 'listenbrainz.homeShelves', CONTEXT_INDEX_USE: 'musicbrainz.search',
  CONTEXT_TAG_CATALOGUE: 'listenbrainz', CONTEXT_TAG_SOURCE: 'listenbrainz-tag-radio',
  selectContextIndexUrl: () => undefined,
  readContextDiscovery: (...args: unknown[]) => mockPublic(...args),
}));
jest.mock('@/features/recommendations/useRecommendationCandidates', () => ({
  useRecommendationCandidates: () => ({ collectCollaborative: mockCollectPersonal, serverOnline: true }),
}));
jest.mock('@/features/playback/PlayingContext', () => ({ useBridgePlaybackControls: () => ({ canPrepare: false }) }));
jest.mock('@/features/listening/useListenerModel', () => ({ useListenerModel: () => mockUninformedModel }));
jest.mock('@/features/library/useCatalogStore', () => ({ useCatalogStore: () => mockCatalog }));
jest.mock('@/features/offline/DownloadContext', () => ({
  useDownloadState: () => ({ isTrackDownloaded: () => false, downloadedTrackCount: 0 }),
}));

const candidate = (title: string, suffix: number, provider = 'listenbrainz-tag-radio'): RecommendationCandidate => ({
  title, rank: 0, artist: 'Artist', recordingIds: { mbid: `401c1a5d-56e7-434d-b07e-a14d4e7eb83${suffix}` }, provider,
});
const energy = candidate('House track', 1);
const relax = candidate('Ambient track', 2);
const affinity = candidate('Personal track', 3, 'listenbrainz-collaborative');
const serverId = 'server-a';

function setup(tags = true) {
  const client = new QueryClient();
  const store = configureStore({ reducer: {
    listenbrainz, servers: () => ({ activeServerId: serverId }),
    settingsSources: () => ({ uses: { 'listenbrainz.homeShelves': tags } }),
    listening: () => ({ totals: {} }), stats: () => ({ serverSongLastPlayedAt: {}, serverSongPlays: {} }),
  } });
  const wrapper = ({ children }: PropsWithChildren) => (
    <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
  );
  return { client, store, wrapper };
}

beforeEach(() => {
  jest.resetAllMocks();
  mockPublic.mockImplementation(async (context: DiscoveryContext) => ({
    candidates: [context === 'relax' ? relax : energy], incomplete: false, freshFor: 60_000,
  }));
  mockCollectPersonal.mockResolvedValue({
    entries: [{ candidate: affinity, song: candidateSong(affinity) }], freshFor: 60_000,
  });
});

it('fetches the selected context on demand without tags or tracks in the library, keeps metadata without Bridge, and reuses the cached pool', async () => {
  const { client, wrapper } = setup();
  const view = await renderHook(({ context }: { context: DiscoveryContext }) => useContextDiscovery(context, true), {
    wrapper, initialProps: { context: 'energy' },
  });
  await waitFor(() => expect(view.result.current.songs.map(song => song.title)).toEqual(['House track']));
  expect(view.result.current.canPrepare).toBe(false);
  expect(mockPublic).toHaveBeenCalledTimes(1);
  await view.rerender({ context: 'relax' });
  await waitFor(() => expect(view.result.current.songs.map(song => song.title)).toEqual(['Ambient track']));
  await view.rerender({ context: 'energy' });
  await waitFor(() => expect(view.result.current.songs.map(song => song.title)).toEqual(['House track']));
  expect(mockPublic.mock.calls.map(([context]) => context)).toEqual(['energy', 'relax']);
  expect(mockCollectPersonal).not.toHaveBeenCalled();
  await view.unmount();
  client.clear();
});

it('uses a consent-gated CF account for Discovery and removes its results on revocation', async () => {
  const { client, store, wrapper } = setup(false);
  store.dispatch(setUsername({ serverId, value: 'listener' }));
  const view = await renderHook(() => useContextDiscovery('discovery', true), { wrapper });
  expect(view.result.current.songs).toHaveLength(0);
  expect(mockCollectPersonal).not.toHaveBeenCalled();
  expect(mockPublic).not.toHaveBeenCalled();
  await act(async () => { store.dispatch(setCollaborativeEnabled({ serverId, value: true })); });
  await waitFor(() => expect(view.result.current.songs.map(song => song.title)).toEqual(['Personal track']));
  expect(mockCollectPersonal).toHaveBeenCalledTimes(1);
  await act(async () => { store.dispatch(setCollaborativeEnabled({ serverId, value: false })); });
  expect(view.result.current.songs).toHaveLength(0);
  await view.unmount();
  client.clear();
});

it('skips public fetches offline, shares an in-flight pool and ignores stale chips on a fast switch', async () => {
  const { client, wrapper } = setup();
  const pool = (row: RecommendationCandidate) => ({ candidates: [row], incomplete: false, freshFor: 60_000 });
  let finishEnergy!: () => void;
  mockPublic.mockImplementation((context: DiscoveryContext) => context === 'energy'
    ? new Promise(resolve => { finishEnergy = () => resolve(pool(energy)); })
    : Promise.resolve(pool(relax)));
  const first = await renderHook(({ context, online }: { context: DiscoveryContext; online: boolean }) =>
    useContextDiscovery(context, online), { wrapper, initialProps: { context: 'energy', online: false } });
  expect(mockPublic).not.toHaveBeenCalled();
  await first.rerender({ context: 'energy', online: true });
  await waitFor(() => expect(mockPublic).toHaveBeenCalledTimes(1));
  const second = await renderHook(() => useContextDiscovery('energy', true), { wrapper });
  expect(mockPublic).toHaveBeenCalledTimes(1);
  await first.rerender({ context: 'relax', online: true });
  await waitFor(() => expect(first.result.current.songs.map(song => song.title)).toEqual(['Ambient track']));
  await act(async () => { finishEnergy(); });
  await waitFor(() => expect(second.result.current.songs.map(song => song.title)).toEqual(['House track']));
  expect(first.result.current.songs.map(song => song.title)).toEqual(['Ambient track']);
  await first.rerender({ context: 'energy', online: true });
  expect(first.result.current.songs.map(song => song.title)).toEqual(['House track']);
  expect(mockPublic.mock.calls.map(([context]) => context)).toEqual(['energy', 'relax']);
  expect(mockCollectPersonal).not.toHaveBeenCalled();
  await second.unmount();
  await first.unmount();
  client.clear();
});
