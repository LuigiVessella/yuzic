import { act, renderHook } from '@testing-library/react-native';
import type { Song } from '@/domain/entities/Song';
import { createPlaybackSession } from '@/features/playback/playbackSession';
import type { PlayableResource } from '@/features/playback/playableResource';
import { recordingReference } from '@/features/playback/recordingReference';
import { usePlaybackEngine } from '@/features/playback/usePlaybackEngine';
import type { BackendEvent, PlayerBackend } from '@/features/player/backend';
import { createEnginePlaybackSamples } from '@/features/player/enginePlaybackSamples';
import { BridgeError, reportBridgePlayback, cancelBridgeTrack } from '@/providers/integration/externalStreaming/client';
import { createBridgeContinuation } from './bridgeContinuation';
import { createBridgePlaybackReporter } from './bridgePlaybackReporter';
import { bridgeSourceEvidence } from './bridgeSourceEvidence';

jest.mock('react-redux', () => ({ useSelector: () => false }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/toast', () => ({ notify: { error: jest.fn() } }));
jest.mock('@/features/connectivity/useIsOffline', () => ({ useIsOffline: () => false }));
jest.mock('@/features/connectivity/serverReachability', () => ({ getServerUnreachable: () => false }));
jest.mock('@/features/listening/useListenerModel', () => ({ useListenerModel: () => ({}) }));
jest.mock('@/features/player/PlaybackSinkContext', () => ({ usePlaybackSink: () => ({ sink: { kind: 'local' } }) }));
jest.mock('@/features/player/usePlayerState', () => ({ usePlayerActiveItem: () => undefined }));
jest.mock('@/features/player/activeBackend', () => ({ getBackend: () => mockBackend }));
jest.mock('@/providers/integration/externalStreaming/client', () => ({
  ...jest.requireActual('@/providers/integration/externalStreaming/client'),
  activateBridgeTrack: jest.fn().mockResolvedValue(undefined),
  cancelBridgeTrack: jest.fn().mockResolvedValue(undefined),
  reportBridgePlayback: jest.fn(),
}));

let mockBackend: PlayerBackend;
const connection = { url: 'https://bridge.test', token: 'fixture-only' };
const current = { localId: 'local:song:ext:externalStreaming:current', nativeId: 'current-session',
  title: 'Esibizionista', artist: { name: 'Annalisa' }, album: { title: '' }, durationSeconds: 207.024,
  provenance: { origin: 'integration', providerId: 'externalStreaming' }, contentKind: 'externalStream' } as Song;
const candidate = { ...current, localId: 'local:song:ext:catalogue:next', title: 'Velo sugli occhi',
  durationSeconds: 200, contentKind: 'song' } as Song;
const anchor: PlayableResource = { song: current, streamUrl: 'https://bridge.test/current' };
const successor: PlayableResource = { song: { ...current, localId: 'local:song:ext:externalStreaming:next',
  nativeId: 'next-session', title: candidate.title, durationSeconds: 200 } as Song, streamUrl: 'https://bridge.test/next' };
const failure: BackendEvent = { type: 'error', id: current.localId, code: 'PLAYBACK_FAILED', operation: 'endedEarly', message: 'fixture: truncated audio' };
const ref = <T,>(value: T) => ({ current: value });
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

async function harness(count = 2, stageAtEnd = false) {
  const session = createPlaybackSession();
  session.setQueue([anchor]);
  session.setActive(0, anchor);
  session.setPlayOnHandoff(true);
  const pending = Array.from({ length: count }, (_, i) => ({ song: candidate, contextId: 'fixture',
    reference: recordingReference(candidate, `candidate-${i}`, 'autoplay', 'unresolved') }));
  if (!stageAtEnd) session.stageRecordings(pending);
  const listeners = new Set<(event: BackendEvent) => void>();
  let index = 0;
  const pause = jest.fn(() => session.setIsPlaying(false));
  const skipToIndex = jest.fn((next: number) => { index = next; session.setActive(next, session.queue()[next]); });
  const play = jest.fn(() => session.setIsPlaying(true));
  const clear = jest.fn();
  mockBackend = { addListener: (listener: (event: BackendEvent) => void) => { listeners.add(listener); return () => listeners.delete(listener); },
    getActiveMediaItem: () => ({ mediaId: session.currentResource()?.song.localId }), getActiveMediaItemIndex: () => index,
    getQueue: () => session.queue().map(item => ({ mediaId: item.song.localId, url: item.streamUrl })),
    getProgress: () => ({ position: 32.742, duration: 32.742 }), addMediaItems: jest.fn(), removeMediaItem: jest.fn(),
    skipToIndex, play, pause, stop: pause, clear,
  } as unknown as PlayerBackend;
  const reporter = createBridgePlaybackReporter(() => Date.now());
  reporter.register(current.localId, connection, 'current-session', current.durationSeconds, () => 'server');
  reporter.commit(current.localId);
  const selectedSource = { selectionId: 'next-selection', displayTitle: 'Annalisa - Velo sugli occhi',
    sourceType: 'unknown', durationMs: 200_000, identityStatus: 'unverified' as const };
  const prepare = jest.fn().mockResolvedValue({ resource: successor, sessionId: 'next-session', occurrenceId: 'next-listen',
    connection, listenMode: () => 'disabled', readyAt: performance.now(),
    ready: { url: successor.streamUrl, active: false, selectedSource }, compatibility: bridgeSourceEvidence(candidate, selectedSource) });
  const refill = jest.fn();
  const controller = createBridgeContinuation({ session, backend: mockBackend, prepare, reporter, enabled: () => true,
    resolveLocal: () => null, refill, buildItem: item => ({ mediaId: item.song.localId, url: item.streamUrl }) });
  const scrobble = jest.fn();
  const markInterrupted = jest.fn();
  const resources = { toMediaItems: jest.fn(), resolve: ref(() => null), queueFillProviders: ref([]),
    radioCandidates: ref(jest.fn()), singleCandidates: ref(jest.fn()) } as unknown as Parameters<typeof usePlaybackEngine>[1];
  const services = { scrobble: ref(scrobble), nowPlaying: ref(jest.fn()), bookmarks: ref({ saveOrClear: jest.fn(), getResumePosition: jest.fn() }),
    queueSync: ref({ save: jest.fn() }), persistence: ref({ persistCurrentIndex: jest.fn() }), resetLastScrobbled: jest.fn(), markInterrupted,
  } as unknown as Parameters<typeof usePlaybackEngine>[2];
  const hook = await renderHook(() => usePlaybackEngine(session, resources, services, true, controller.recoverEnd));
  const emit = (event: BackendEvent) => {
    if (event.type === 'bridgePlaybackSample') reporter.observe(event);
    controller.observe(event);
    listeners.forEach(listener => listener(event));
  };
  const sample = createEnginePlaybackSamples(emit);
  sample({ type: 'trackChange', id: current.localId, index: 0 });
  return { session, reporter, controller, prepare, refill, skipToIndex, play, pause, clear, scrobble, markInterrupted, emit,
    async truncate(nativeDuration = 32.742) {
      for (let second = 1; second <= 33; second++) {
        await act(async () => {
          await jest.advanceTimersByTimeAsync(1_000);
          sample({ type: 'progress', id: current.localId, playing: true, sequence: second,
            listenedMs: second * 1_000, progress: { positionSec: Math.min(second, 32.742), durationSec: nativeDuration, bufferedSec: 32.742 } });
          await flush();
        });
      }
      await act(async () => {
        if (stageAtEnd) { session.stageRecordings(pending); await flush(); }
        sample({ type: 'stateChange', state: 'ended' });
        emit(failure);
        await flush();
      });
    },
    async dispose() { await hook.unmount(); controller.dispose(); },
  };
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(reportBridgePlayback).mockImplementation(async (_connection, _id, { listenedMs, durationMs }) => ({
    listenedMs, historyRecorded: listenedMs >= 10_000,
    scrobbleEligible: durationMs > 0 && listenedMs >= Math.min(durationMs / 2, 240_000),
  }));
});
afterEach(() => jest.useRealTimers());

it('keeps musical duration separate from 33s audible time and sends one cumulative session without false eligibility', async () => {
  const h = await harness(0);
  try {
    await h.truncate();
    await act(async () => {
      h.reporter.reconcileQueue([]);
      h.reporter.reconcileQueue([]);
      await h.reporter.waitForRelease(current.localId, []);
    });
    const calls = jest.mocked(reportBridgePlayback).mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    expect(new Set(calls.map(([, id]) => id))).toEqual(new Set(['current-session']));
    expect(calls.every(([, , body]) => body.durationMs === 207_024)).toBe(true);
    expect(calls.at(-1)?.[2].listenedMs).toBe(33_000);
    expect(calls.every(([, , body]) => body.listenedMs < Math.min(body.durationMs / 2, 240_000))).toBe(true);
    expect(new Set(calls.map(([, , body]) => body.listenedMs)).size).toBe(calls.length);
    expect(cancelBridgeTrack).toHaveBeenCalledTimes(1);
    expect(h.scrobble).not.toHaveBeenCalled();
  } finally { await h.dispose(); }
});

it.each([32.742, 207.024])('joins a timed-out prefetch after endedEarly and recovers a valid pending occurrence (native duration %ss)', async nativeDuration => {
  const h = await harness(3, true);
  h.prepare.mockImplementationOnce(() => new Promise((_, reject) => setTimeout(() => reject(new BridgeError('PREPARATION_TIMEOUT')), 15_200)));
  try {
    await h.truncate(nativeDuration);
    expect(h.session.currentResource()).toBe(anchor);
    expect(h.session.pendingQueue()).toHaveLength(3);
    expect(h.session.getSnapshot().continuationStatus?.state).toBe('waiting');
    await act(async () => { await jest.advanceTimersByTimeAsync(15_200); await flush(); });
    expect(h.prepare).toHaveBeenCalledTimes(2); // prefetch timeout, bounded retry
    expect(h.skipToIndex).toHaveBeenCalledTimes(1);
    expect(h.play).toHaveBeenCalledTimes(1);
    expect(h.session.currentResource()?.song).toEqual(successor.song);
    expect(h.session.pendingQueue().map(row => row.reference.occurrenceId)).toEqual(['candidate-2']);
    expect(h.session.queue()[0]).toBe(anchor);
    expect(h.clear).not.toHaveBeenCalled();
    expect(h.scrobble).not.toHaveBeenCalled();
  } finally { await h.dispose(); }
});

it('exhausts three preparation failures without clearing the remaining valid candidates or looping', async () => {
  const h = await harness(5, true);
  h.prepare.mockImplementation(() => new Promise((_, reject) => setTimeout(() => reject(new BridgeError('PREPARATION_TIMEOUT')), 15_200)));
  try {
    await h.truncate();
    await act(async () => { await jest.advanceTimersByTimeAsync(180_000); await flush(); });
    expect(h.prepare).toHaveBeenCalledTimes(3);
    expect(h.session.pendingQueue().map(row => row.reference.occurrenceId)).toEqual(['candidate-3', 'candidate-4']);
    expect(h.session.queue()).toEqual([anchor]);
    expect(h.session.getSnapshot().continuationStatus?.state).toBe('unavailable');
    expect(h.skipToIndex).not.toHaveBeenCalled();
    expect(h.play).not.toHaveBeenCalled();
    expect(h.clear).not.toHaveBeenCalled();
    await act(async () => { h.emit(failure); await flush(); });
    expect(h.session.pendingQueue().map(row => row.reference.occurrenceId)).toEqual(['candidate-3', 'candidate-4']);
    expect(h.prepare).toHaveBeenCalledTimes(3);
    expect(h.clear).not.toHaveBeenCalled();
  } finally { await h.dispose(); }
});

it('aborts a hung preparation at the recovery deadline and retains the current player and pending queue', async () => {
  const h = await harness();
  h.prepare.mockImplementation(() => new Promise(() => {}));
  try {
    await h.truncate();
    const pending = h.session.pendingQueue();
    await act(async () => { await jest.advanceTimersByTimeAsync(120_000); await flush(); });
    expect(h.prepare).toHaveBeenCalledTimes(1);
    expect(h.prepare.mock.calls[0][1].aborted).toBe(true);
    expect(h.session.pendingQueue()).toEqual(pending);
    expect(h.session.currentResource()).toBe(anchor);
    expect(h.session.getSnapshot().continuationStatus?.state).toBe('unavailable');
    await act(async () => { h.emit(failure); await flush(); });
    expect(h.prepare).toHaveBeenCalledTimes(1);
    expect(h.clear).not.toHaveBeenCalled();
  } finally { await h.dispose(); }
});

it('keeps a stopped, inspectable player when endedEarly has no successor', async () => {
  const h = await harness(0);
  try {
    await h.truncate();
    expect(h.session.currentResource()).toBe(anchor);
    expect(h.session.queue()).toEqual([anchor]);
    expect(h.session.isPlaying()).toBe(false);
    expect(h.session.getSnapshot().isBuffering).toBe(false);
    expect(h.pause).toHaveBeenCalled();
    expect(h.session.getSnapshot().continuationStatus?.state).toBe('unavailable');
    expect(h.clear).not.toHaveBeenCalled();
    expect(h.play).not.toHaveBeenCalled();
  } finally { await h.dispose(); }
});
