import { fetchWithTimeout } from '@/providers/http/fetchWithTimeout';
import { getArtistRadio } from './getArtistRadio';

jest.mock('@/providers/http/fetchWithTimeout', () => ({ fetchWithTimeout: jest.fn() }));
const fetch = jest.mocked(fetchWithTimeout);
const seed = 'ca78eafa-3f76-45ea-a807-7309e576c1cd';
const related = '0bbf0b32-ccec-40a6-81ee-089c1e687958';
const recording = 'ddc55b01-e043-4cda-bc03-ba0d2cc60d70';
const interview = 'ddc55b01-e043-4cda-bc03-ba0d2cc60d71';
const live = 'ddc55b01-e043-4cda-bc03-ba0d2cc60d72';
const differentArtist = 'ddc55b01-e043-4cda-bc03-ba0d2cc60d73';
const releaseId = '76df3287-6cda-33eb-8e9a-044b5e15ffdd';
const caaReleaseId = 'af96633c-6aa2-3e87-bca6-080f48ca03bb';
const releaseGroupId = '48140466-cff6-3222-bd55-63c27e43190d';
const response = (value: unknown) => ({ ok: true, json: async () => value }) as Response;
const suggestion = (id: string) => ({ recording_mbid: id, similar_artist_mbid: related });
const metadata = (title: string, artistId = related) => ({
  recording: { name: title, length: 200_000 }, artist: { artists: [{ artist_mbid: artistId, name: 'Related artist' }] },
  release: { name: 'Album', mbid: releaseId, caa_release_mbid: caaReleaseId, caa_id: 829521842,
    release_group_mbid: releaseGroupId },
});

beforeEach(() => fetch.mockReset());

it('gets compatible full recordings even when the seed has no recording MBID', async () => {
  fetch.mockResolvedValueOnce(response({ related: [interview, live, differentArtist, recording].map(suggestion) }))
    .mockResolvedValueOnce(response({
      [interview]: metadata('Dialogue (Interview)'), [live]: metadata('A song (Live)'),
      [differentArtist]: metadata('Wrong credit', seed), [recording]: metadata('A song'),
    }));
  const signal = new AbortController().signal;
  await expect(getArtistRadio({ id: seed, title: 'Esibizionista' }, signal)).resolves.toEqual([{
    recordingIds: { mbid: recording }, title: 'A song', artist: 'Related artist', artistMbids: [related],
    durationSeconds: 200, album: 'Album', provider: 'listenbrainz', rank: 0,
    releaseIdentity: { mbid: releaseId, mbidType: 'release' },
    artworkRelease: { mbid: caaReleaseId, mbidType: 'release', archiveFront: true },
  }]);
  expect(fetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
    `/1/lb-radio/artist/${seed}`, '/1/metadata/recording/',
  ]);
  expect(new URL(fetch.mock.calls[1][0]).searchParams.get('recording_mbids')).toBe([interview, live, differentArtist, recording].join(','));
  expect(fetch.mock.calls[1][1]?.headers).not.toHaveProperty('Authorization');
});

it('keeps radio order and only asks for distinct recordings returned by radio', async () => {
  fetch.mockResolvedValueOnce(response({ related: [recording, live, recording].map(suggestion) }))
    .mockResolvedValueOnce(response({ [live]: metadata('Second song'), [recording]: metadata('First song') }));
  const result = await getArtistRadio({ id: seed, title: 'Esibizionista' }, new AbortController().signal);
  expect(result.map(candidate => [candidate.title, candidate.rank])).toEqual([['First song', 0], ['Second song', 1]]);
  expect(new URL(fetch.mock.calls[1][0]).searchParams.get('recording_mbids')).toBe(`${recording},${live}`);
});

it('reports a metadata HTTP rejection as a provider failure', async () => {
  fetch.mockResolvedValueOnce(response({ related: [suggestion(recording)] }))
    .mockResolvedValueOnce({ ok: false, status: 401 } as Response);
  await expect(getArtistRadio({ id: seed, title: 'Esibizionista' }, new AbortController().signal))
    .rejects.toThrow('ListenBrainz HTTP 401');
});
