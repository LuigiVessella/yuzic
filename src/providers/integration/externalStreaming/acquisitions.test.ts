import { fetchWithTimeout } from '@/providers/http/fetchWithTimeout';
import { BridgeError, bridgeConnection } from './client';
import {
  acquisitionPollIntervalMs,
  cancelAcquisition,
  findByClientRequestId,
  getAcquisition,
  isDefinitiveAcquisitionError,
  isTerminalAcquisitionState,
  parseAcquisition,
  requestAcquisition,
  UNIFIED_HUB_SERVER_ID,
  type AcquisitionRequest,
} from './acquisitions';

jest.mock('@/providers/http/fetchWithTimeout', () => ({
  ...jest.requireActual('@/providers/http/fetchWithTimeout'),
  fetchWithTimeout: jest.fn(),
}));

const fetch = jest.mocked(fetchWithTimeout);
const connection = bridgeConnection('https://bridge.example:8447/', 'device-token');

const response = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
} as Response);

/** The body the hub answers a create with, in its own shape. */
const record = (over: Record<string, unknown> = {}) => ({
  acquisitionId: 'acq_1',
  clientRequestId: 'krn-1',
  provider: 'deezer',
  trackId: '12345',
  title: 'Wind of Change',
  artists: ['Scorpions'],
  state: 'accepted',
  ...over,
});

const request: AcquisitionRequest = {
  clientRequestId: 'krn-1',
  serverId: UNIFIED_HUB_SERVER_ID,
  provider: 'deezer',
  trackId: '12345',
  title: 'Wind of Change',
  artists: ['Scorpions'],
};

beforeEach(() => fetch.mockReset());

