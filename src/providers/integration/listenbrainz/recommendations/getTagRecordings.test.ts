import { requestTagDiscoveryResponse, TagDiscoveryCooldown } from '../client';
import { getTagRecordings } from './getTagRecordings';

jest.mock('../client', () => ({ ...jest.requireActual('../client'), requestTagDiscoveryResponse: jest.fn() }));
const request = jest.mocked(requestTagDiscoveryResponse);
const first = '401c1a5d-56e7-434d-b07e-a14d4e7eb83c';
const second = 'b688b5eb-cdcd-4ac8-82ab-65682427e7dc';
const query = { tags: ['ambient', 'minimalism'], operator: 'AND' as const, min: 5, max: 65 };

it.each(['AND', 'OR'] as const)('sends repeated public tag parameters and operator %s', async operator => {
  const signal = new AbortController().signal;
  request.mockResolvedValueOnce({ status: 200, json: async () => [
    { recording_mbid: first.toUpperCase(), tag_count: 7, percent: 45, source: 'recording' },
    { recording_mbid: first, tag_count: 1 },
    { recording_mbid: second, tag_count: 3 },
    { recording_mbid: 'not-an-identifier', tag_count: 99 },
  ] } as Response);
  const result = await getTagRecordings({ ...query, operator }, signal);
  const [path, options] = request.mock.calls.at(-1)!;
  expect(new URLSearchParams(path.split('?')[1]).getAll('tag')).toEqual(query.tags);
  expect(path).toContain(`operator=${operator}&pop_begin=5&pop_end=65`);
  expect(options?.headers).not.toHaveProperty('Authorization');
  expect(result.kind).toBe('ready');
  expect(result.rows.map(row => row.mbid)).toEqual([first, second]);
  expect(result.rows[0].contextEvidence).toMatchObject({ operator, votes: 7, popularity: 45, source: 'recording' });
});

it.each([[200, 'ready'], [400, 'invalid-tags'], [503, 'unavailable']])('reports HTTP %i with an empty payload', async (status, kind) => {
  request.mockResolvedValueOnce({ status, json: async () => [] } as Response);
  expect(await getTagRecordings(query, new AbortController().signal)).toMatchObject({ kind, rows: [] });
});

it('preserves rate-limit backoff and treats a timeout as a provider fault', async () => {
  const signal = new AbortController().signal;
  request.mockRejectedValueOnce(new TagDiscoveryCooldown(90_000)).mockRejectedValueOnce(new Error('timeout'));
  const blocked = await getTagRecordings(query, signal);
  expect(blocked.retryAt).toBeGreaterThan(Date.now() + 85_000);
  expect(await getTagRecordings(query, signal)).toMatchObject({ kind: 'unavailable', rows: [] });
});
