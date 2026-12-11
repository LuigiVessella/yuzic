import reducer, { addWant, type Want } from './wantsSlice';
import { clearWantGet, migrateWants, recordWantGet, resolveWantGet, type WantAcquisition } from './wantsGet';
import type { LocalId } from '@/domain/identity/LocalId';
import type { AcquisitionRequest } from '@/providers/integration/externalStreaming/acquisitions';

const SERVER = 's1';

/** The domain brands a want's id so one cannot be passed as another's. */
const W1 = 'w1' as LocalId;
const NOPE = 'nope' as LocalId;

const request = (trackId: string, clientRequestId = `krn-${trackId}`): AcquisitionRequest => ({
  clientRequestId,
  serverId: 'arrsuite-hub',
  provider: 'deezer',
  trackId,
  title: 'Idioteque',
  artists: ['Radiohead'],
});

const submitted = (trackId: string, overrides: Partial<WantAcquisition> = {}): WantAcquisition => ({
  request: request(trackId),
  state: 'submitting',
  updatedAt: 1_000,
  ...overrides,
});

const wanted = (localId: string, overrides: Partial<Omit<Want, 'createdAt' | 'updatedAt'>> = {}) =>
  addWant({
    serverId: SERVER,
    want: {
      localId: localId as LocalId,
      unit: 'track' as const,
      title: 'Idioteque',
      artist: 'Radiohead',
      origin: 'search' as const,
      ...overrides,
    },
  });

const getOf = (state: ReturnType<typeof reducer>, localId = 'w1') =>
  state.byServer[SERVER].find(want => want.localId === localId)?.get;

describe('recordWantGet', () => {
  it('attaches the whole payload of a confirmed Get to the want', () => {
    let state = reducer(undefined, wanted('w1'));
    state = reducer(state, recordWantGet({
      serverId: SERVER, localId: W1, startedAt: 500, acquisitions: [submitted('t1')],
    }));

    expect(getOf(state)).toEqual({
      startedAt: 500,
      acquisitions: [expect.objectContaining({ state: 'submitting', request: request('t1') })],
    });
  });

  it('keeps the batch timestamp of the first record and grows the list', () => {
    let state = reducer(undefined, wanted('w1'));
    state = reducer(state, recordWantGet({
      serverId: SERVER, localId: W1, startedAt: 500, acquisitions: [submitted('t1')],
    }));
    state = reducer(state, recordWantGet({
      serverId: SERVER, localId: W1, startedAt: 900, acquisitions: [submitted('t2')],
    }));

    const record = getOf(state);
    expect(record?.startedAt).toBe(500);
    expect(record?.acquisitions.map(acquisition => acquisition.request.trackId)).toEqual(['t1', 't2']);
  });

  it('replaces a track rather than leaving two lifecycles for it', () => {
    // After `failed` the listener asks again under a new key; the old record has
    // nothing left to report and showing both would leave the row no way to pick.
    let state = reducer(undefined, wanted('w1'));
    state = reducer(state, recordWantGet({
      serverId: SERVER, localId: W1, startedAt: 1, acquisitions: [submitted('t1', { state: 'failed' })],
    }));
    state = reducer(state, recordWantGet({
      serverId: SERVER, localId: W1, startedAt: 1,
      acquisitions: [{ request: request('t1', 'krn-fresh'), state: 'submitting', updatedAt: 2 }],
    }));

    const acquisitions = getOf(state)?.acquisitions;
    expect(acquisitions).toHaveLength(1);
    expect(acquisitions?.[0]).toMatchObject({ state: 'submitting', request: request('t1', 'krn-fresh') });
  });

  it('does nothing for a want that is not there', () => {
    const state = reducer(undefined, wanted('w1'));
    const next = reducer(state, recordWantGet({
      serverId: SERVER, localId: NOPE, startedAt: 1, acquisitions: [submitted('t1')],
    }));

    expect(next).toBe(state);
  });

  it('keeps one server\'s Get out of another\'s copy of the same want', () => {
    let state = reducer(undefined, wanted('w1'));
    state = reducer(state, addWant({
      serverId: 's2',
      want: {
        localId: W1 as LocalId, unit: 'track', title: 'Idioteque', artist: 'Radiohead', origin: 'search',
      },
    }));
    state = reducer(state, recordWantGet({
      serverId: SERVER, localId: W1, startedAt: 1, acquisitions: [submitted('t1')],
    }));

    expect(getOf(state, 'w1')?.acquisitions).toHaveLength(1);
    expect(state.byServer.s2[0].get).toBeUndefined();
  });
});