describe('requestAcquisition', () => {
  it('sends the §3 payload to the acquisitions route with the device token', async () => {
    fetch.mockResolvedValueOnce(response(202, record()));
    await expect(requestAcquisition(connection, request)).resolves.toMatchObject({
      kind: 'accepted', acquisition: { acquisitionId: 'acq_1', state: 'accepted' },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://bridge.example:8447/v1/acquisitions');
    expect(init).toMatchObject({
      method: 'POST',
      body: JSON.stringify(request),
      headers: { Authorization: 'Bearer device-token' },
    });
  });

  it('reads a 200 that created nothing as a duplicate rather than a new Get', async () => {
    fetch.mockResolvedValueOnce(response(200, record({ state: 'searching' })));
    await expect(requestAcquisition(connection, request)).resolves.toMatchObject({
      kind: 'duplicate', acquisition: { state: 'searching' },
    });
  });

  it('never re-sends a write that failed on transport', async () => {
    fetch.mockRejectedValueOnce(new Error('socket hang up'));
    await expect(requestAcquisition(connection, request)).rejects.toBeInstanceOf(BridgeError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('answers ALREADY_REQUESTED with a read and reports the record it finds', async () => {
    fetch
      .mockResolvedValueOnce(response(409, { errorCode: 'ALREADY_REQUESTED' }))
      .mockResolvedValueOnce(response(200, { acquisitions: [record({ state: 'downloading', progress: 40 })] }));
    await expect(requestAcquisition(connection, request)).resolves.toMatchObject({
      kind: 'duplicate', acquisition: { acquisitionId: 'acq_1', state: 'downloading', progress: 40 },
    });
    expect(fetch.mock.calls[1][0]).toBe('https://bridge.example:8447/v1/acquisitions?clientRequestId=krn-1');
  });

  it('reports an ALREADY_REQUESTED it cannot read back as the uncertainty it is', async () => {
    fetch
      .mockResolvedValueOnce(response(409, { errorCode: 'ALREADY_REQUESTED' }))
      .mockResolvedValueOnce(response(200, []));
    await expect(requestAcquisition(connection, request)).rejects.toMatchObject({ code: 'ALREADY_REQUESTED' });
  });

  it.each([
    ['IDEMPOTENCY_CONFLICT', 409],
    ['SOURCE_NOT_FOUND', 422],
    ['LIBRARY_UNAVAILABLE', 503],
  ])('keeps the closed code %s on the error instead of collapsing it', async (code, status) => {
    fetch.mockResolvedValueOnce(response(status, { errorCode: code }));
    await expect(requestAcquisition(connection, request)).rejects.toMatchObject({ code });
  });

  it('does not let an unrecognised server string through as a code', async () => {
    fetch.mockResolvedValueOnce(response(409, { errorCode: 'SOMETHING_NEW' }));
    await expect(requestAcquisition(connection, request)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('rejects a create whose body names no acquisition', async () => {
    fetch.mockResolvedValueOnce(response(202, { state: 'accepted' }));
    await expect(requestAcquisition(connection, request)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });
});

describe('parseAcquisition', () => {
  it.each(['accepted', 'searching', 'adding', 'starting', 'queued', 'downloading', 'importing',
    'scanning', 'needs_reconciliation', 'failed', 'cancelled'])('keeps the state %s', state => {
    expect(parseAcquisition(record({ state }))?.state).toBe(state);
  });

  it('accepts available only with the evidence the hub certifies it with', () => {
    expect(parseAcquisition(record({ state: 'available' }))?.state).toBe('needs_reconciliation');
    expect(parseAcquisition(record({ state: 'available', availabilityEvidence: 'providerId' }))?.state)
      .toBe('available');
    expect(parseAcquisition(record({ state: 'available', availabilityEvidence: 'importPath' }))?.state)
      .toBe('available');
    // A future schema's evidence kind is not this client's licence to claim a file.
    expect(parseAcquisition(record({ state: 'available', availabilityEvidence: 'vibes' }))?.state)
      .toBe('needs_reconciliation');
  });

  it('drops a record it cannot address later', () => {
    expect(parseAcquisition(null)).toBeNull();
    expect(parseAcquisition([])).toBeNull();
    expect(parseAcquisition({ state: 'queued' })).toBeNull();
    expect(parseAcquisition({ acquisitionId: 'a/b/c', state: 'queued' })).toBeNull();
    expect(parseAcquisition('nope')).toBeNull();
  });

  it('falls back to `id` when the hub names the field that way', () => {
    expect(parseAcquisition({ id: 'acq_9', state: 'queued' })?.acquisitionId).toBe('acq_9');
  });

  it('reads a state it has never seen as unknown rather than guessing one', () => {
    expect(parseAcquisition(record({ state: 'teleporting' }))?.state).toBe('unknown');
    expect(parseAcquisition(record({ provider: 'tidal' }))?.provider).toBe('unknown');
    expect(parseAcquisition(record({ errorCode: 'NOT_A_CODE' }))?.errorCode).toBeUndefined();
  });

  it('keeps progress absent rather than inventing zero, and clamps what arrives', () => {
    expect(parseAcquisition(record())?.progress).toBeUndefined();
    expect(parseAcquisition(record({ progress: 240 }))?.progress).toBe(100);
    expect(parseAcquisition(record({ percentComplete: -8 }))?.progress).toBe(0);
  });
});

describe('state policy', () => {
  it('stops polling the states the hub will not leave', () => {
    for (const state of ['available', 'failed', 'cancelled'] as const) {
      expect(isTerminalAcquisitionState(state)).toBe(true);
      expect(acquisitionPollIntervalMs(state)).toBe(0);
    }
    expect(isTerminalAcquisitionState('downloading')).toBe(false);
  });

  it('waits longer on the states that are waiting on a scan', () => {
    expect(acquisitionPollIntervalMs('downloading')).toBe(5_000);
    expect(acquisitionPollIntervalMs('searching')).toBe(5_000);
    expect(acquisitionPollIntervalMs('scanning')).toBe(20_000);
    expect(acquisitionPollIntervalMs('needs_reconciliation')).toBe(20_000);
  });

  it('separates a verdict from an unanswered question', () => {
    expect(isDefinitiveAcquisitionError('SOURCE_NOT_FOUND')).toBe(true);
    expect(isDefinitiveAcquisitionError('DOWNLOAD_FAILED')).toBe(true);
    expect(isDefinitiveAcquisitionError('ALREADY_OWNED_UNVERIFIED')).toBe(false);
    expect(isDefinitiveAcquisitionError('UPSTREAM_OUTCOME_UNKNOWN')).toBe(false);
    expect(isDefinitiveAcquisitionError(undefined)).toBe(false);
  });
});

describe('reads', () => {
  it('getAcquisition addresses the id in the path and accepts either shape of list body', async () => {
    fetch.mockResolvedValueOnce(response(200, record({ state: 'downloading' })));
    await expect(getAcquisition(connection, 'acq 1')).resolves.toMatchObject({ state: 'downloading' });
    expect(fetch.mock.calls[0][0]).toBe('https://bridge.example:8447/v1/acquisitions/acq%201');
  });

  it('findByClientRequestId returns nothing rather than guessing at an empty key', async () => {
    await expect(findByClientRequestId(connection, '')).resolves.toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('findByClientRequestId unwraps a list body and skips unusable records', async () => {
    fetch.mockResolvedValueOnce(response(200, { acquisitions: [record(), { state: 'queued' }, 'junk'] }));
    const found = await findByClientRequestId(connection, 'krn-1');
    expect(found).toHaveLength(1);
    fetch.mockResolvedValueOnce(response(200, [record({ acquisitionId: 'acq_2' })]));
    await expect(findByClientRequestId(connection, 'krn-1')).resolves.toMatchObject([{ acquisitionId: 'acq_2' }]);
  });

  it('reads again once when the hub is briefly unreachable', async () => {
    fetch
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce(response(200, record()));
    await expect(getAcquisition(connection, 'acq_1')).resolves.toMatchObject({ acquisitionId: 'acq_1' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe('cancelAcquisition', () => {
  it('posts to the cancel route and reports the record as the hub left it', async () => {
    fetch.mockResolvedValueOnce(response(200, record({ state: 'cancelled' })));
    await expect(cancelAcquisition(connection, 'acq_1')).resolves.toMatchObject({ state: 'cancelled' });
    expect(fetch.mock.calls[0]).toEqual([
      'https://bridge.example:8447/v1/acquisitions/acq_1/cancel',
      expect.objectContaining({ method: 'POST' }),
    ]);
  });

  it('treats a hub that has nothing to stop as an answer, not a failure', async () => {
    fetch.mockResolvedValueOnce({ ok: false, status: 404 } as Response);
    await expect(cancelAcquisition(connection, 'acq_1')).resolves.toBeNull();
  });

  it('passes a transport failure up, because unreachable is not cancelled', async () => {
    fetch.mockRejectedValueOnce(new Error('ECONNRESET'));
    await expect(cancelAcquisition(connection, 'acq_1')).rejects.toBeInstanceOf(BridgeError);
  });
});
