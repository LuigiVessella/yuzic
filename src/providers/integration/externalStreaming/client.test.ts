import { fetchWithTimeout } from '@/providers/http/fetchWithTimeout';
import { activateBridgeTrack, bridgeConnection, checkBridge, getBridgeLease, renewBridgeLease, reportBridgePlayback, startBridgeTrack, waitForBridgeAudio } from './client';

jest.mock('@/providers/http/fetchWithTimeout', () => ({ ...jest.requireActual('@/providers/http/fetchWithTimeout'), fetchWithTimeout: jest.fn() }));
const fetch = jest.mocked(fetchWithTimeout);
const connection = bridgeConnection('https://bridge.example:8447/', 'device-token');
const json = (value: unknown) => ({ ok: true, json: async () => value } as Response);

beforeEach(() => fetch.mockReset());

it.each(['bridge.example:8447', 'https://', 'https://bridge.example/v1/health', 'https://name@bridge.example'])(
  'rejects an invalid bridge origin %s before making a request', address => {
    expect(() => bridgeConnection(address, 'device-token')).toThrow('INVALID_URL');
    expect(fetch).not.toHaveBeenCalled();
  }
);

it('distinguishes a rejected device token from a bad health response', async () => {
  fetch.mockResolvedValueOnce({ ok: false, status: 401 } as Response);
  await expect(checkBridge(connection)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  fetch.mockResolvedValueOnce({ ok: true, json: async () => { throw new SyntaxError(); } } as unknown as Response);
  await expect(checkBridge(connection)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
});

it('authenticates health, session creation and audio preparation with headers', async () => {
  fetch
    .mockResolvedValueOnce(json({ status: 'ok' }))
    .mockResolvedValueOnce(json({ sessionId: 'session-1' }))
    .mockResolvedValueOnce(json({ status: 'ready', audioPath: '/v1/sessions/session-1/audio' }));
  const track = { title: 'Stronger', artist: 'Kanye West', durationMs: 312000 };
  await checkBridge(connection);
  const id = await startBridgeTrack(connection, track);
  await expect(waitForBridgeAudio(connection, id, new AbortController().signal, jest.fn()))
    .resolves.toEqual({ url: 'https://bridge.example:8447/v1/sessions/session-1/audio', active: false, selectedSource: null });
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'https://bridge.example:8447/v1/health',
    'https://bridge.example:8447/v1/sessions',
    'https://bridge.example:8447/v1/sessions/session-1',
  ]);
  expect(fetch.mock.calls[1][1]).toMatchObject({ method: 'POST', body: JSON.stringify(track) });
  for (const [, init] of fetch.mock.calls) {
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer device-token' });
  }
});

it('rejects an audio path outside the authenticated session', async () => {
  fetch.mockResolvedValueOnce(json({ status: 'ready', audioPath: '//other.example/audio' }));
  await expect(waitForBridgeAudio(connection, 'session-1', new AbortController().signal, jest.fn()))
    .rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
});

it('reports cumulative progress using the session path and the same Bearer header', async () => {
  const result = { listenedMs: 12000, historyRecorded: true, scrobbleEligible: false };
  fetch.mockResolvedValueOnce(json(result));
  await expect(reportBridgePlayback(connection, 'session-1', { listenedMs: 12000, durationMs: 312000 }))
    .resolves.toEqual(result);
  expect(fetch).toHaveBeenCalledWith('https://bridge.example:8447/v1/sessions/session-1/playback',
    expect.objectContaining({
      method: 'POST', body: '{"listenedMs":12000,"durationMs":312000}',
      headers: expect.objectContaining({ Authorization: 'Bearer device-token' }),
    }));
});

it('rejects a malformed playback acknowledgement', async () => {
  fetch.mockResolvedValueOnce(json({ listenedMs: 12000, historyRecorded: false }));
  await expect(reportBridgePlayback(connection, 'session-1', { listenedMs: 12000, durationMs: 312000 }))
    .rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
});

