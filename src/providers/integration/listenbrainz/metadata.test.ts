import { lookupListenBrainzMetadata } from './metadata';

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
});

it('uses the existing ListenBrainz token for authenticated metadata lookup', async () => {
  const fetchMock = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      recording_mbid: '11111111-1111-4111-8111-111111111111',
      artist_mbids: ['860b2707-6153-4e3a-aa57-74d2b42c55b5'],
      artist_credit_name: 'Annalisa',
      recording_name: 'Esibizionista',
    }),
  });
  global.fetch = fetchMock as typeof fetch;

  await expect(lookupListenBrainzMetadata(
    { username: 'listener', token: 'secret-token' },
    { title: 'Esibizionista', artist: 'Annalisa' },
  )).resolves.toMatchObject({
    recordingMbid: '11111111-1111-4111-8111-111111111111',
    artistMbids: ['860b2707-6153-4e3a-aa57-74d2b42c55b5'],
  });
  const [url, init] = fetchMock.mock.calls[0];
  expect(String(url)).toContain('/metadata/lookup/');
  expect(String(url)).toContain('artist_name=Annalisa');
  expect(String(url)).toContain('recording_name=Esibizionista');
  expect(init?.headers).toMatchObject({ Authorization: 'Token secret-token' });
});
