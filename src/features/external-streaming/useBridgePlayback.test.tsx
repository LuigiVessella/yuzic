import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import type { Song } from '@/domain/entities/Song';
import { startBridgeTrack, waitForBridgeAudio, cancelBridgeTrack } from '@/providers/integration/externalStreaming/client';
import { useBridgePlayback } from './useBridgePlayback';
import { createBridgePlaybackReporter } from './bridgePlaybackReporter';
import { createPlaybackSession, type PlaybackSession } from '@/features/playback/playbackSession';
import { notify } from '@/components/toast';

const mockPlaySong = jest.fn();
const mockPlayExternal = jest.fn().mockResolvedValue(true);
const mockLocalSong = jest.fn();
const mockLocalSongByRecordingId = jest.fn();
let mockConnectionEnabled = true;
let mockOffline = false;
let mockSinkKind = 'local';
const mockResolve = jest.fn();
const mockConnection = { url: 'https://bridge.example', token: 'device-token' };
jest.mock('./useBridgeConnection', () => ({ useBridgeConnection: () => mockConnectionEnabled ? mockConnection : null }));
jest.mock('@/features/library/localFirst', () => ({
  localSong: (...args: unknown[]) => mockLocalSong(...args),
  localSongByRecordingId: (...args: unknown[]) => mockLocalSongByRecordingId(...args),
}));
jest.mock('@/features/library/useCatalogStore', () => ({ useCatalogStore: () => ({ match: {} }) }));
jest.mock('@/features/player/PlaybackSinkContext', () => ({ usePlaybackSink: () => ({ sink: { kind: mockSinkKind } }) }));
jest.mock('@/features/connectivity/useIsOffline', () => ({ useIsOffline: () => mockOffline }));
jest.mock('@/components/toast', () => ({ notify: { error: jest.fn() } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/providers/integration/externalStreaming/client', () => ({
  ...jest.requireActual('@/providers/integration/externalStreaming/client'),
  startBridgeTrack: jest.fn().mockResolvedValue('session-1'),
  cancelBridgeTrack: jest.fn().mockResolvedValue(undefined),
  waitForBridgeAudio: jest.fn(),
}));

const song = { localId: 'deezer:stronger', provenance: { origin: 'integration' }, contentKind: 'preview', title: 'Stronger', artist: { name: 'Kanye West' }, album: { title: 'Graduation' }, durationSeconds: 312 } as Song;
const stream = 'https://bridge.example/v1/sessions/session-1/audio';
const ready = {
  url: stream, active: false, selectedSource: {
    selectionId: 'selected', sourceType: 'youtube', sourceTitle: song.title, sourceArtist: song.artist.name,
    metadataOrigin: 'sourceResult', fieldProvenance: { title: 'musicCatalog', artist: 'musicCatalog' },
    durationMs: 312_000, identityStatus: 'unverified',
  },
} as const;

let playback: PlaybackSession;
let reporter: ReturnType<typeof createBridgePlaybackReporter>;
beforeEach(() => {
  jest.clearAllMocks();
  mockConnectionEnabled = true;
  mockOffline = false;
  mockSinkKind = 'local';
  mockResolve.mockImplementation((song: Song) => ({ song, streamUrl: 'https://library.example/audio' }));
  playback = createPlaybackSession();
  reporter = createBridgePlaybackReporter();
});
afterEach(() => jest.restoreAllMocks());

function renderPlayback() {
  return renderHook(() => useBridgePlayback('library', playback, {
    playSong: mockPlaySong,
    playExternalResource: mockPlayExternal,
  }, reporter, mockResolve));
}

