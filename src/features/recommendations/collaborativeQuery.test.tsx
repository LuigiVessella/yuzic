import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import type { Song } from '@/domain/entities/Song';
import { makeLocalId } from '@/domain/identity/LocalId';
import { integrationProvenance, serverProvenance } from '@/domain/identity/Provenance';
import listenbrainz, { disconnect, setCollaborativeEnabled, setUsername } from '@/state/redux/slices/listenbrainzSlice';
import type { RootState } from '@/state/redux/store';
import { collaborativeQueryOptions, holdsCollaborativeRecommendations, watchCollaborativeAccount } from './collaborativeQuery';
import { recommendationFromSong } from './rankRecommendations';
import { useDiscoveryRecommendations } from './useDiscoveryRecommendations';

const mockCollectCollaborative = jest.fn();
const mockCollectForSeed = jest.fn();
let mockCanPrepare = true;
let mockInformed = false;
let mockCatalogSongs = new Map<string, Song>();
jest.mock('@/features/recommendations/useRecommendationCandidates', () => ({
  useRecommendationCandidates: () => ({
    collectCollaborative: mockCollectCollaborative, collectForSeed: mockCollectForSeed, serverOnline: true,
  }),
}));
jest.mock('@/features/listening/useListenerModel', () => ({ useListenerModel: () => ({ informed: mockInformed }) }));
jest.mock('@/features/library/useCatalogStore', () => ({
  useCatalogStore: () => ({ songs: new Map(), songByNativeId: mockCatalogSongs }),
}));
jest.mock('@/features/offline/DownloadContext', () => ({
  useDownloadState: () => ({ isTrackDownloaded: () => false, downloadedTrackCount: 0 }),
}));
jest.mock('@/features/playback/PlayingContext', () => ({
  useBridgePlaybackControls: () => ({ canPrepare: mockCanPrepare }),
}));
jest.mock('@/features/external-streaming/useBridgeConnection', () => ({
  useBridgeConnection: () => ({ url: 'https://bridge.example' }),
}));

const serverId = 'server-a';
const session = () => {
  const redux = configureStore({ reducer: {
    listenbrainz, servers: () => ({ activeServerId: serverId }),
    stats: (state = { serverSongLastPlayedAt: {} as Record<string, number> }, action) =>
      action.type === 'test/update-history' ? { serverSongLastPlayedAt: action.payload } : state,
    listening: () => ({ totals: {} }),
    settingsSources: () => ({ uses: {} }),
  } });
  const store = { getState: () => redux.getState() as RootState, subscribe: redux.subscribe };
  const client = new QueryClient();
  const unsubscribe = watchCollaborativeAccount(store, client);
  const collect = jest.fn().mockResolvedValue({ entries: [], freshFor: 30_000 });
  return {
    client, collect, redux, dispatch: redux.dispatch,
    username: (value: string) => redux.dispatch(setUsername({ serverId, value })),
    grant: (value: boolean) => redux.dispatch(setCollaborativeEnabled({ serverId, value })),
    options: (name: string, online = true) => collaborativeQueryOptions(store, serverId, name, online, collect),
    dispose: () => { unsubscribe(); client.clear(); },
  };
};

it('blocks absent accounts, missing consent and offline even on an imperative fetch', async () => {
  const s = session();
  try {
    await s.client.fetchQuery(s.options(''));
    s.username('listener');
    await s.client.fetchQuery(s.options('listener'));
    s.grant(true);
    await s.client.fetchQuery(s.options('listener', false));
    expect(s.collect).not.toHaveBeenCalled();
  } finally { s.dispose(); }
});

it('holds the discovery seed across ordinary history updates until refresh', async () => {
  const s = session();
  const origin = serverProvenance(serverId);
  const track = (id: string) => ({
    nativeId: id, localId: makeLocalId('song', origin, id), provenance: origin, contentKind: 'song', externalIds: {},
    title: id, artist: { name: id }, album: { title: '' },
  } as Song);
  const first = track('first');
  const next = track('next');
  mockCatalogSongs = new Map([[first.nativeId, first], [next.nativeId, next]]);
  mockInformed = true;
  mockCollectForSeed.mockClear().mockResolvedValue([]);
  s.dispatch({ type: 'test/update-history', payload: { [`${serverId}:first`]: 1 } });
  const wrapper = ({ children }: PropsWithChildren) => (
    <Provider store={s.redux}><QueryClientProvider client={s.client}>{children}</QueryClientProvider></Provider>
  );
  try {
    const view = await renderHook(({ refresh }: { refresh: number }) => useDiscoveryRecommendations(refresh, 6, true), {
      wrapper, initialProps: { refresh: 0 },
    });
    await waitFor(() => expect(mockCollectForSeed).toHaveBeenCalledTimes(1));
    await act(async () => { s.dispatch({ type: 'test/update-history', payload: { [`${serverId}:next`]: 2 } }); });
    expect(mockCollectForSeed).toHaveBeenCalledTimes(1);
    await view.rerender({ refresh: 1 });
    await waitFor(() => expect(mockCollectForSeed).toHaveBeenCalledTimes(2));
    expect(mockCollectForSeed).toHaveBeenLastCalledWith(next, expect.anything(), false, next);
    view.unmount();
  } finally {
    mockCatalogSongs = new Map();
    mockInformed = false;
    mockCollectForSeed.mockReset();
    s.dispose();
  }
});

