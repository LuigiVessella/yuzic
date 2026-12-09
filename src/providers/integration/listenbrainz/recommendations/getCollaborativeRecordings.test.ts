import { getCollaborativeRecordingMetadata, getCollaborativeRecordings } from './getCollaborativeRecordings';

const originalFetch = global.fetch;
afterEach(() => { global.fetch = originalFetch; });
const first = 'a1111111-1111-1111-1111-111111111111';
const second = 'b2222222-2222-2222-2222-222222222222';
const read = () => getCollaborativeRecordings('private listener', new AbortController().signal);

it('requests the public first page and normalizes score, rank and recording identity', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    status: 200, json: async () => ({ payload: { entity: 'recording', mbids: [
      { recording_mbid: first.toUpperCase(), score: 2 },
      { recording_mbid: second, score: 4 },
      { recording_mbid: first, score: 9 },
      { recording_mbid: 'wrong', score: 500 },
      { recording_mbid: second, score: Infinity },
      { release_mbid: second, score: 500 },
    ] } }),
  });
  const result = await read();
  expect(result).toEqual({ freshFor: 21_600_000, rows: [
    { mbid: first, score: 9, rank: 0 },
    { mbid: second, score: 4, rank: 1 },
  ] });
  const [url, options] = jest.mocked(global.fetch).mock.calls[0];
  expect(url).toBe('https://api.listenbrainz.org/1/cf/recommendation/user/private%20listener/recording?count=25&offset=0');
  expect(options?.headers).not.toHaveProperty('Authorization');
});

it.each([204, 404, 400])('keeps Home usable after status %i without reading a body', async status => {
  const json = jest.fn();
  global.fetch = jest.fn().mockResolvedValue({ status, json });
  await expect(read()).resolves.toEqual({ rows: [], freshFor: 300_000 });
  expect(json).not.toHaveBeenCalled();
});

it('applies Retry-After, then recovers on a subsequent request', async () => {
  global.fetch = jest.fn().mockResolvedValueOnce({ status: 429, headers: new Headers({ 'Retry-After': '90' }) })
    .mockResolvedValueOnce({ status: 200, json: async () => ({ payload: { mbids: [{ recording_mbid: first, score: 2 }] } }) });
  await expect(read()).resolves.toEqual({ rows: [], freshFor: 90_000 });
  await expect(read()).resolves.toMatchObject({ rows: [{ mbid: first, score: 2 }] });
});

it('backs off after timeouts, 5xx and malformed payloads', async () => {
  global.fetch = jest.fn().mockRejectedValueOnce(new Error('timeout'))
    .mockResolvedValueOnce({ status: 503 })
    .mockResolvedValueOnce({ status: 200, json: async () => ({ payload: { entity: 'release' } }) });
  for (let attempt = 0; attempt < 3; attempt++) {
    await expect(read()).resolves.toEqual({ rows: [], freshFor: 30_000 });
  }
});

it('hydrates only requested recording IDs with enough credit and keeps release identity separate', async () => {
  const release = 'c3333333-3333-3333-3333-333333333333';
  global.fetch = jest.fn().mockResolvedValue({
    status: 200, json: async () => ({
      [first]: { recording: { name: 'Blackout', length: 190_000 }, artist: { artists: [{ name: 'The Kolors' }] },
        release: { name: 'Album', release_group_mbid: release } },
      [second]: { recording: { name: 'Unknown credit' } },
    }),
  });
  const result = await getCollaborativeRecordingMetadata([
    { mbid: first, score: 9, rank: 0 }, { mbid: second, score: 4, rank: 1 },
  ], new AbortController().signal);
  expect(result.candidates).toHaveLength(1);
  expect(result.candidates[0]).toMatchObject({
    title: 'Blackout', recordingIds: { mbid: first }, releaseIdentity: { mbid: release, mbidType: 'release-group' },
    artist: 'The Kolors', score: 9, provider: 'listenbrainz-collaborative',
  });
  expect(jest.mocked(global.fetch).mock.calls[0][0]).toContain('/metadata/recording/?recording_mbids=');
});

it('preserves public metadata tag scope and the formatted artist credit for a context batch', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    status: 200, json: async () => ({
      [first]: { recording: { name: 'Instant Crush' }, artist: {
        name: 'Daft Punk feat. Julian Casablancas', artists: [{ name: 'Daft Punk' }, { name: 'Julian Casablancas' }],
      }, tag: {
        recording: [{ tag: 'dance', count: 2 }, { tag: 'pop', count: 0 }],
        release_group: [{ tag: 'electronic', count: 4 }],
        artist: [{ tag: 'house', count: 15 }],
      } },
    }),
  });
  const result = await getCollaborativeRecordingMetadata([{ mbid: first, score: 2, rank: 0 }],
    new AbortController().signal, 'listenbrainz-tags', true);
  expect(result.candidates[0]).toMatchObject({
    artist: 'Daft Punk feat. Julian Casablancas', metadataTags: [
      { name: 'dance', count: 2, scope: 'recording' },
      { name: 'electronic', count: 4, scope: 'release_group' },
      { name: 'house', count: 15, scope: 'artist' },
    ],
  });
  const [url, options] = jest.mocked(global.fetch).mock.calls[0];
  expect(url).toBe(`https://api.listenbrainz.org/1/metadata/recording/?recording_mbids=${first}&inc=artist%20tag%20release`);
  expect(options?.headers).not.toHaveProperty('Authorization');
});
