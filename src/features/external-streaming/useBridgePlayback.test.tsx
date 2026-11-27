import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { Song } from '@/domain/entities/Song';
import { startBridgeTrack, waitForBridgeAudio, cancelBridgeTrack } from '@/providers/integration/externalStreaming/client';
import { useBridgePlayback } from './useBridgePlayback';

const mockPlaySong = jest.fn();
const mockPlayExternal = jest.fn();
const mockLocalSong = jest.fn();
const mockConnection = { url: 'https://bridge.example', token: 'device-token' };
jest.mock('./useBridgeConnection', () => ({ useBridgeConnection: () => mockConnection }));
jest.mock('@/features/playback/PlayingContext', () => ({
  usePlayingActions: () => ({ playSong: mockPlaySong, playExternalResource: mockPlayExternal }),
}));
jest.mock('@/features/library/useLocalFirst', () => ({ useLocalFirst: () => ({ localSong: mockLocalSong }) }));
jest.mock('@/features/player/PlaybackSinkContext', () => ({ usePlaybackSink: () => ({ sink: { kind: 'local' } }) }));
jest.mock('@/features/connectivity/useIsOffline', () => ({ useIsOffline: () => false }));
jest.mock('@/components/toast', () => ({ notify: { error: jest.fn() } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/providers/integration/externalStreaming/client', () => ({
  ...jest.requireActual('@/providers/integration/externalStreaming/client'),
  startBridgeTrack: jest.fn().mockResolvedValue('session-1'),
  cancelBridgeTrack: jest.fn().mockResolvedValue(undefined),
  waitForBridgeAudio: jest.fn(),
}));

const song = { title: 'Stronger', artist: { name: 'Kanye West' }, album: { title: 'Graduation' }, durationSeconds: 312 } as Song;
const stream = 'https://bridge.example/v1/sessions/session-1/audio';

beforeEach(() => jest.clearAllMocks());

it('plays a matching library song before asking the bridge', async () => {
  mockLocalSong.mockReturnValueOnce(song);
  const { result } = await renderHook(() => useBridgePlayback('library'));
  await act(async () => { await result.current.play('song', async () => song); });
  expect(mockPlaySong).toHaveBeenCalledWith(song);
  expect(startBridgeTrack).not.toHaveBeenCalled();
});

it('hands off to the native player only after readiness', async () => {
  let open!: (url: string) => void;
  jest.mocked(waitForBridgeAudio).mockImplementationOnce((_connection, _id, _signal, onProgress) =>
    new Promise(resolve => { open = resolve; onProgress(50); })
  );
  const { result } = await renderHook(() => useBridgePlayback('library'));
  let preparing!: Promise<void>;
  await act(async () => { preparing = result.current.play('song', async () => song); });
  await waitFor(() => expect(result.current.pending?.progress).toBe(50));
  expect(mockPlayExternal).not.toHaveBeenCalled();
  await act(async () => { open(stream); await preparing; });
  expect(mockPlayExternal).toHaveBeenCalledWith(expect.objectContaining({
    streamUrl: stream,
    headers: { Authorization: 'Bearer device-token' },
    song: expect.objectContaining({ contentKind: 'externalStream', durationSeconds: 312 }),
  }));
  expect(cancelBridgeTrack).not.toHaveBeenCalled();
});

it('cancels a session whose create response arrives after the user cancels', async () => {
  let session!: (id: string) => void;
  jest.mocked(startBridgeTrack).mockImplementationOnce(() => new Promise(resolve => { session = resolve; }));
  const { result } = await renderHook(() => useBridgePlayback('library'));
  let preparing!: Promise<void>;
  await act(async () => { preparing = result.current.play('song', async () => song); });
  await waitFor(() => expect(startBridgeTrack).toHaveBeenCalled());
  await act(async () => { result.current.cancel(); session('abandoned'); await preparing; });
  expect(cancelBridgeTrack).toHaveBeenCalledWith(mockConnection, 'abandoned');
  expect(mockPlayExternal).not.toHaveBeenCalled();
  expect(result.current.pending).toBeNull();
});
