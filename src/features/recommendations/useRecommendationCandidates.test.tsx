import { act, renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import type { Song } from '@/domain/entities/Song';
import { integrationProvenance, serverProvenance } from '@/domain/identity/Provenance';
import { normalizeName } from '@/domain/identity/matching';
import { log } from '@/features/diagnostics/log';
import { createBridgePlaybackReporter } from '@/features/external-streaming/bridgePlaybackReporter';
import { useBridgePlayback } from '@/features/external-streaming/useBridgePlayback';
import { buildLibraryIndex } from '@/features/library/localFirst';
import { useCatalogStore } from '@/features/library/useCatalogStore';
import { createPlaybackSession } from '@/features/playback/playbackSession';
import { recordingReference } from '@/features/playback/recordingReference';
import { cancelBridgeTrack, startBridgeTrack, waitForBridgeAudio } from '@/providers/integration/externalStreaming/client';
import { mapRecording } from '@/providers/integration/musicbrainz/mapRecording';
import { readArtistAffinity, readRecordingAffinity, resolveRecordingAffinitySeed } from '@/providers/registry/recommendationSources';
import { useApi } from '@/providers/registry/useApi';
import { useRecommendationCandidates } from './useRecommendationCandidates';
import { getCollaborativeRecordingMetadata, getCollaborativeRecordings } from '@/providers/integration/listenbrainz/recommendations/getCollaborativeRecordings';

const mockBridgeConnection = { url: 'https://bridge.example', token: 'fixture' };
jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('@/features/connectivity/useServerReachable', () => ({ useServerReachable: () => true }));
jest.mock('@/features/connectivity/useIsOffline', () => ({ useIsOffline: () => false }));
jest.mock('@/features/library/useCatalogStore', () => ({ useCatalogStore: jest.fn() }));
jest.mock('@/features/player/PlaybackSinkContext', () => ({ usePlaybackSink: () => ({ sink: { kind: 'local' } }) }));
jest.mock('@/features/external-streaming/useBridgeConnection', () => ({
  useBridgeConnection: () => mockBridgeConnection,
}));
jest.mock('@/components/toast', () => ({ notify: { error: jest.fn() } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/providers/integration/externalStreaming/client', () => ({
  ...jest.requireActual('@/providers/integration/externalStreaming/client'),
  startBridgeTrack: jest.fn(), waitForBridgeAudio: jest.fn(), cancelBridgeTrack: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/providers/registry/useApi', () => ({ useApi: jest.fn() }));
jest.mock('@/providers/registry/similarityService', () => ({ useSimilarityService: () => null }));
jest.mock('@/providers/integration/listenbrainz/recommendations/getCollaborativeRecordings', () => ({
  COLLABORATIVE_SOURCE: 'listenbrainz-collaborative',
  getCollaborativeRecordings: jest.fn(), getCollaborativeRecordingMetadata: jest.fn(),
}));
jest.mock('@/providers/registry/recommendationSources', () => ({
  ACOUSTIC_AFFINITY_SOURCE: 'audiomuse', ARTIST_AFFINITY_SOURCE: 'listenbrainz-artist-radio', RECORDING_AFFINITY_SOURCE: 'listenbrainz',
  RECORDING_AFFINITY_USE: 'listenbrainz.songRadio',
  readArtistAffinity: jest.fn(), readRecordingAffinity: jest.fn(), resolveRecordingAffinitySeed: jest.fn(),
}));

const seed = {
  title: 'Esibizionista', provenance: integrationProvenance('deezer'), externalIds: {},
  artist: { name: 'Annalisa', externalIds: { mbid: 'artist-id' } }, album: { title: 'Album' },
  durationSeconds: 200, contentKind: 'preview',
} as Song;
const related = {
  title: 'Related recording', artist: 'Related artist', durationSeconds: 190,
  recordingIds: { mbid: 'recording-id' }, provider: 'listenbrainz' as const, rank: 0,
};
const trace = jest.fn();
const getSimilarSongs = jest.fn();

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(cancelBridgeTrack).mockResolvedValue(undefined);
  jest.mocked(useApi).mockReturnValue({ similar: { getSimilarSongs } } as unknown as ReturnType<typeof useApi>);
  const match = buildLibraryIndex({ songs: [], artists: [], albums: [] });
  jest.mocked(useCatalogStore).mockReturnValue({ match } as ReturnType<typeof useCatalogStore>);
  jest.mocked(readArtistAffinity).mockResolvedValue([related]);
});

async function collect(song: Song, labs: boolean, owned: Song | null = null, external = true) {
  jest.mocked(useSelector).mockReturnValueOnce('library').mockReturnValueOnce(labs);
  const { result } = await renderHook(useRecommendationCandidates);
  return result.current.collectForSeed(song, new AbortController().signal, true, owned, true, external, trace);
}

it.each([false, true])('resolves a library seed without a recording MBID only in the opted-in external path (%s)', async external => {
  const owned = { ...seed, nativeId: 'owned', provenance: serverProvenance('library'), contentKind: 'song' } as Song;
  getSimilarSongs.mockResolvedValue([]);
  jest.mocked(resolveRecordingAffinitySeed).mockResolvedValue('identified');
  jest.mocked(readRecordingAffinity).mockResolvedValue([related]);
  await collect(owned, true, owned, external);
  if (external) {
    expect(resolveRecordingAffinitySeed).toHaveBeenCalledWith(owned, expect.anything(), trace);
    expect(readRecordingAffinity).toHaveBeenCalledWith('identified', expect.anything());
  } else {
    expect(resolveRecordingAffinitySeed).not.toHaveBeenCalled();
    expect(readRecordingAffinity).not.toHaveBeenCalled();
    expect(readArtistAffinity).not.toHaveBeenCalled();
  }
});

it('does not send an unowned seed for identification with the Labs use alone', async () => {
  await collect(seed, true, null, false);
  expect(resolveRecordingAffinitySeed).not.toHaveBeenCalled();
  expect(readRecordingAffinity).not.toHaveBeenCalled();
});

it('resolves CF recordings against the library first and leaves unmatched audio unresolved', async () => {
  const owned = { ...seed, localId: 'owned', nativeId: 'owned', externalIds: { mbid: 'owned-mbid' },
    provenance: serverProvenance('library'), contentKind: 'song' } as Song;
  const match = buildLibraryIndex({ songs: [owned], artists: [], albums: [] });
  jest.mocked(useCatalogStore).mockReturnValue({ match } as ReturnType<typeof useCatalogStore>);
  const unmatched = { mbid: 'recording-id', score: 2, rank: 1 };
  jest.mocked(getCollaborativeRecordings).mockResolvedValue({
    rows: [{ mbid: 'owned-mbid', score: 3, rank: 0 }, unmatched], freshFor: 21_600_000,
  });
  jest.mocked(getCollaborativeRecordingMetadata).mockResolvedValue({
    candidates: [{ ...related, provider: 'listenbrainz-collaborative', rank: 1, score: 2 }], freshFor: 21_600_000,
  });
  const { result } = await renderHook(useRecommendationCandidates);
  const signal = new AbortController().signal;
  const { entries } = await result.current.collectCollaborative('listener', signal);
  expect(getCollaborativeRecordingMetadata).toHaveBeenCalledWith([unmatched], signal);
  expect(entries[0]).toMatchObject({ song: owned, candidate: { provider: 'listenbrainz-collaborative', score: 3 } });
  expect(entries[1].song.provenance).toEqual(integrationProvenance('listenbrainz'));
  expect(entries[1].song.streamId).toBeUndefined();
  expect(startBridgeTrack).not.toHaveBeenCalled();

  jest.mocked(startBridgeTrack).mockResolvedValueOnce('cf-fixture');
  jest.mocked(waitForBridgeAudio).mockResolvedValueOnce({
    url: 'https://bridge.example/audio', active: false,
    selectedSource: {
      selectionId: 'selection', sourceType: 'unknown', sourceTitle: 'Incompatible recording',
      sourceArtist: 'Different artist', durationMs: 120_000, identityStatus: 'unverified',
      fieldProvenance: { title: 'musicCatalog', artist: 'musicCatalog' },
    },
  });
  const playExternalResource = jest.fn();
  const playback = await renderHook(() => useBridgePlayback(
    'library', createPlaybackSession(), { playSong: jest.fn(), playExternalResource },
    createBridgePlaybackReporter(), () => null,
  ));
  await act(async () => { await playback.result.current.playRecording(entries[1].song, 'discovery'); });
  expect(playExternalResource).not.toHaveBeenCalled();
  expect(cancelBridgeTrack).toHaveBeenCalledWith(mockBridgeConnection, 'cf-fixture');
});

it('uses Artist Radio with Labs off, with an artist MBID and no library copy', async () => {
  const results = await collect(seed, false);
  expect(resolveRecordingAffinitySeed).not.toHaveBeenCalled();
  expect(readRecordingAffinity).not.toHaveBeenCalled();
  expect(readArtistAffinity).toHaveBeenCalledWith(seed, expect.anything(), expect.any(Function));
  expect(results.map(({ song }) => song.externalIds.mbid)).toEqual(['recording-id']);
  expect(results[0].song.cover).toEqual({ kind: 'none', subject: {
    kind: 'recording', mbid: 'recording-id', artistName: 'Related artist', albumTitle: undefined,
  } });
});

it('keeps the offered picture and the exact release on the catalogue song', async () => {
  const releaseIdentity = { mbid: 'musicbrainz-release-id', mbidType: 'release' } as const;
  const artworkRelease = { mbid: 'caa-release-id', mbidType: 'release', archiveFront: true } as const;
  jest.mocked(readArtistAffinity).mockResolvedValueOnce([{ ...related, releaseIdentity, artworkRelease, album: 'Album' }]);
  const [{ song }] = await collect(seed, false);
  expect(song.cover).toEqual({ kind: 'none', subject: {
    kind: 'album', title: 'Album', artistName: 'Related artist', exact: true,
    mbid: 'caa-release-id', mbidType: 'release', archiveFront: true,
  } });
  expect(song.album.cover).toBe(song.cover);
  expect(song.nativeId).toBe(related.recordingIds.mbid);
  expect(song.album.nativeId).toBe('musicbrainz-release-id');
  expect(song.album.externalIds).toEqual(releaseIdentity);
  expect(song.externalIds).toEqual(related.recordingIds);
});

it('isolates a 503 resolving recording identity and still returns Artist Radio candidates', async () => {
  const untagged = { ...seed, artist: { ...seed.artist, externalIds: {} } };
  jest.mocked(resolveRecordingAffinitySeed).mockRejectedValueOnce(new Error('MusicBrainz 503: private-data'));
  const results = await collect(untagged, true);
  expect(readArtistAffinity).toHaveBeenCalledWith(untagged, expect.anything(), expect.any(Function));
  expect(results).toHaveLength(1);
  expect(trace).toHaveBeenCalledWith('provider-result', expect.objectContaining({ outcome: 'http-error', status: 503 }));
  expect(JSON.stringify(trace.mock.calls)).not.toContain('private-data');
});

it('keeps an independently returned Jellyfin recommendation when Similar Recordings fails', async () => {
  const owned: Song = { ...seed, nativeId: 'server-seed', provenance: serverProvenance('library'),
    contentKind: 'song', externalIds: { mbid: 'seed-recording-id' } };
  const neighbour = { ...owned, title: 'Library suggestion', externalIds: { mbid: 'library-recording-id' } };
  getSimilarSongs.mockResolvedValue([neighbour]);
  jest.mocked(readRecordingAffinity).mockRejectedValueOnce(new Error('ListenBrainz HTTP 503'));
  const results = await collect(owned, true, owned);
  expect(getSimilarSongs).toHaveBeenCalledWith('server-seed');
  expect(results.map(({ song }) => song.title)).toEqual(['Library suggestion', 'Related recording']);
});

it('allows opted-in Artist Radio to contribute even when the library already supplies four tracks', async () => {
  const owned: Song = { ...seed, nativeId: 'server-seed', provenance: serverProvenance('library'), contentKind: 'song' };
  getSimilarSongs.mockResolvedValue(Array.from({ length: 4 }, (_, index) => ({
    ...owned, localId: `local-${index}`, title: `Library suggestion ${index}`, artist: { name: `Artist ${index}` },
  })));
  const results = await collect(owned, false, owned);
  expect(results.filter(({ song }) => song.provenance.origin === 'server')).toHaveLength(4);
  expect(results.find(({ song }) => song.provenance.origin === 'integration')?.song.title).toBe('Related recording');
});

it.each(['compatible', 'incompatible'] as const)('gives Search and Discovery the same %s Bridge verdict', async outcome => {
  const recording = { ...related, title: 'La dernière chanson (Due vite)', artist: 'Marco Mengoni',
    album: 'Fixture album', artistMbids: ['related-artist-id'] };
  jest.mocked(readArtistAffinity).mockResolvedValueOnce([recording]);
  const [discovery] = await collect(seed, false);
  // The MusicBrainz Search and saved result lookup both use this mapper.
  const search = mapRecording({
    id: recording.recordingIds.mbid, title: recording.title.toUpperCase(), length: recording.durationSeconds * 1000,
    'artist-credit': [{ artist: { id: recording.artistMbids[0], name: recording.artist } }],
    releases: [{ 'release-group': { id: 'release-group-id', title: recording.album } }],
  });
  const searchReference = recordingReference(search, 'search', 'single', 'ready');
  const discoveryReference = recordingReference(discovery.song, 'discovery', 'autoplay', 'unresolved');
  expect(searchReference.recording.ids).toEqual(discoveryReference.recording.ids);
  expect(search.artist.externalIds).toEqual(discovery.song.artist.externalIds);

  const selectedSource = { selectionId: 'source-fixture', sourceType: 'unknown',
    sourceTitle: outcome === 'compatible' ? recording.title : `${recording.title} [con Julien Lieb]`,
    sourceArtist: recording.artist, durationMs: recording.durationSeconds * 1000, identityStatus: 'unverified',
    fieldProvenance: { title: 'musicCatalog', artist: 'musicCatalog' } } as const;
  jest.mocked(startBridgeTrack).mockResolvedValueOnce('manual-fixture').mockResolvedValueOnce('autoplay-fixture');
  jest.mocked(waitForBridgeAudio).mockResolvedValue({
    url: 'https://bridge.example/audio', active: false, selectedSource,
  });
  const session = createPlaybackSession();
  const trace = jest.spyOn(log.integration, 'info');
  const reporter = createBridgePlaybackReporter();
  const playExternalResource = jest.fn().mockResolvedValue(true);
  const playSong = jest.fn();
  const { result } = await renderHook(() => useBridgePlayback(
    'library', session, { playSong, playExternalResource }, reporter, () => null,
  ));
  await act(async () => {
    await result.current.playRecording({ key: 'search-result', recordingIds: search.externalIds, loadSong: async () => search });
  });
  const autoplay = await result.current.prepareSuccessor(discovery.song, new AbortController().signal);
  expect(autoplay.resource.song.cover).toBe(discovery.song.cover);
  expect(autoplay.resource.song.album.cover).toBe(discovery.song.album.cover);
  const requests = jest.mocked(startBridgeTrack).mock.calls.map(([, payload]) => payload);
  expect(requests.map(({ activationMode }) => activationMode)).toEqual(['onAudio', 'explicit']);
  expect(requests[0].title).toBe(search.title);
  expect(requests[1].title).toBe(discovery.song.title);
  expect(requests[0].occurrenceId).not.toBe(requests[1].occurrenceId);
  expect(requests.map(({ title, artist, album, durationMs }) => ({
    title: normalizeName(title), artist, album, durationMs,
  }))).toEqual(Array(2).fill({ title: normalizeName(recording.title), artist: recording.artist,
    album: recording.album, durationMs: recording.durationSeconds * 1000 }));
  expect(playSong).not.toHaveBeenCalled();
  expect(playExternalResource).toHaveBeenCalledTimes(outcome === 'compatible' ? 1 : 0);
  expect(autoplay.ready.selectedSource).toBe(selectedSource);
  expect(autoplay.compatibility.outcome).toBe(outcome);
  expect(trace.mock.calls.filter(([message]) => message === 'bridge source evidence')).toEqual([
    ['bridge source evidence', expect.objectContaining(autoplay.compatibility)],
    ['bridge source evidence', expect.objectContaining(autoplay.compatibility)],
  ]);
  trace.mockRestore();
});