it('attributes personal CF with no informed model and retains owned CF when the output cannot prepare external audio', async () => {
  const s = session();
  s.username('listener');
  s.grant(true);
  const song = (title: string, provenance: Song['provenance']) => ({
    localId: makeLocalId('song', provenance, title), nativeId: title, provenance, title,
    artist: { name: title }, album: { title: '' }, contentKind: 'song', externalIds: { mbid: title },
  } as Song);
  const external = song('Outside', integrationProvenance('listenbrainz'));
  const owned = song('Owned', serverProvenance(serverId));
  const source = 'listenbrainz-collaborative';
  mockCollectCollaborative.mockResolvedValue({
    entries: [recommendationFromSong(external, source, 0), recommendationFromSong(owned, source, 1)],
    freshFor: 60_000,
  });
  const wrapper = ({ children }: PropsWithChildren) => (
    <Provider store={s.redux}><QueryClientProvider client={s.client}>{children}</QueryClientProvider></Provider>
  );
  try {
    const view = await renderHook(() => useDiscoveryRecommendations(0, 5, true), { wrapper });
    await waitFor(() => expect(view.result.current.songs).toEqual([external, owned]));
    expect(view.result.current.personalized).toBe(true);
    expect(view.result.current.sourcesBySong.get(owned.localId)?.has(source)).toBe(true);
    expect(mockCollectCollaborative).toHaveBeenCalledTimes(1);
    expect(mockCollectForSeed).not.toHaveBeenCalled();

    mockCanPrepare = false;
    await view.rerender(undefined);
    expect(view.result.current.songs).toEqual([owned]);
    expect(view.result.current.sourcesBySong.get(owned.localId)?.has(source)).toBe(true);
    view.unmount();
  } finally {
    mockCanPrepare = true;
    s.dispose();
  }
});

it('shares one concurrent request across two Home query observers and honors backoff', async () => {
  const s = session();
  let time = Date.now();
  const clock = jest.spyOn(Date, 'now').mockImplementation(() => time);
  s.username('listener');
  s.grant(true);
  let finish!: (data: { entries: []; freshFor: number }) => void;
  s.collect.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const options = s.options('listener');
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={s.client}>{children}</QueryClientProvider>;
  try {
    const both = await renderHook(() => [useQuery(options), useQuery(options)], { wrapper });
    expect(s.collect).toHaveBeenCalledTimes(1);
    finish({ entries: [], freshFor: 90_000 });
    await waitFor(() => expect(both.result.current.every(query => query.isSuccess)).toBe(true));
    await s.client.fetchQuery(options);
    expect(s.collect).toHaveBeenCalledTimes(1);
    time += 90_001;
    await s.client.fetchQuery(options);
    expect(s.collect).toHaveBeenCalledTimes(2);
    expect(holdsCollaborativeRecommendations(options.queryKey)).toBe(true);
    both.unmount();
  } finally { clock.mockRestore(); s.dispose(); }
});

it.each(['account change', 'revocation', 'disconnect'])('aborts and clears the private query on %s', async reason => {
  const s = session();
  s.username('first');
  s.grant(true);
  let signal: AbortSignal | undefined;
  s.collect.mockImplementationOnce((_, activeSignal) => {
    signal = activeSignal;
    return new Promise(() => {});
  });
  try {
    const options = s.options('first');
    const pending = s.client.fetchQuery(options).catch(() => undefined);
    if (reason === 'account change') s.username('second');
    else if (reason === 'revocation') s.grant(false);
    else s.dispatch(disconnect({ serverId }));
    await pending;
    expect(signal?.aborted).toBe(true);
    expect(s.client.getQueryState(options.queryKey)).toBeUndefined();
    await s.client.fetchQuery(options);
    await s.client.fetchQuery(s.options('second'));
    expect(s.collect).toHaveBeenCalledTimes(1);
    if (reason === 'account change') {
      s.grant(true);
      await s.client.fetchQuery(s.options('second'));
      expect(s.collect).toHaveBeenLastCalledWith('second', expect.anything());
    }
  } finally { s.dispose(); }
});