it.each(['no Bridge', 'Cast output', 'offline download'])('plays a library match with %s', async mode => {
  mockConnectionEnabled = mode !== 'no Bridge';
  mockSinkKind = mode === 'Cast output' ? 'cast' : 'local';
  mockOffline = mode === 'offline download';
  const owned = { ...song, contentKind: 'song', provenance: { origin: 'server' } };
  mockLocalSong.mockReturnValueOnce(owned);
  if (mockOffline) mockResolve.mockReturnValueOnce({ song: owned, filePath: '/download', streamUrl: '/download' });
  const { result } = await renderPlayback();
  await act(async () => { await result.current.playRecording(song); });
  expect(mockPlaySong).toHaveBeenCalledWith(owned, expect.objectContaining({ generation: 1 }));
  expect(startBridgeTrack).not.toHaveBeenCalled();
  expect(mockPlayExternal).not.toHaveBeenCalled();
});

it('reports an unavailable full track with the Bridge unconfigured and never plays its clip', async () => {
  mockConnectionEnabled = false;
  const { result } = await renderPlayback();
  await act(async () => { await result.current.playRecording({ ...song, streamId: 'https://example.com/clip' }); });
  expect(mockPlaySong).not.toHaveBeenCalled();
  expect(startBridgeTrack).not.toHaveBeenCalled();
  expect(notify.error).toHaveBeenCalledWith('externalStreaming.fullTrackUnavailable');
});

it('plays an offline download identified by a saved catalogue recording ID without a provider request', async () => {
  mockOffline = true;
  const owned = { ...song, contentKind: 'song', provenance: { origin: 'server' } } as Song;
  mockLocalSongByRecordingId.mockReturnValueOnce(owned);
  mockResolve.mockReturnValueOnce({ song: owned, filePath: '/download', streamUrl: '/download' });
  const loadSong = jest.fn();
  const { result } = await renderPlayback();
  await act(async () => { await result.current.playRecording({ key: 'recent', recordingIds: { mbid: 'one' }, loadSong }); });
  expect(loadSong).not.toHaveBeenCalled();
  expect(mockPlaySong).toHaveBeenCalledTimes(1);
  expect(startBridgeTrack).not.toHaveBeenCalled();
});

it('never substitutes a clip when the Bridge cannot connect', async () => {
  jest.mocked(startBridgeTrack).mockRejectedValueOnce(new Error('Network request failed'));
  const { result } = await renderPlayback();
  await act(async () => { await result.current.playRecording({ ...song, streamId: 'https://example.com/clip' }); });
  expect(mockPlaySong).not.toHaveBeenCalled();
  expect(mockPlayExternal).not.toHaveBeenCalled();
  expect(notify.error).toHaveBeenCalledWith('externalStreaming.playFailed');
});

it('opens a new Bridge occurrence when repeating the same compatible recording', async () => {
  jest.mocked(startBridgeTrack).mockResolvedValueOnce('session-1').mockResolvedValueOnce('session-2');
  jest.mocked(waitForBridgeAudio).mockResolvedValueOnce(ready)
    .mockResolvedValueOnce({ ...ready, url: 'https://bridge.example/v1/sessions/session-2/audio' });
  const { result } = await renderPlayback();
  const replace = jest.fn().mockResolvedValue(true);
  await act(async () => { await result.current.playRecording(song); });
  await act(async () => { await result.current.playRecording(song, undefined, replace); });
  const first = mockPlayExternal.mock.calls[0][0];
  const repeated = replace.mock.calls[0][0];
  expect(repeated.song.localId).not.toBe(first.song.localId);
  expect(repeated.reference.occurrenceId).not.toBe(first.reference.occurrenceId);
  expect(reporter.isActive(first.song.localId)).toBe(true);
  expect(reporter.isActive(repeated.song.localId)).toBe(true);
});

it('records intent before lookup and discards a recent entry overtaken by a tap in Home', async () => {
  let resolveRecent!: (found: Song) => void;
  const owned = { ...song, contentKind: 'song', provenance: { origin: 'server' } } as Song;
  const { result } = await renderPlayback();
  let recent!: Promise<void>;
  await act(async () => {
    recent = result.current.playRecording({
      key: 'recent',
      loadSong: () => new Promise(resolve => { resolveRecent = resolve; }),
    });
  });
  expect(result.current.pending?.key).toBe('recent');
  await act(async () => { await result.current.playRecording(owned); });
  await act(async () => { resolveRecent(song); await recent; });
  expect(mockPlaySong).toHaveBeenCalledWith(owned, expect.objectContaining({ generation: 2 }));
  expect(startBridgeTrack).not.toHaveBeenCalled();
  expect(result.current.pending).toBeNull();
});

