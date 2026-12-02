import { activateBridgeTrack, BridgeError, cancelBridgeTrack, reportBridgePlayback, waitForBridgeAudio } from '@/providers/integration/externalStreaming/client';
import { createBridgePlaybackReporter } from './bridgePlaybackReporter';

jest.mock('@/providers/integration/externalStreaming/client', () => ({
  ...jest.requireActual('@/providers/integration/externalStreaming/client'),
  cancelBridgeTrack: jest.fn().mockResolvedValue(undefined),
  activateBridgeTrack: jest.fn().mockResolvedValue(undefined),
  waitForBridgeAudio: jest.fn(),
  reportBridgePlayback: jest.fn(),
}));

const report = jest.mocked(reportBridgePlayback);
const connection = { url: 'https://bridge.example', token: 'test-token' };
const acknowledged = (listenedMs: number) => ({
  listenedMs, historyRecorded: listenedMs >= 10_000, scrobbleEligible: false,
});
const settle = () => new Promise(resolve => setImmediate(resolve));

beforeEach(() => {
  jest.clearAllMocks();
  report.mockImplementation(async (_connection, _id, { listenedMs }) => acknowledged(listenedMs));
});

function harness(registered = true) {
  let time = 0;
  const reporter = createBridgePlaybackReporter(() => time);
  if (registered) {
    reporter.register('track', connection, 'bridge-session', 312);
    reporter.commit('track');
  }
  return {
    reporter,
    sample(ms: number, playing = true, durationSeconds = 0, closesStretch = !playing, listenedMs?: number) {
      time = ms;
      reporter.observe({ type: 'bridgePlaybackSample', mediaId: 'track', playing, durationSeconds, closesStretch, listenedMs });
    },
  };
}

it('only reports advancing audible time at the cadence and on pause, excluding paused and unknown gaps', async () => {
  const { sample } = harness();
  sample(0, false);
  sample(10_000);
  expect(report).not.toHaveBeenCalled();
  sample(11_000, true, 310);
  expect(report).toHaveBeenLastCalledWith(connection, 'bridge-session', { listenedMs: 1_000, durationMs: 312_000, listenBrainzMode: 'disabled' });
  await settle();
  for (let time = 12_000; time <= 16_000; time += 1_000) sample(time);
  expect(report).toHaveBeenLastCalledWith(connection, 'bridge-session', { listenedMs: 6_000, durationMs: 312_000, listenBrainzMode: 'disabled' });
  await settle();
  sample(16_250, false);
  expect(report).toHaveBeenLastCalledWith(connection, 'bridge-session', { listenedMs: 6_250, durationMs: 312_000, listenBrainzMode: 'disabled' });
  await settle();
  sample(50_000, false);
  sample(51_000);
  sample(100_000);
  expect(report).toHaveBeenCalledTimes(3);
  sample(101_000);
  expect(report).toHaveBeenLastCalledWith(connection, 'bridge-session', { listenedMs: 7_250, durationMs: 312_000, listenBrainzMode: 'disabled' });
});

it('waits for the final acknowledged POST before deleting only the detached session', async () => {
  let acknowledge!: (response: ReturnType<typeof acknowledged>) => void;
  report.mockImplementationOnce(() => new Promise(resolve => { acknowledge = resolve; }));
  const { reporter, sample } = harness();
  reporter.register('other', connection, 'other-session', 200);
  reporter.commit('other');
  sample(0);
  sample(1_000);
  sample(1_500, false);
  reporter.reconcileQueue([{ mediaId: 'track', url: '' }, { mediaId: 'other', url: '' }]);
  expect(cancelBridgeTrack).not.toHaveBeenCalled();
  reporter.reconcileQueue([{ mediaId: 'other', url: '' }]);
  expect(cancelBridgeTrack).not.toHaveBeenCalled();
  acknowledge(acknowledged(1_000));
  await settle();
  expect(report.mock.calls.map(call => call[2].listenedMs)).toEqual([1_000, 1_500]);
  expect(cancelBridgeTrack).toHaveBeenCalledTimes(1);
  expect(cancelBridgeTrack).toHaveBeenCalledWith(connection, 'bridge-session');
  expect(report.mock.invocationCallOrder[1]).toBeLessThan(jest.mocked(cancelBridgeTrack).mock.invocationCallOrder[0]);
});