it('preserves the unavailable preview response without opening the audio path', async () => {
  fetch.mockResolvedValueOnce(json({ status: 'failed', errorCode: 'PREVIEW_UNAVAILABLE' }));
  await expect(waitForBridgeAudio(connection, 'session-1', new AbortController().signal, jest.fn()))
    .rejects.toMatchObject({ code: 'PREVIEW_UNAVAILABLE' });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('stops polling and reports preparation progress when a request is cancelled', async () => {
  fetch.mockResolvedValueOnce(json({ status: 'preparing', progress: 35 }));
  const controller = new AbortController();
  const onProgress = jest.fn(() => controller.abort());
  await expect(waitForBridgeAudio(connection, 'session-1', controller.signal, onProgress))
    .rejects.toMatchObject({ code: 'CANCELLED' });
  expect(onProgress).toHaveBeenCalledWith(35);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('retries creation with the same occurrence and rejects a conflicting body', async () => {
  const track = { title: 'Stronger', artist: 'Kanye West', occurrenceId: 'occurrence-1', activationMode: 'explicit' as const };
  fetch.mockRejectedValueOnce(new TypeError('network')).mockResolvedValueOnce(json({ sessionId: 'session-1' }));
  await expect(startBridgeTrack(connection, track)).resolves.toBe('session-1');
  expect(fetch.mock.calls[0][1]?.body).toEqual(fetch.mock.calls[1][1]?.body);
  fetch.mockResolvedValueOnce({ ...json({ error: 'OCCURRENCE_CONFLICT' }), ok: false, status: 409 } as Response);
  await expect(startBridgeTrack(connection, track)).rejects.toMatchObject({ code: 'OCCURRENCE_CONFLICT', status: 409 });
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('keeps the selected source separate from audio and uses the documented activate and lease routes', async () => {
  const selectedSource = { selectionId: 'selection-2', sourceType: 'unknown', displayTitle: 'Stronger',
    identityStatus: 'unverified', durationMs: 312000, sizeBytes: 9000,
    sourceArtist: 'Kanye West', sourceTitle: 'Stronger', sourceVersion: 'Live', metadataOrigin: 'filenameHeuristic' };
  const lease = { idleRemainingMs: 900000, preparationRemainingMs: null, audioInFlight: 1 };
  fetch.mockResolvedValueOnce(json({ sessionId: 'session-1', status: 'ready', active: false, retiring: true,
    audioPath: '/v1/sessions/session-1/audio', selectedSource }))
    .mockResolvedValueOnce(json(lease)).mockResolvedValueOnce(json({})).mockResolvedValueOnce(json({}));
  await expect(waitForBridgeAudio(connection, 'session-1', new AbortController().signal, jest.fn()))
    .resolves.toMatchObject({ active: false, retiring: true, selectedSource });
  await expect(getBridgeLease(connection, 'session-1')).resolves.toEqual(lease);
  await renewBridgeLease(connection, 'session-1');
  await activateBridgeTrack(connection, 'session-1', 'selection-2');
  expect(fetch.mock.calls.slice(1).map(([url, init]) => [new URL(url).pathname, init?.method ?? 'GET', init?.body]))
    .toEqual([
      ['/v1/sessions/session-1/lease', 'GET', undefined],
      ['/v1/sessions/session-1/lease', 'POST', undefined],
      ['/v1/sessions/session-1/activate', 'POST', '{"selectionId":"selection-2"}'],
    ]);
});

it('preserves descriptive source-result fields and filters unknown field provenance', async () => {
  fetch.mockResolvedValueOnce(json({ status: 'ready', audioPath: '/v1/sessions/session-1/audio', selectedSource: {
    selectionId: 'selection-2', sourceType: 'youtube', displayTitle: 'Song', sourceTitle: 'Song',
    sourceArtist: 'Uploader', sourceVersion: null, durationMs: 211_000, sizeBytes: null,
    metadataOrigin: 'sourceResult', identityStatus: 'unverified',
    fieldProvenance: { title: 'videoTitle', artist: 'channel', version: 'unknown', unexpected: 'untrusted' },
  } }));
  const { selectedSource } = await waitForBridgeAudio(connection, 'session-1', new AbortController().signal, jest.fn());
  expect(selectedSource).toMatchObject({ sourceTitle: 'Song', sourceArtist: 'Uploader',
    metadataOrigin: 'sourceResult', identityStatus: 'unverified' });
  expect(selectedSource?.fieldProvenance).toEqual({ title: 'videoTitle', artist: 'channel', version: undefined });
  expect(selectedSource?.sourceVersion).toBeUndefined();
});