it('discards a failed lookup after cancellation without starting audio or reporting', async () => {
  let fail!: () => void;
  const { result } = await renderPlayback();
  await act(async () => {
    const request = result.current.playRecording({
      key: 'recent',
      loadSong: () => new Promise((_resolve, reject) => { fail = () => reject(new Error('lookup failed')); }),
    });
    result.current.cancel();
    fail();
    await request;
  });
  expect(notify.error).not.toHaveBeenCalled();
  expect(startBridgeTrack).not.toHaveBeenCalled();
  expect(mockPlayExternal).not.toHaveBeenCalled();
});

it('plays a matching library song before asking the bridge', async () => {
  mockLocalSong.mockReturnValueOnce(song);
  const { result } = await renderPlayback();
  await act(async () => { await result.current.playRecording(song); });
  expect(mockPlaySong).toHaveBeenCalledWith(song, expect.objectContaining({ generation: 1 }));
  expect(startBridgeTrack).not.toHaveBeenCalled();
});

it('hands off to the native player only after readiness', async () => {
  const confirm = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  let open!: (resource: typeof ready) => void;
  jest.mocked(waitForBridgeAudio).mockImplementationOnce((_connection, _id, _signal, onProgress) =>
    new Promise(resolve => { open = resolve; onProgress(50); })
  );
  const { result } = await renderPlayback();
  let preparing!: Promise<void>;
  await act(async () => { preparing = result.current.playRecording(song); });
  await waitFor(() => expect(result.current.pending?.progress).toBe(50));
  expect(mockPlayExternal).not.toHaveBeenCalled();
  await act(async () => { open(ready); await preparing; });
  expect(mockPlayExternal).toHaveBeenCalledWith(expect.objectContaining({
    streamUrl: stream,
    headers: { Authorization: 'Bearer device-token' },
    song: expect.objectContaining({ contentKind: 'externalStream', durationSeconds: 312 }),
  }), expect.objectContaining({ generation: 1 }), song, undefined);
  expect(cancelBridgeTrack).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
});

it('rejects an incompatible manual source before player handoff or reporting', async () => {
  const confirm = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.mocked(waitForBridgeAudio).mockResolvedValueOnce({
    ...ready, selectedSource: { ...ready.selectedSource, sourceTitle: 'Another recording' },
  });
  const register = jest.spyOn(reporter, 'register');
  const { result } = await renderPlayback();
  await act(async () => { await result.current.playRecording(song); });
  expect(notify.error).toHaveBeenCalledWith('externalStreaming.incompatibleSource');
  expect(confirm).not.toHaveBeenCalled();
  expect(mockPlayExternal).not.toHaveBeenCalled();
  expect(register).not.toHaveBeenCalled();
  expect(cancelBridgeTrack).toHaveBeenCalledWith(mockConnection, 'session-1');
});

it.each(['confirm', 'decline', 'superseded'] as const)('handles a manual ambiguous source when the choice is %s', async action => {
  const confirm = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const register = jest.spyOn(reporter, 'register');
  jest.mocked(waitForBridgeAudio).mockResolvedValueOnce({ ...ready, selectedSource: null });
  const { result } = await renderPlayback();
  let preparing!: Promise<void>;
  await act(async () => { preparing = result.current.playRecording(song); });
  await waitFor(() => expect(confirm).toHaveBeenCalled());
  const buttons = confirm.mock.calls[0][2]!;
  expect(mockPlayExternal).not.toHaveBeenCalled();
  await act(async () => {
    if (action === 'superseded') playback.beginPlaybackIntent();
    buttons[action === 'decline' ? 0 : 1].onPress?.();
    await preparing;
  });
  if (action === 'confirm') {
    expect(mockPlayExternal).toHaveBeenCalledWith(expect.objectContaining({ streamUrl: stream }),
      expect.anything(), undefined, undefined);
    expect(register).toHaveBeenCalledWith(expect.any(String), mockConnection, 'session-1', 312, null, undefined, expect.any(Function),
      { occurrenceId: expect.any(String), queueOccurrenceId: undefined });
    expect(cancelBridgeTrack).not.toHaveBeenCalled();
  } else {
    expect(mockPlayExternal).not.toHaveBeenCalled();
    expect(register).not.toHaveBeenCalled();
    expect(cancelBridgeTrack).toHaveBeenCalledWith(mockConnection, 'session-1');
  }
});

