/**
 * The watcher that reads the hub's answers back.
 *
 * What is checked here is the *scheduling*, because that is the hook's whole job:
 * which records get read, how often, and what the phone refuses to do when the
 * answer is merely missing. The wire format belongs to `acquisitions.test.ts` and
 * the record's meaning to `hubGet.test.ts`; the row's reading of it to
 * `jobStatus.test.ts`.
 */
import { act, renderHook } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';

import wantsReducer, { addWant } from '@/state/redux/slices/wantsSlice';
import { recordWantGet } from '@/state/redux/slices/wantsGet';
import serversReducer, { addServer, setActiveServer } from '@/state/redux/slices/serversSlice';
import {
  findByClientRequestId,
  getAcquisition,
  requestAcquisition,
} from '@/providers/integration/externalStreaming/acquisitions';
import { planHubGet, RESUBMIT_AFTER_MS, type HubGetItem } from '../hubGet';
import { useHubWants } from '../useHubWants';
import { makeLocalId } from '@/domain/identity/LocalId';
import { integrationProvenance } from '@/domain/identity/Provenance';
import type { Acquisition } from '@/providers/integration/externalStreaming/acquisitions';

jest.mock('@/providers/integration/externalStreaming/acquisitions', () => ({
  ...jest.requireActual('@/providers/integration/externalStreaming/acquisitions'),
  findByClientRequestId: jest.fn(),
  getAcquisition: jest.fn(),
  requestAcquisition: jest.fn(),
}));

jest.mock('@/features/diagnostics/log', () => ({
  log: { integration: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } },
}));

let mockConnection: { url: string; token: string } | null =
  { url: 'https://bridge.example:8447', token: 't' };
jest.mock('@/features/external-streaming/useBridgeConnection', () => ({
  useBridgeConnection: () => mockConnection,
}));

let mockAccess = 'enabled';
jest.mock('@/features/external-streaming/useHubStatus', () => ({
  useHubStatus: () => ({ status: { access: mockAccess, serverId: 'arrsuite-hub' } }),
}));

let mockAppActive = true;
let mockOffline = false;
jest.mock('@/features/connectivity/useAppActive', () => ({
  useAppActive: () => mockAppActive,
}));
jest.mock('@/features/connectivity/useIsOffline', () => ({
  useIsOffline: () => mockOffline,
}));

// The real poller is driven by AppState and NetInfo; what this hook cares about is
// that a tick arrives on the interval while it is running, so the interval alone is
// reproduced here.
jest.mock('@/state/query/usePollWhile', () => {
  const { useEffect, useState } = require('react');
  return {
    usePollWhile: (active: boolean, ms: number) => {
      const [tick, setTick] = useState(0);
      useEffect(() => {
        if (!active) return;
        const id = setInterval(() => setTick((t: number) => t + 1), ms);
        return () => clearInterval(id);
      }, [active, ms]);
      return tick;
    },
  };
});

const SERVER_ID = 'server-1';
const BASE = 1_700_000_000_000;
const localId = makeLocalId('album', integrationProvenance('deezer'), 'w-1');

const item = (over: Partial<HubGetItem> = {}): HubGetItem => ({
  title: 'Idioteque', artist: 'Radiohead', externalIds: { deezerId: '12345' }, ...over,
});

/** A batch as written at `at`, each track still waiting for its hub id. */
const recorded = (at: number, over: Partial<HubGetItem> = {}) =>
  planHubGet([item(over)], 'arrsuite-hub', at).acquisitions;

/** A batch the hub has answered for, so the watcher has an id to read by. */
const answered = (at: number, count = 1, state: 'downloading' | 'scanning' = 'downloading') =>
  Array.from({ length: count }, (_, index) =>
    recorded(at, { externalIds: { deezerId: `${index}` } })[0])
    .map((entry, index) => ({ ...entry, acquisitionId: `acq_${index}`, state }));

function makeStore() {
  const store = configureStore({
    reducer: { wants: wantsReducer, servers: serversReducer },
    middleware: getDefault => getDefault({ serializableCheck: false }),
  });
  store.dispatch(addServer({
    id: SERVER_ID, type: 'jellyfin', serverUrl: 'https://example.com', username: 'u', isAuthenticated: true,
  } as never));
  store.dispatch(setActiveServer(SERVER_ID));
  store.dispatch(addWant({
    serverId: SERVER_ID,
    want: { localId, unit: 'album', title: 'Kid A', artist: 'Radiohead', origin: 'album-page' },
  }));
  return store;
}

