import { fetchWithTimeout } from '@/providers/http/fetchWithTimeout';
import {
  lookupRecordingArtwork, recordingReleaseArtwork, recordingReleaseIdentity,
} from './recordingArtwork';

jest.mock('@/providers/http/fetchWithTimeout', () => ({ fetchWithTimeout: jest.fn() }));
const fetch = jest.mocked(fetchWithTimeout);
const recording = 'ddc55b01-e043-4cda-bc03-ba0d2cc60d70';
const otherRecording = 'ddc55b01-e043-4cda-bc03-ba0d2cc60d71';
const mbid = '76df3287-6cda-33eb-8e9a-044b5e15ffdd';
const caaMbid = 'af96633c-6aa2-3e87-bca6-080f48ca03bb';
const group = '48140466-cff6-3222-bd55-63c27e43190d';
const release = { mbid, caa_release_mbid: caaMbid, caa_id: 829521842, release_group_mbid: group, name: 'Album' };
const cover = { kind: 'coverartarchive', mbid: caaMbid, mbidType: 'release' };

it('preserves release and release-group types and uses caa_release_mbid for confirmed artwork', () => {
  expect(recordingReleaseIdentity(release)).toEqual({ mbid, mbidType: 'release' });
  expect(recordingReleaseArtwork(release)).toEqual({ mbid: caaMbid, mbidType: 'release', archiveFront: true });
  expect(recordingReleaseIdentity({ release_group_mbid: group })).toEqual({ mbid: group, mbidType: 'release-group' });
  expect(recordingReleaseArtwork({ mbid, release_group_mbid: group }))
    .toEqual({ mbid, mbidType: 'release' });
  expect(recordingReleaseArtwork({ release_group_mbid: group })).toEqual({ mbid: group, mbidType: 'release-group' });
  expect(recordingReleaseArtwork({ mbid: 'bad' })).toBeUndefined();
});

it('batches recording-only requests and refuses artwork for a conflicting album title', async () => {
  jest.useFakeTimers();
  try {
    fetch.mockResolvedValueOnce({
      ok: true, json: async () => ({ [recording]: { release }, [otherRecording]: { release } }),
    } as Response);
    const results = Promise.all([
      lookupRecordingArtwork(recording), lookupRecordingArtwork(recording, 'Wrong album'),
      lookupRecordingArtwork(otherRecording, 'Album'), lookupRecordingArtwork('invalid'),
    ]);
    await jest.advanceTimersByTimeAsync(150);
    await expect(results).resolves.toEqual([cover, null, cover, null]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get('recording_mbids')).toBe(`${recording},${otherRecording}`);

    fetch.mockResolvedValueOnce({ ok: false, status: 503 } as Response);
    const rejected = expect(lookupRecordingArtwork(recording)).rejects.toThrow('503');
    await jest.advanceTimersByTimeAsync(1_100);
    await rejected;
  } finally { jest.useRealTimers(); }
});
