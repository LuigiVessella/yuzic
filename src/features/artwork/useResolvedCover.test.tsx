import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { CoverSource, CoverSubject } from '@/domain/entities/Cover';
import { setCoverResolutionContext } from './coverResolution';
import { useResolvedCover } from './useResolvedCover';

type MockBackup = {
  source: string;
  handles: (subject: CoverSubject) => boolean;
  lookup: jest.Mock<Promise<CoverSource | null>, [CoverSubject]>;
};

/* eslint-disable no-var -- hoisted for the jest.mock factory below */
var mockBackups: Record<string, MockBackup> = {};
/* eslint-enable no-var */

jest.mock('@/providers/registry/coverBackups', () => ({
  coverBackupFor: (source: string) => mockBackups[source] ?? null,
}));

const artwork = (url: string): CoverSource => ({ kind: 'url', url });
const advance = async (ms: number) => {
  await act(async () => { jest.advanceTimersByTime(ms); });
};

function gap(id: string): CoverSource {
  return { kind: 'none', subject: { kind: 'recording', mbid: id, artistName: 'Artist', albumTitle: 'Album' } };
}

function backup(lookup: MockBackup['lookup']): MockBackup {
  return { source: 'coverartarchive', handles: () => true, lookup };
}

beforeEach(() => {
  mockBackups = {};
  setCoverResolutionContext({ artists: [], albums: [], backups: ['coverartarchive'], online: true });
});

afterEach(() => {
  setCoverResolutionContext({ backups: [] });
  jest.useRealTimers();
});

it('retries a transient lookup once after the backoff while the surface stays mounted', async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
  const lookup = jest.fn<Promise<CoverSource | null>, [CoverSubject]>()
    .mockRejectedValueOnce(new Error('temporary outage'))
    .mockResolvedValueOnce(artwork('recovered'));
  mockBackups.coverartarchive = backup(lookup);
  const subject = gap('mounted-retry');

  const { result, unmount } = await renderHook(() => useResolvedCover(subject));
  await waitFor(() => expect(lookup).toHaveBeenCalledTimes(1));
  expect(result.current.cover).toBe(subject);

  await advance(5 * 60 * 1000);
  await waitFor(() => expect(result.current.cover).toEqual(artwork('recovered')));
  expect(result.current.cover).toEqual(artwork('recovered'));
  expect(lookup).toHaveBeenCalledTimes(2);
  await act(async () => { unmount(); });
});

it('cancels the scheduled retry when the surface unmounts', async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
  const lookup = jest.fn<Promise<CoverSource | null>, [CoverSubject]>()
    .mockRejectedValue(new Error('temporary outage'));
  mockBackups.coverartarchive = backup(lookup);

  const unmountedSubject = gap('unmounted');
  const first = await renderHook(() => useResolvedCover(unmountedSubject));
  await waitFor(() => expect(lookup).toHaveBeenCalledTimes(1));
  await act(async () => { first.unmount(); });
  await advance(5 * 60 * 1000);
  expect(lookup).toHaveBeenCalledTimes(1);
});

it('cancels the scheduled retry when Artwork consent is revoked', async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
  const lookup = jest.fn<Promise<CoverSource | null>, [CoverSubject]>()
    .mockRejectedValue(new Error('temporary outage'));
  mockBackups.coverartarchive = backup(lookup);
  const revokedSubject = gap('revoked');
  const second = await renderHook(() => useResolvedCover(revokedSubject));
  await waitFor(() => expect(lookup).toHaveBeenCalledTimes(1));
  await act(async () => { setCoverResolutionContext({ backups: [] }); });
  await advance(5 * 60 * 1000);
  expect(lookup).toHaveBeenCalledTimes(1);
  await act(async () => { second.unmount(); });
});

it('does not retry a definitive no-art answer', async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
  const lookup = jest.fn<Promise<CoverSource | null>, [CoverSubject]>().mockResolvedValue(null);
  mockBackups.coverartarchive = backup(lookup);
  const subject = gap('definitive-miss');
  const { unmount } = await renderHook(() => useResolvedCover(subject));

  await waitFor(() => expect(lookup).toHaveBeenCalledTimes(1));
  await advance(15 * 60 * 1000);
  expect(lookup).toHaveBeenCalledTimes(1);
  await act(async () => { unmount(); });
});