describe('resolveWantGet', () => {
  const recorded = () => {
    const state = reducer(undefined, wanted('w1'));
    return reducer(state, recordWantGet({
      serverId: SERVER, localId: W1, startedAt: 1,
      acquisitions: [submitted('t1'), submitted('t2')],
    }));
  };

  it('merges one track\'s observation without dropping the others', () => {
    const state = reducer(recorded(), resolveWantGet({
      serverId: SERVER, localId: W1,
      acquisitions: [{ request: request('t2'), acquisitionId: 'acq_2', state: 'downloading', progress: 40, updatedAt: 9 }],
    }));

    const acquisitions = getOf(state)?.acquisitions;
    expect(acquisitions?.[0]).toMatchObject({ state: 'submitting' });
    expect(acquisitions?.[1]).toMatchObject({ state: 'downloading', progress: 40, acquisitionId: 'acq_2' });
  });

  it('never lets a response rewrite what this device asked for', () => {
    // The payload is the half that makes the key meaningful; a hub that renames
    // the track it holds must not change the record of the Get that was sent.
    const state = reducer(recorded(), resolveWantGet({
      serverId: SERVER, localId: W1,
      acquisitions: [{
        request: { ...request('t1'), title: 'Something Else', trackId: 'hijacked' },
        state: 'available', updatedAt: 9,
      }],
    }));

    expect(getOf(state)?.acquisitions[0].request).toEqual(request('t1'));
  });

  it('ignores an observation for a track this want never asked for', () => {
    const before = recorded();
    const state = reducer(before, resolveWantGet({
      serverId: SERVER, localId: W1,
      acquisitions: [{ request: request('other'), state: 'available', updatedAt: 9 }],
    }));

    expect(state).toBe(before);
  });

  it('matches by key when the hub reports no track id', () => {
    const state = reducer(recorded(), resolveWantGet({
      serverId: SERVER, localId: W1,
      acquisitions: [{
        request: { ...request('t2', 'krn-t2'), trackId: '' },
        state: 'scanning', updatedAt: 9,
      }],
    }));

    expect(getOf(state)?.acquisitions[1]).toMatchObject({ state: 'scanning' });
  });
});

describe('clearWantGet', () => {
  it('forgets the Get and keeps the want', () => {
    let state = reducer(undefined, wanted('w1'));
    state = reducer(state, recordWantGet({
      serverId: SERVER, localId: W1, startedAt: 1, acquisitions: [submitted('t1')],
    }));
    state = reducer(state, clearWantGet({ serverId: SERVER, localId: W1 }));

    const want = state.byServer[SERVER].find(entry => entry.localId === 'w1');
    expect(want?.get).toBeUndefined();
    expect(want?.title).toBe('Idioteque');
  });
});

describe('migrateWants', () => {
  const stored = (want: Record<string, unknown>) => ({ byServer: { [SERVER]: [want] } });

  it('moves an album want saved from the album screen off the artist origin', () => {
    // The artist screen only ever saved `artist` units, so this pair identifies
    // the album-page wants that were recorded as artist-page.
    const migrated = migrateWants(stored({
      localId: W1, unit: 'album', origin: 'artist-page', createdAt: 0, updatedAt: 0,
    })) as { byServer: Record<string, Want[]> };

    expect(migrated.byServer[SERVER][0].origin).toBe('album-page');
  });

  it('leaves an artist want and a track alone', () => {
    const migrated = migrateWants({
      byServer: { [SERVER]: [
        { localId: 'a1', unit: 'artist', origin: 'artist-page', createdAt: 0, updatedAt: 0 },
        { localId: 't1', unit: 'track', origin: 'artist-page', createdAt: 0, updatedAt: 0 },
      ] },
    }) as { byServer: Record<string, Want[]> };

    expect(migrated.byServer[SERVER][0].origin).toBe('artist-page');
    expect(migrated.byServer[SERVER][1].origin).toBe('artist-page');
  });

  it('drops a Get it cannot act on and keeps the want beside it', () => {
    const migrated = migrateWants(stored({
      localId: W1, unit: 'track', origin: 'search', createdAt: 0, updatedAt: 0,
      get: { startedAt: 1, acquisitions: [{ state: 'queued', updatedAt: 2 }] },
    })) as { byServer: Record<string, Want[]> };

    expect(migrated.byServer[SERVER][0].get).toBeUndefined();
    expect(migrated.byServer[SERVER][0].localId).toBe('w1');
  });

  it('keeps the readable records and the batch timestamp', () => {
    const migrated = migrateWants(stored({
      localId: W1, unit: 'track', origin: 'search', createdAt: 0, updatedAt: 0,
      get: { startedAt: 7, acquisitions: [{ request: request('t1'), state: 'downloading', progress: 30, updatedAt: 8 }] },
    })) as { byServer: Record<string, Want[]> };

    expect(migrated.byServer[SERVER][0].get).toEqual({
      startedAt: 7,
      acquisitions: [{ request: request('t1'), state: 'downloading', progress: 30, updatedAt: 8 }],
    });
  });

  it('passes anything that is not the shape it knows straight through', () => {
    expect(migrateWants(undefined)).toBeUndefined();
    expect(migrateWants({})).toEqual({});
    expect(migrateWants({ byServer: 'garbage' })).toEqual({ byServer: 'garbage' });
  });

  it('leaves a non-array server list untouched rather than emptying it', () => {
    const migrated = migrateWants({ byServer: { [SERVER]: 'junk', s2: [{ localId: 'x' }] } }) as {
      byServer: Record<string, unknown>;
    };

    expect(migrated.byServer[SERVER]).toBeUndefined();
    expect(migrated.byServer.s2).toHaveLength(1);
  });
});
