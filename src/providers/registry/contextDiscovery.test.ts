import { getTagRecordings } from '@/providers/integration/listenbrainz/recommendations/getTagRecordings';
import { getCollaborativeRecordingMetadata } from '@/providers/integration/listenbrainz/recommendations/getCollaborativeRecordings';
import { readContextDiscovery } from './contextDiscovery';

const mockIndex = jest.fn();
jest.mock('./musicbrainz', () => ({ currentMusicbrainzClient: () => ({ searchRecordingsByTags: mockIndex }) }));
jest.mock('./homeDiscovery', () => ({ CATALOGUE_HOME_USE: 'deezer.homeShelves', LISTENERS_HOME_USE: 'listenbrainz.homeShelves' }));
jest.mock('@/providers/integration/listenbrainz/recommendations/getTagRecordings');
jest.mock('@/providers/integration/listenbrainz/recommendations/getCollaborativeRecordings');
const tagged = jest.mocked(getTagRecordings);
const metadata = jest.mocked(getCollaborativeRecordingMetadata);
const first = '401c1a5d-56e7-434d-b07e-a14d4e7eb83c';
const second = 'b688b5eb-cdcd-4ac8-82ab-65682427e7dc';
const signal = new AbortController().signal;

beforeEach(() => {
  jest.resetAllMocks();
  tagged.mockImplementation(async query => ({
    kind: 'ready',
    rows: [{ mbid: query.tags.includes('dance') ? first : second,
      contextEvidence: { operator: query.operator, tags: query.tags, votes: 4 } }],
  }));
  metadata.mockImplementation(async (rows, _, provider) => ({
    freshFor: 21_600_000,
    candidates: rows.map(({ mbid, rank }) => ({
      recordingIds: { mbid }, provider: provider!, rank, title: mbid === first ? 'Dance recording' : 'Ambient recording', artist: 'Artist',
      metadataTags: [{ name: mbid === first ? 'dance' : 'chillout', count: 4, scope: 'recording' }],
    })),
  }));
});

it('changes the actual candidate pool across intents and batches MusicBrainz hydration', async () => {
  const energy = await readContextDiscovery('energy', { tags: true, index: false }, signal);
  const relax = await readContextDiscovery('relax', { tags: true, index: false }, signal);
  expect(energy.candidates.map(song => song.recordingIds.mbid)).toEqual([first]);
  expect(relax.candidates.map(song => song.recordingIds.mbid)).toEqual([second]);
  expect(tagged.mock.calls.map(([query]) => query.tags)).toEqual([
    ['energetic', 'dance'], ['dance'], ['relaxing', 'chillout'], ['chillout'],
  ]);
  expect(metadata).toHaveBeenCalledTimes(2);
  expect(mockIndex).not.toHaveBeenCalled();
});

it('keeps Focus strict for artwork releases and artist tags and uses a coherent alternate', async () => {
  tagged.mockResolvedValueOnce({ kind: 'invalid-tags', rows: [] });
  metadata.mockResolvedValueOnce({ freshFor: 21_600_000, candidates: [
    { recordingIds: { mbid: second }, provider: 'tag-fixture', rank: 0, title: 'Focus recording', artist: 'Artist',
      metadataTags: [{ name: 'ambient', count: 4, scope: 'recording' }] },
    { recordingIds: { mbid: first }, provider: 'tag-fixture', rank: 1, title: 'Artist only', artist: 'Artist',
      metadataTags: [{ name: 'ambient', count: 40, scope: 'artist' }] },
  ] });
  const result = await readContextDiscovery('focus', { tags: true, index: false }, signal);
  expect(tagged.mock.calls.map(([query]) => [query.operator, ...query.tags])).toEqual([
    ['AND', 'ambient', 'instrumental'], ['OR', 'ambient'],
  ]);
  expect(result.candidates).toHaveLength(1);
  expect(result.candidates[0].title).toBe('Focus recording');
});

it('keeps verified index results when the tag provider fails and drops metadata without a confirmed tag or credit', async () => {
  const retryAt = Date.now() + 120_000;
  tagged.mockResolvedValueOnce({ kind: 'unavailable', retryAt, rows: [] });
  mockIndex.mockResolvedValue([
    { id: first, title: 'No artist', tags: [{ name: 'dance', count: 10 }] },
    { id: first, title: 'Off context', 'artist-credit': [{ artist: { name: 'Artist' } }], tags: [{ name: 'pop', count: 10 }] },
    { id: second, title: 'In context', 'artist-credit': [{ artist: { name: 'Artist' } }], tags: [{ name: 'dance', count: 10 }] },
  ]);
  const result = await readContextDiscovery('energy', { tags: true, index: true }, signal);
  expect(result.candidates.map(item => item.title)).toEqual(['In context']);
  expect(result).toMatchObject({ incomplete: true, retryAt });
  expect(tagged).toHaveBeenCalledTimes(1);
  expect(metadata).not.toHaveBeenCalled();
  expect(mockIndex).toHaveBeenCalledTimes(1);
});

it('uses the Discovery popularity range and drops spoken-word Focus even in the recording index', async () => {
  tagged.mockResolvedValue({ kind: 'ready', rows: [] });
  await readContextDiscovery('discovery', { tags: true, index: false }, signal);
  expect(tagged.mock.calls[0][0]).toEqual({ tags: ['experimental', 'indie'], operator: 'OR', min: 0, max: 40 });
  mockIndex.mockResolvedValue([
    { id: first, title: 'Spoken recording', 'artist-credit': [{ artist: { name: 'Artist' } }],
      tags: [{ name: 'ambient', count: 10 }, { name: 'spoken word', count: 2 }] },
    { id: second, title: 'Ambient recording', 'artist-credit': [{ artist: { name: 'Artist' } }],
      tags: [{ name: 'ambient', count: 2 }] },
  ]);
  const result = await readContextDiscovery('focus', { tags: false, index: true }, signal);
  expect(result.candidates.map(item => item.title)).toEqual(['Ambient recording']);
});