type View = Awaited<ReturnType<typeof renderHook>>;

async function mount(store: ReturnType<typeof makeStore>): Promise<View> {
  const wrapper = ({ children }: { children: React.ReactNode }) => <Provider store={store}>{children}</Provider>;
  return await renderHook(() => useHubWants(), { wrapper });
}

/** Lets the interval ticks and the awaited reads settle inside the fake clock. */
async function settle(view: View, ms = 0) {
  await act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  await view.rerender({});
}

const hubSays = (clientRequestId: string, over: Partial<Acquisition> = {}): Acquisition => ({
  acquisitionId: 'acq_0', clientRequestId, provider: 'deezer', trackId: '12345',
  title: 'Idioteque', artists: ['Radiohead'], state: 'downloading', progress: 40, ...over,
});

/**
 * A want whose only Get record was written at `at`, in the store but not yet
 * mounted: every test arms its own answers first, because the watcher reads the
 * moment it mounts and a mock installed afterwards would describe a pass that
 * already happened.
 */
function prepared(at: number, count = 1, state: 'downloading' | 'scanning' = 'downloading') {
  const store = makeStore();
  const acquisitions = answered(at, count, state);
  store.dispatch(recordWantGet({ serverId: SERVER_ID, localId, startedAt: at, acquisitions }));
  return { store, acquisitions };
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(BASE);
  mockConnection = { url: 'https://bridge.example:8447', token: 't' };
  mockAccess = 'enabled';
  mockAppActive = true;
  mockOffline = false;
  jest.mocked(findByClientRequestId).mockReset();
  jest.mocked(getAcquisition).mockReset();
  jest.mocked(requestAcquisition).mockReset();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useHubWants', () => {
  it('reads a record that is already overdue the moment the app opens', async () => {
    // Recovery is not a timer that survived the night: a record touched an hour
    // ago is due the first time the phone is awake again.
    const { store, acquisitions } = prepared(BASE - 3_600_000);
    jest.mocked(getAcquisition).mockResolvedValue(hubSays(acquisitions[0].request.clientRequestId));
    const view = await mount(store);

    await settle(view);

    expect(getAcquisition).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://bridge.example:8447' }), 'acq_0');
  });

  it('writes back what the hub said, against this want', async () => {
    const { store, acquisitions } = prepared(BASE - 60_000);
    jest.mocked(getAcquisition).mockResolvedValue(hubSays(acquisitions[0].request.clientRequestId, {
      state: 'importing', progress: undefined,
    }));
    const view = await mount(store);

    await settle(view);

    expect(store.getState().wants.byServer[SERVER_ID][0].get?.acquisitions[0]).toMatchObject({
      state: 'importing', acquisitionId: 'acq_0',
    });
  });

  it('asks the key before resending, and only once the record has aged out', async () => {
    const store = makeStore();
    const acquisitions = recorded(BASE - RESUBMIT_AFTER_MS - 1);
    store.dispatch(recordWantGet({ serverId: SERVER_ID, localId, startedAt: BASE - RESUBMIT_AFTER_MS - 1, acquisitions }));
    jest.mocked(findByClientRequestId).mockResolvedValue([]);
    jest.mocked(requestAcquisition).mockResolvedValue({
      kind: 'accepted', acquisition: hubSays(acquisitions[0].request.clientRequestId, { state: 'accepted', progress: undefined }),
    });
    const view = await mount(store);

    await settle(view);
    await settle(view, 5_000);

    // One resend, not one per tick: the next pass finds the record scheduled
    // forward, which is what keeps a down hub from being hammered every five seconds.
    expect(findByClientRequestId).toHaveBeenCalledTimes(1);
    expect(requestAcquisition).toHaveBeenCalledTimes(1);
    expect(requestAcquisition).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://bridge.example:8447' }), acquisitions[0].request);
  });

  it('resends nothing when the lookup turns up the record', async () => {
    // The Get landed after all. Sending it again is how one confirmation becomes
    // two files, and the lookup is the only evidence worth acting on.
    const store = makeStore();
    const acquisitions = recorded(BASE - RESUBMIT_AFTER_MS - 1);
    store.dispatch(recordWantGet({ serverId: SERVER_ID, localId, startedAt: BASE - RESUBMIT_AFTER_MS - 1, acquisitions }));
    jest.mocked(findByClientRequestId).mockResolvedValue([hubSays(acquisitions[0].request.clientRequestId, {
      state: 'queued', acquisitionId: 'acq_9', progress: undefined,
    })]);
    const view = await mount(store);

    await settle(view);

    expect(requestAcquisition).not.toHaveBeenCalled();
    expect(findByClientRequestId).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://bridge.example:8447' }), acquisitions[0].request.clientRequestId);
    // What the lookup found is what the row now says, id included.
    expect(store.getState().wants.byServer[SERVER_ID][0].get?.acquisitions[0]).toMatchObject({
      state: 'queued', acquisitionId: 'acq_9',
    });
  });

  it('reads six records per pass, not a dozen', async () => {
    // An album is a dozen tracks and the connection may be a hotspot. The cap is
    // per pass, though, not per record: nothing starves, the reads just spread.
    const { store } = prepared(BASE - 1, 9);
    // An answer about something else entirely, so the reads cannot change the
    // store and a second pass would be the timer's doing rather than this mock's.
    jest.mocked(getAcquisition).mockResolvedValue(hubSays('a-key-nobody-asked-for', { acquisitionId: 'other' }));
    const view = await mount(store);
    await settle(view);

    expect(getAcquisition).toHaveBeenCalledTimes(6);

    await settle(view, 5_000);
    const ids = new Set(jest.mocked(getAcquisition).mock.calls.map(([, id]) => id));
    expect(ids.size).toBe(9);
  });

  it('waits out a scan on the hub\'s cadence rather than its own', async () => {
    const { store, acquisitions } = prepared(BASE - 1, 1, 'scanning');
    jest.mocked(getAcquisition).mockResolvedValue(hubSays(acquisitions[0].request.clientRequestId, {
      state: 'scanning', progress: undefined,
    }));
    const view = await mount(store);

    await settle(view);
    expect(getAcquisition).toHaveBeenCalledTimes(1);

    await settle(view, 5_000);
    expect(getAcquisition).toHaveBeenCalledTimes(1);

    await settle(view, 15_000);
    expect(getAcquisition).toHaveBeenCalledTimes(2);
  });

  it('reads nothing while the bridge is not the hub', async () => {
    const { store } = prepared(BASE - 60_000);
    mockAccess = 'readOnly';
    const view = await mount(store);

    await settle(view, 30_000);

    expect(getAcquisition).not.toHaveBeenCalled();
    expect(findByClientRequestId).not.toHaveBeenCalled();
  });

  it('reads nothing while the phone is offline or backgrounded', async () => {
    const { store, acquisitions } = prepared(BASE - 60_000);
    jest.mocked(getAcquisition).mockResolvedValue(hubSays(acquisitions[0].request.clientRequestId));
    mockOffline = true;
    const view = await mount(store);

    await settle(view, 10_000);
    expect(getAcquisition).not.toHaveBeenCalled();

    mockOffline = false;
    mockAppActive = false;
    await settle(view, 10_000);
    expect(getAcquisition).not.toHaveBeenCalled();

    mockAppActive = true;
    await settle(view, 10_000);
    expect(getAcquisition).toHaveBeenCalledTimes(1);
  });

  it('stops reading a batch that can only sit where it is', async () => {
    const store = makeStore();
    const acquisitions = recorded(BASE - 60_000).map(entry => ({ ...entry, state: 'available' as const }));
    store.dispatch(recordWantGet({ serverId: SERVER_ID, localId, startedAt: BASE - 60_000, acquisitions }));
    const view = await mount(store);

    await settle(view, 60_000);

    expect(getAcquisition).not.toHaveBeenCalled();
    expect(findByClientRequestId).not.toHaveBeenCalled();
  });

  it('backs off a hub that refuses the read instead of retrying every tick', async () => {
    const { store } = prepared(BASE - 60_000);
    jest.mocked(getAcquisition).mockRejectedValue(Object.assign(new Error('nope'), { code: 'TEMPORARY' }));
    const view = await mount(store);

    await settle(view);
    expect(getAcquisition).toHaveBeenCalledTimes(1);

    await settle(view, 5_000);
    expect(getAcquisition).toHaveBeenCalledTimes(1);

    await settle(view, 30_000);
    expect(getAcquisition).toHaveBeenCalledTimes(2);
  });
});
