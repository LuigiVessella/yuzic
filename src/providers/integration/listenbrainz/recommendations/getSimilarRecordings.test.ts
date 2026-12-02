import { createSimilarRecordingsClient } from './getSimilarRecordings';

const seed = '8a49dba0-253a-4535-b87f-78bb035336ce';
const track = {
  recording_mbid: 'f3bba4cd-8018-468b-902e-bc8f029593e5',
  recording_name: 'Teardrop',
  artist_credit_name: 'Massive Attack',
  artist_credit_mbids: null,
  release_name: 'Mezzanine',
  score: 350,
  reference_mbid: seed,
};

function response(data: unknown, status = 200, reset: string | null = null) {
  return {
    ok: status === 200, status, headers: { get: () => reset }, json: async () => data,
  } as unknown as Response;
}

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
  jest.useRealTimers();
});

it('maps the Labs response in order, filters the seed and duplicates, and reuses the cached metadata', async () => {
  global.fetch = jest.fn().mockResolvedValue(response([track, track, { ...track, recording_mbid: seed }]));
  const get = createSimilarRecordingsClient();
  const first = await get(seed);
  expect(first).toEqual([expect.objectContaining({
    recordingIds: { mbid: track.recording_mbid }, title: 'Teardrop', artist: 'Massive Attack',
    album: 'Mezzanine', score: 350, rank: 0,
  })]);
  expect(await get(seed.toUpperCase())).toBe(first);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

it.each([
  [response({ data: [track] }), 'invalid-response'],
  [response([{ id: track.recording_mbid }]), 'invalid-response'],
  [response({}, 503), 'http'],
])('classifies an unsupported response or HTTP error', async (res, code) => {
  global.fetch = jest.fn().mockResolvedValue(res);
  await expect(createSimilarRecordingsClient()(seed)).rejects.toMatchObject({ code });
});

it('honors the rate limit and retries only on a new call after the backoff', async () => {
  jest.useFakeTimers();
  global.fetch = jest.fn().mockResolvedValueOnce(response({}, 429, '10'))
    .mockResolvedValueOnce(response([]));
  const get = createSimilarRecordingsClient();
  await expect(get(seed)).rejects.toMatchObject({ code: 'rate-limit', status: 429 });
  await expect(get(seed)).rejects.toMatchObject({ code: 'rate-limit' });
  expect(global.fetch).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(10_000);
  await expect(get(seed)).resolves.toEqual([]);
  expect(global.fetch).toHaveBeenCalledTimes(2);
});

it('aborts a queued request and distinguishes a network timeout', async () => {
  jest.useFakeTimers();
  global.fetch = jest.fn().mockImplementation((_url, { signal }: RequestInit) =>
    new Promise((_resolve, reject) => signal!.addEventListener('abort', () => reject(new Error('aborted')))));
  const get = createSimilarRecordingsClient();
  const first = expect(get(seed)).rejects.toMatchObject({ code: 'timeout' });
  const controller = new AbortController();
  const second = expect(get(track.recording_mbid, controller.signal)).rejects.toMatchObject({ code: 'cancelled' });
  controller.abort();
  await jest.advanceTimersByTimeAsync(8_000);
  await Promise.all([first, second]);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});