it('cancels a session whose create response arrives after the user cancels', async () => {
  let session!: (id: string) => void;
  jest.mocked(startBridgeTrack).mockImplementationOnce(() => new Promise(resolve => { session = resolve; }));
  const { result } = await renderPlayback();
  let preparing!: Promise<void>;
  await act(async () => { preparing = result.current.playRecording(song); });
  await waitFor(() => expect(startBridgeTrack).toHaveBeenCalled());
  await act(async () => { result.current.cancel(); session('abandoned'); await preparing; });
  expect(cancelBridgeTrack).toHaveBeenCalledWith(mockConnection, 'abandoned');
  expect(mockPlayExternal).not.toHaveBeenCalled();
  expect(result.current.pending).toBeNull();
});

it('lets a library play supersede a pending bridge request and discards its late error', async () => {
  let fail!: (error: Error) => void;
  jest.mocked(waitForBridgeAudio).mockImplementationOnce(() =>
    new Promise((_resolve, reject) => { fail = reject; }));
  const { result } = await renderPlayback();
  let preparing!: Promise<void>;
  await act(async () => { preparing = result.current.playRecording({ key: 'external', loadSong: async () => song }); });
  await waitFor(() => expect(waitForBridgeAudio).toHaveBeenCalled());
  await act(async () => {
    playback.beginPlaybackIntent();
    fail(new Error('old failure'));
    await preparing;
  });
  expect(result.current.pending).toBeNull();
  expect(mockPlayExternal).not.toHaveBeenCalled();
  expect(notify.error).not.toHaveBeenCalled();
  expect(cancelBridgeTrack).toHaveBeenCalledWith(mockConnection, 'session-1');
});

it('keeps the second request visible and cleans up only the first session', async () => {
  let finishFirst!: (resource: typeof ready) => void;
  let finishSecond!: (resource: typeof ready) => void;
  jest.mocked(startBridgeTrack).mockResolvedValueOnce('first').mockResolvedValueOnce('second');
  jest.mocked(waitForBridgeAudio)
    .mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }))
    .mockImplementationOnce(() => new Promise(resolve => { finishSecond = resolve; }));
  const { result } = await renderPlayback();
  let first!: Promise<void>;
  let second!: Promise<void>;
  await act(async () => { first = result.current.playRecording({ key: 'first', loadSong: async () => song }); });
  await waitFor(() => expect(waitForBridgeAudio).toHaveBeenCalledTimes(1));
  await act(async () => { second = result.current.playRecording({ key: 'second', loadSong: async () => song }); });
  await waitFor(() => expect(waitForBridgeAudio).toHaveBeenCalledTimes(2));
  await act(async () => { finishFirst(ready); await first; });
  expect(result.current.pending?.key).toBe('second');
  expect(mockPlayExternal).not.toHaveBeenCalled();
  playback.setPlayOnHandoff(false);
  await act(async () => { finishSecond(ready); await second; });
  expect(mockPlayExternal.mock.calls[0][1].shouldPlay()).toBe(false);
  expect(cancelBridgeTrack).toHaveBeenCalledTimes(1);
  expect(cancelBridgeTrack).toHaveBeenCalledWith(mockConnection, 'first');
});
