import { fetchWithTimeout } from '@/providers/http/fetchWithTimeout';
import { bridgeConnection, checkBridge, startBridgeTrack, waitForBridgeAudio } from './client';

jest.mock('@/providers/http/fetchWithTimeout', () => ({ fetchWithTimeout: jest.fn() }));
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
    .resolves.toBe('https://bridge.example:8447/v1/sessions/session-1/audio');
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