it('manages a confirmed ambiguous session without sending history or scrobbles', async () => {
  const { reporter, sample } = harness(false);
  reporter.register('track', connection, 'bridge-session', 312, null);
  reporter.commit('track');
  expect(reporter.isActive('track')).toBe(true);
  for (let time = 0; time <= 12_000; time += 1_000) sample(time);
  reporter.reconcileQueue([]);
  await settle();
  expect(report).not.toHaveBeenCalled();
  expect(cancelBridgeTrack).toHaveBeenCalledWith(connection, 'bridge-session');
});

it('keeps a session available for server expiry if the final report never succeeds', async () => {
  report.mockRejectedValue(new Error('offline'));
  const { reporter, sample } = harness();
  sample(0);
  sample(1_000);
  await settle();
  reporter.reconcileQueue([]);
  await settle();
  expect(report).toHaveBeenCalledTimes(2);
  expect(cancelBridgeTrack).not.toHaveBeenCalled();
});

it('recovers a retiring slot after detach without replaying an uncertain listening event', async () => {
  report.mockRejectedValue(new BridgeError('UPSTREAM_PLAYBACK_UNCERTAIN', 502));
  const { reporter, sample } = harness();
  sample(0);
  sample(1_000);
  await settle();
  await expect(reporter.waitForRelease('track', [{ mediaId: 'track', url: '' }])).resolves.toBe(false);
  expect(cancelBridgeTrack).not.toHaveBeenCalled();
  reporter.reconcileQueue([]);
  await expect(Promise.all([reporter.waitForRelease('track', []), reporter.waitForRelease('track', [])]))
    .resolves.toEqual([true, true]);
  expect(report).toHaveBeenCalledTimes(1);
  expect(cancelBridgeTrack).toHaveBeenCalledTimes(1);
});

it('ignores native observations without a registered Bridge session', () => {
  const { reporter, sample } = harness(false);
  sample(0);
  sample(1_500);
  sample(2_000, false);
  reporter.reconcileQueue([]);
  expect(report).not.toHaveBeenCalled();
  expect(cancelBridgeTrack).not.toHaveBeenCalled();
});

it('drops the unconfirmed interval when playback stops advancing', () => {
  const { sample } = harness();
  sample(0);
  sample(2_000, false, 0, false);
  sample(3_000);
  expect(report).not.toHaveBeenCalled();
  sample(4_000);
  expect(report).toHaveBeenLastCalledWith(connection, 'bridge-session', { listenedMs: 1_000, durationMs: 312_000, listenBrainzMode: 'disabled' });
});

it('keeps an explicit successor history-free until activation and reads the current route on each update', async () => {
  const { reporter, sample } = harness(false);
  let accept!: () => void;
  jest.mocked(activateBridgeTrack).mockImplementationOnce(() => new Promise(resolve => { accept = resolve; }));
  let mode: 'server' | 'direct' | 'disabled' = 'server';
  reporter.register('track', connection, 'bridge-session', 0, () => mode, 'selection');
  reporter.commit('track');
  expect(activateBridgeTrack).not.toHaveBeenCalled();
  sample(0, true, 0, false, 300);
  sample(38_000, false, 0, true, 12_000);
  expect(report).not.toHaveBeenCalled();
  accept();
  await settle();
  expect(report).toHaveBeenLastCalledWith(connection, 'bridge-session', {
    listenedMs: 12_000, durationMs: 0, listenBrainzMode: 'server',
  });
  mode = 'direct';
  sample(39_000, false, 0, true, 13_000);
  await settle();
  expect(report).toHaveBeenLastCalledWith(connection, 'bridge-session', {
    listenedMs: 13_000, durationMs: 0, listenBrainzMode: 'direct',
  });
  mode = 'disabled';
  sample(40_000, false, 0, true, 14_000);
  expect(report).toHaveBeenLastCalledWith(connection, 'bridge-session', {
    listenedMs: 14_000, durationMs: 0, listenBrainzMode: 'disabled',
  });
  await settle();
});

it.each([true, false])('reconciles an unacknowledged activation only for the same selection (%s)', async matching => {
  const { reporter, sample } = harness(false);
  jest.mocked(activateBridgeTrack).mockRejectedValueOnce(new Error('response lost'));
  jest.mocked(waitForBridgeAudio).mockResolvedValueOnce({
    url: 'https://bridge.example/audio', active: false, retiring: true,
    selectedSource: { selectionId: matching ? 'selection' : 'different', sourceType: 'unknown', identityStatus: 'unverified' },
  });
  reporter.register('track', connection, 'bridge-session', 0, () => 'server', 'selection');
  reporter.commit('track');
  sample(50_000, false, 0, true, 12_000);
  await settle();
  expect(report).toHaveBeenCalledTimes(matching ? 1 : 0);
});

it('retains the old final count and freezes it when a new native occurrence advances', async () => {
  const { reporter, sample } = harness();
  reporter.register('next', connection, 'next-session', 300, () => 'disabled', 'next-selection');
  reporter.commit('next');
  const observeNext = (listenedMs: number, playing: boolean) => reporter.observe({
    type: 'bridgePlaybackSample', mediaId: 'next', durationSeconds: 300, listenedMs, playing,
  });
  sample(1_000, true, 312, false, 10_000);
  await settle();
  reporter.observe({ type: 'bridgePlaybackSample', mediaId: 'track', durationSeconds: 312,
    listenedMs: 12_000, playing: false, retired: true });
  observeNext(11_000, true);
  await settle();
  sample(60_000, true, 312, false, 50_000);
  observeNext(12_000, false);
  reporter.reconcileQueue([{ mediaId: 'next', url: '' }]);
  await settle();
  expect(report.mock.calls.map(([, id, body]) => [id, body.listenedMs])).toEqual([
    ['bridge-session', 10_000], ['bridge-session', 12_000], ['next-session', 11_000], ['next-session', 12_000],
  ]);
  expect(cancelBridgeTrack).toHaveBeenCalledWith(connection, 'bridge-session');
  expect(cancelBridgeTrack).not.toHaveBeenCalledWith(connection, 'next-session');
});

it('stops reporting when the Bridge no longer has the occurrence', async () => {
  const { reporter, sample } = harness();
  report.mockRejectedValueOnce(new BridgeError('NOT_FOUND', 404));
  sample(2_000, true, 312, false, 2_000);
  await settle();
  sample(12_000, true, 312, false, 12_000);
  reporter.reconcileQueue([]);
  await settle();
  expect(report).toHaveBeenCalledTimes(1);
  expect(cancelBridgeTrack).not.toHaveBeenCalled();
});

it('joins an old activation before its final report without delaying or replacing a newer occurrence', async () => {
  const { reporter, sample } = harness(false);
  let accept!: () => void;
  jest.mocked(activateBridgeTrack).mockImplementationOnce(() => new Promise(resolve => { accept = resolve; }));
  reporter.register('track', connection, 'bridge-session', 312, () => 'disabled', 'old-selection');
  reporter.commit('track');
  sample(12_000, true, 312, false, 12_000);
  reporter.observe({ type: 'bridgePlaybackSample', mediaId: 'track', durationSeconds: 312,
    listenedMs: 14_000, playing: false, retired: true });

  reporter.register('next', connection, 'next-session', 200, () => 'disabled', 'new-selection');
  reporter.commit('next');
  reporter.observe({ type: 'bridgePlaybackSample', mediaId: 'next', durationSeconds: 200, listenedMs: 2_000, playing: true });
  reporter.reconcileQueue([{ mediaId: 'next', url: '' }]);
  await settle();
  expect(report.mock.calls.map(([, id, body]) => [id, body.listenedMs])).toEqual([['next-session', 2_000]]);
  expect(cancelBridgeTrack).not.toHaveBeenCalled();

  accept();
  await settle();
  expect(report.mock.calls.map(([, id, body]) => [id, body.listenedMs]))
    .toEqual([['next-session', 2_000], ['bridge-session', 14_000]]);
  expect(cancelBridgeTrack).toHaveBeenCalledTimes(1);
  expect(cancelBridgeTrack).toHaveBeenCalledWith(connection, 'bridge-session');
  expect(reporter.isActive('next')).toBe(true);
});
