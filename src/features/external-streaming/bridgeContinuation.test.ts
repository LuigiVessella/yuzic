import type { Song } from '@/domain/entities/Song';
import { log } from '@/features/diagnostics/log';
import type { PlayerBackend } from '@/features/player/backend';
import { createPlaybackSession } from '@/features/playback/playbackSession';
import type { PlayableResource } from '@/features/playback/playableResource';
import { recordingReference } from '@/features/playback/recordingReference';
import { tagSegment } from '@/features/playback/playingQueue';
import { activateBridgeTrack, cancelBridgeTrack, reportBridgePlayback } from '@/providers/integration/externalStreaming/client';
import { createBridgeContinuation } from './bridgeContinuation';
import { createBridgePlaybackReporter } from './bridgePlaybackReporter';
import { bridgeSourceEvidence } from './bridgeSourceEvidence';

jest.mock('@/providers/integration/externalStreaming/client', () => ({
  ...jest.requireActual('@/providers/integration/externalStreaming/client'),
  activateBridgeTrack: jest.fn().mockResolvedValue(undefined),
  cancelBridgeTrack: jest.fn().mockResolvedValue(undefined),
  reportBridgePlayback: jest.fn(),
}));

const connection = { url: 'https://bridge.test', token: 'fixture' };
const library = { localId: 'local:song:srv:one:A', provenance: { origin: 'server' } } as Song;
const candidate = { localId: 'local:song:ext:catalogue:B', provenance: { origin: 'integration', providerId: 'musicbrainz' },
  title: 'Next song', artist: { name: 'Annalisa' }, album: { title: 'Album' }, durationSeconds: 200,
  contentKind: 'song', externalIds: {} } as Song;
const external = { ...candidate, localId: 'local:song:ext:externalStreaming:B', contentKind: 'externalStream' } as Song;
const anchor = { song: library, streamUrl: 'https://library.test/a' };
const resource: PlayableResource = { song: external, streamUrl: 'https://bridge.test/b' };
const settle = () => new Promise(resolve => setImmediate(resolve));
const disposers: (() => void)[] = [];

function prepared(displayTitle = 'Annalisa - Next song') {
  const selectedSource = {
    selectionId: 'b-selection', sourceType: 'unknown', displayTitle, durationMs: 200_000, identityStatus: 'unverified' as const,
  };
  return {
    resource, sessionId: 'b-session', occurrenceId: 'b-listen', connection, listenMode: () => 'disabled', readyAt: performance.now(),
    ready: { url: resource.streamUrl, active: false, selectedSource },
    compatibility: bridgeSourceEvidence(candidate, selectedSource),
  };
}

function harness(displayTitle = 'Annalisa - Next song', confirmAmbiguous?: (signal: AbortSignal) => Promise<boolean>) {
  const session = createPlaybackSession();
  const prepare = jest.fn().mockResolvedValue(prepared(displayTitle));
  session.setQueue([anchor]);
  session.setActive(0, anchor);
  session.stageRecordings([{ song: candidate, contextId: 'single-1', reference: recordingReference(candidate, 'b', 'autoplay', 'unresolved') }]);
  const addMediaItems = jest.fn();
  const refill = jest.fn();
  const skipToIndex = jest.fn();
  const play = jest.fn();
  const enabled = jest.fn(() => true);
  const reporter = createBridgePlaybackReporter();
  const getActiveMediaItem = jest.fn();
  const getQueue = jest.fn<ReturnType<PlayerBackend['getQueue']>, []>(() => []);
  const backend = { addMediaItems, getActiveMediaItem, getActiveMediaItemIndex: () => 0, getQueue,
    removeMediaItem: jest.fn(), skipToIndex, play } as unknown as PlayerBackend;
  const controller = createBridgeContinuation({
    session, backend, prepare, confirmAmbiguous, resolveLocal: () => null, reporter,
    buildItem: item => ({ mediaId: item.song.localId, url: item.streamUrl }), enabled, refill,
  });
  disposers.push(controller.dispose);
  const sample = (mediaId: string, positionSeconds: number, playing = true) => {
    reporter.observe({ type: 'bridgePlaybackSample', mediaId, durationSeconds: 200, playing, listenedMs: 0 });
    controller.observe({ type: 'positionSample', mediaId, positionSeconds, durationSeconds: 200, playing });
  };
  const end = () => controller.observe({ type: 'queueEnded', mediaId: library.localId });
  const add = (id: string) => session.stageRecordings([{ song: candidate, contextId: 'single-1',
    reference: recordingReference(candidate, id, 'autoplay', 'unresolved') }]);
  return { session, prepare, addMediaItems, sample, refill, controller, end, add, skipToIndex, play, enabled,
    reporter, getActiveMediaItem, getQueue };
}

beforeEach(() => jest.clearAllMocks());
afterEach(() => {
  disposers.splice(0).forEach(dispose => dispose());
  jest.restoreAllMocks();
});

it('starts one successor early and activates it only once native playback advances', async () => {
  const h = harness();
  h.sample(library.localId, 130);
  expect(h.prepare).toHaveBeenCalledTimes(1);
  h.sample(library.localId, 152);
  h.sample(library.localId, 153);
  await settle();
  expect(h.prepare).toHaveBeenCalledTimes(1);
  expect(h.addMediaItems).toHaveBeenCalledWith([{ mediaId: external.localId, url: resource.streamUrl }]);
  expect(activateBridgeTrack).not.toHaveBeenCalled();
  h.session.setActive(1, resource);
  h.sample(external.localId, 0, false);
  expect(activateBridgeTrack).not.toHaveBeenCalled();
  h.sample(external.localId, 1);
  h.sample(external.localId, 2);
  await settle();
  expect(activateBridgeTrack).toHaveBeenCalledTimes(1);
  expect(activateBridgeTrack).toHaveBeenCalledWith(connection, 'b-session', 'b-selection', expect.anything());
  expect(h.refill).toHaveBeenCalledTimes(1);
});

it('releases a source lacking its artist credit and keeps playing the current item', async () => {
  const h = harness('Next song');
  h.sample(library.localId, 151);
  await settle();
  expect(cancelBridgeTrack).toHaveBeenCalledWith(connection, 'b-session');
  expect(h.addMediaItems).not.toHaveBeenCalled();
  expect(h.session.currentResource()).toBe(anchor);
  expect(h.session.pendingQueue()).toHaveLength(0);
});

it('moves to the next logical candidate after rejecting ambiguous audio', async () => {
  const h = harness();
  h.add('second');
  h.prepare.mockResolvedValueOnce(prepared('Next song'));
  h.sample(library.localId, 151);
  await settle();
  expect(h.prepare).toHaveBeenCalledTimes(2);
  expect(h.addMediaItems).toHaveBeenCalledTimes(1);
  expect(h.session.queue()[1].reference?.occurrenceId).toBe('second');
  expect(h.session.currentResource()).toBe(anchor);
});

it.each([1, 2])('prefetches the next eligible successor after %i incompatible sources', async failures => {
  const h = harness();
  for (let i = 0; i < failures; i++) {
    h.add(`alternate-${i}`);
    h.prepare.mockResolvedValueOnce(prepared('Annalisa - Different song'));
  }
  h.sample(library.localId, 2);
  await settle();
  expect(h.prepare).toHaveBeenCalledTimes(failures + 1);
  expect(h.session.queue()[1].reference?.occurrenceId).toBe(`alternate-${failures - 1}`);
  expect(h.session.currentResource()).toBe(anchor);
  expect(h.skipToIndex).not.toHaveBeenCalled();
  expect(cancelBridgeTrack).toHaveBeenCalledTimes(failures);
  expect(activateBridgeTrack).not.toHaveBeenCalled();
  expect(reportBridgePlayback).not.toHaveBeenCalled();
});

it('generic Next counts the joined prefetch failure and moves to a compatible successor', async () => {
  const trace = jest.spyOn(log.playback, 'info');
  const h = harness();
  h.add('second');
  h.prepare.mockResolvedValueOnce(prepared('Annalisa - Different song'));
  h.sample(library.localId, 2);
  h.controller.advance();
  await settle();
  expect(h.prepare).toHaveBeenCalledTimes(2);
  expect(h.session.queue()[1].reference?.occurrenceId).toBe('second');
  expect(h.skipToIndex).toHaveBeenCalledWith(1);
  expect(trace).toHaveBeenCalledWith('autoplay pipeline', expect.objectContaining({
    stage: 'bridge-preparation', trigger: 'prefetch', outcome: 'failed',
    explicit: false, countsTowardBudget: true, automaticFailures: 1,
  }));
  expect(trace).toHaveBeenCalledWith('autoplay pipeline', expect.objectContaining({
    stage: 'bridge-preparation', trigger: 'next', outcome: 'started', automaticAttempt: 2,
  }));
});

it('does not project a result that returns after removal of the logical head', async () => {
  const h = harness();
  h.sample(library.localId, 152);
  h.session.removePending('b');
  await settle();
  expect(cancelBridgeTrack).toHaveBeenCalledWith(connection, 'b-session');
  expect(h.addMediaItems).not.toHaveBeenCalled();
});

it.each([false, true])('advances an unresolved occurrence and deduplicates taps (prefetch=%s)', async prefetch => {
  const h = harness();
  if (prefetch) h.sample(library.localId, 2);
  h.controller.advance('b');
  h.controller.advance('b');
  expect(h.session.getSnapshot().continuationStatus?.state).toBe('preparing');
  await settle();
  expect(h.prepare).toHaveBeenCalledTimes(1);
  expect(h.skipToIndex).toHaveBeenCalledTimes(1);
  expect(h.skipToIndex).toHaveBeenCalledWith(1);
  expect(h.play).toHaveBeenCalledTimes(1);
  expect(reportBridgePlayback).not.toHaveBeenCalled();
});

it('abandons the obsolete prefetch and preserves pending order when another occurrence is requested', async () => {
  const h = harness();
  h.add('second');
  h.sample(library.localId, 2);
  h.controller.advance('second');
  await settle();
  expect(h.prepare).toHaveBeenCalledTimes(2);
  expect(h.prepare.mock.calls[0][1].aborted).toBe(true);
  expect(h.session.queue()[1].reference?.occurrenceId).toBe('second');
  expect(h.session.pendingQueue().map(row => row.reference.occurrenceId)).toEqual(['b']);
});

it('preserves the requested occurrence and reports unavailable without substituting it', async () => {
  const trace = jest.spyOn(log.playback, 'info');
  const h = harness('Next song');
  h.add('second');
  h.controller.advance('b');
  await settle();
  expect(h.prepare).toHaveBeenCalledTimes(1);
  expect(h.skipToIndex).not.toHaveBeenCalled();
  expect(h.session.getSnapshot().continuationStatus).toBeUndefined();
  expect(h.session.pendingQueue()).toHaveLength(2);
  expect(h.session.pendingQueue().map(row => row.reference.state)).toEqual(['unavailable', 'unresolved']);
  expect(trace).toHaveBeenCalledWith('autoplay pipeline', expect.objectContaining({
    trigger: 'selection', outcome: 'failed', explicit: true, countsTowardBudget: false, automaticFailures: 0,
  }));
  expect(reportBridgePlayback).not.toHaveBeenCalled();
});

it('asks only when a specific ambiguous occurrence is selected and keeps its listen outside history', async () => {
  const confirm = jest.fn().mockResolvedValue(true);
  const h = harness('Next song', confirm);
  const register = jest.spyOn(h.reporter, 'register');
  h.controller.advance('b');
  await settle();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(h.skipToIndex).toHaveBeenCalledWith(1);
  expect(register).toHaveBeenCalledWith(external.localId, connection, 'b-session', 200, null, 'b-selection', expect.anything(),
    { occurrenceId: 'b-listen', queueOccurrenceId: 'b' });
  expect(reportBridgePlayback).not.toHaveBeenCalled();
});

it('skips an ambiguous candidate on generic Next without prompting or starting it', async () => {
  const confirm = jest.fn().mockResolvedValue(true);
  const h = harness(undefined, confirm);
  h.add('second');
  h.prepare.mockResolvedValueOnce(prepared('Next song'));
  h.controller.advance();
  await settle();
  expect(confirm).not.toHaveBeenCalled();
  expect(h.session.queue()[1].reference?.occurrenceId).toBe('second');
  expect(h.skipToIndex).toHaveBeenCalledTimes(1);
});

it('retains the seed and prefetches a different occurrence after a failed selection', async () => {
  const trace = jest.spyOn(log.playback, 'info');
  const h = harness();
  h.add('second');
  h.prepare.mockResolvedValueOnce(prepared('Annalisa - Different song'));
  h.sample(library.localId, 2);
  h.controller.advance('b');
  await settle();
  expect(h.prepare).toHaveBeenCalledTimes(2);
  expect(h.session.queue()[1].reference?.occurrenceId).toBe('second');
  expect(h.session.pendingQueue().map(row => row.reference.state)).toEqual(['unavailable']);
  expect(h.session.currentResource()).toBe(anchor);
  expect(h.skipToIndex).not.toHaveBeenCalled();
  expect(h.play).not.toHaveBeenCalled();
  expect(trace).toHaveBeenCalledWith('autoplay pipeline', expect.objectContaining({
    trigger: 'prefetch', outcome: 'failed', explicit: true, countsTowardBudget: true, automaticFailures: 1,
  }));
});

it('recovers at natural end after a failed selection while the successor is preparing', async () => {
  const h = harness();
  h.add('second');
  let complete!: (result: ReturnType<typeof prepared>) => void;
  h.prepare.mockResolvedValueOnce(prepared('Annalisa - Different song'))
    .mockReturnValueOnce(new Promise(resolve => { complete = resolve; }));
  h.sample(library.localId, 2);
  h.controller.advance('b');
  await settle();
  h.end();
  expect(h.session.getSnapshot().continuationStatus?.state).toBe('waiting');
  expect(h.play).not.toHaveBeenCalled();
  complete(prepared());
  await settle();
  expect(h.skipToIndex).toHaveBeenCalledWith(1);
  expect(h.play).toHaveBeenCalledTimes(1);
  expect(h.session.queue()[1].reference?.occurrenceId).toBe('second');
  expect(reportBridgePlayback).not.toHaveBeenCalled();
});

it('lets an explicit retry resolve a new source for the same requested occurrence', async () => {
  const h = harness();
  h.prepare.mockResolvedValueOnce(prepared('Next song'));
  h.controller.advance('b');
  await settle();
  h.controller.advance('b');
  await settle();
  expect(h.prepare).toHaveBeenCalledTimes(2);
  expect(h.session.queue()[1].reference?.occurrenceId).toBe('b');
  expect(h.skipToIndex).toHaveBeenCalledTimes(1);
  expect(reportBridgePlayback).not.toHaveBeenCalled();
});

it('stops after three rejected automatic candidates and releases each unused session', async () => {
  const h = harness('Next song');
  for (const id of ['second', 'third', 'fourth']) h.add(id);
  h.sample(library.localId, 2);
  await settle();
  h.sample(library.localId, 3);
  h.controller.advance();
  h.end();
  await settle();
  expect(h.prepare).toHaveBeenCalledTimes(3);
  expect(h.session.pendingQueue().map(item => item.reference.occurrenceId)).toEqual(['fourth']);
  expect(cancelBridgeTrack).toHaveBeenCalledTimes(3);
  expect(h.addMediaItems).not.toHaveBeenCalled();
  expect(activateBridgeTrack).not.toHaveBeenCalled();
  expect(reportBridgePlayback).not.toHaveBeenCalled();
});

it('does not project the automatic fallback if Autoplay is disabled after a failed selection', async () => {
  const h = harness();
  h.add('second');
  let complete!: (result: ReturnType<typeof prepared>) => void;
  h.prepare.mockResolvedValueOnce(prepared('Annalisa - Different song'))
    .mockReturnValueOnce(new Promise(resolve => { complete = resolve; }));
  h.sample(library.localId, 2);
  h.controller.advance('b');
  await settle();
  expect(h.prepare).toHaveBeenCalledTimes(2);
  h.enabled.mockReturnValue(false);
  h.controller.disable();
  h.end();
  complete(prepared());
  await settle();
  expect(h.prepare.mock.calls[1][1].aborted).toBe(true);
  expect(h.addMediaItems).not.toHaveBeenCalled();
  expect(h.play).not.toHaveBeenCalled();
  expect(reportBridgePlayback).not.toHaveBeenCalled();
});

it.each(['album', 'playlist'] as const)('preserves the original %s order and segment', async contextType => {
  const h = harness();
  const tail = { ...anchor, song: { ...library, localId: 'local:song:srv:one:tail' } as Song };
  h.session.setQueue([anchor, tail]);
  const segment = { kind: 'user', contextId: 'collection', contextType } as const;
  h.session.setSegments(tagSegment([], 0, 2, segment));
  h.sample(library.localId, 2);
  expect(h.prepare).not.toHaveBeenCalled();
  h.session.setActive(1, tail);
  h.sample(tail.song.localId, 2);
  await settle();
  expect(h.session.queue().slice(0, 2)).toEqual([anchor, tail]);
  expect(h.session.segments()[0]).toEqual({ startIndex: 0, length: 2, source: segment });
  expect(h.session.queue()[2].reference?.occurrenceId).toBe('b');
  expect(h.skipToIndex).not.toHaveBeenCalled();
});

it('recovers to the second candidate after native end and a late rejection of the first', async () => {
  const h = harness();
  h.add('second');
  let rejectFirst!: (result: ReturnType<typeof prepared>) => void;
  h.prepare.mockReturnValueOnce(new Promise(resolve => { rejectFirst = resolve; }));
  h.sample(library.localId, 2);
  h.end();
  expect(h.session.getSnapshot().continuationStatus?.state).toBe('waiting');
  rejectFirst(prepared('Next song'));
  await settle();
  expect(h.prepare).toHaveBeenCalledTimes(2);
  expect(h.session.queue()[1].reference?.occurrenceId).toBe('second');
  expect(h.skipToIndex).toHaveBeenCalledWith(1);
  expect(h.play).toHaveBeenCalledTimes(1);
});

it('preserves the queue while recovering from the current occurrence ending early', async () => {
  const h = harness();
  let complete!: (result: ReturnType<typeof prepared>) => void;
  h.prepare.mockReturnValueOnce(new Promise(resolve => { complete = resolve; }));
  h.sample(library.localId, 20);
  expect(h.controller.recoverEnd('older-occurrence')).toBe(false);
  expect(h.controller.recoverEnd(library.localId)).toBe(true);
  expect(h.session.queue()).toEqual([anchor]);
  expect(h.session.pendingQueue()[0].reference.occurrenceId).toBe('b');
  complete(prepared());
  await settle();
  expect(h.skipToIndex).toHaveBeenCalledWith(1);
  expect(h.play).toHaveBeenCalledTimes(1);
});

it.each(['pause', 'stop', 'disabled', 'new intent'])('does not restart from a late result after %s', async action => {
  const h = harness();
  h.sample(library.localId, 2);
  h.end();
  if (action === 'pause') h.session.setPlayOnHandoff(false);
  if (action === 'stop') h.controller.observe({ type: 'stateChange', buffering: false, playing: false, nativeStatus: 'idle' });
  if (action === 'disabled') h.enabled.mockReturnValue(false);
  if (action === 'new intent') h.session.beginPlaybackIntent();
  await settle();
  expect(h.addMediaItems).not.toHaveBeenCalled();
  expect(h.play).not.toHaveBeenCalled();
  expect(cancelBridgeTrack).toHaveBeenCalledWith(connection, 'b-session');
});

it('keeps the next Bridge slot unused until a retiring item has detached natively', async () => {
  const h = harness();
  const previous = { ...resource, song: { ...external, localId: 'local:song:ext:externalStreaming:previous' } as Song };
  h.session.setQueue([previous, anchor]);
  h.session.setActive(1, anchor);
  h.getActiveMediaItem.mockReturnValue({ mediaId: library.localId });
  h.getQueue.mockReturnValue([{ mediaId: previous.song.localId, url: '' }]);
  h.sample(library.localId, 2);
  await settle();
  expect(h.prepare).not.toHaveBeenCalled();
  h.getQueue.mockReturnValue([]);
  h.sample(library.localId, 3);
  await settle();
  expect(h.prepare).toHaveBeenCalledTimes(1);
});

it('bounds the wait when native playback has already ended', async () => {
  jest.useFakeTimers();
  try {
    const h = harness();
    h.prepare.mockReturnValueOnce(new Promise(() => {}));
    h.sample(library.localId, 2);
    h.end();
    await jest.advanceTimersByTimeAsync(120_000);
    expect(h.session.getSnapshot().continuationStatus?.state).toBe('unavailable');
    expect(h.prepare.mock.calls[0][1].aborted).toBe(true);
    expect(h.play).not.toHaveBeenCalled();
  } finally { jest.useRealTimers(); }
});

it('finishes activating audio already started by native playback when Autoplay is disabled', async () => {
  const h = harness();
  h.sample(library.localId, 2);
  await settle();
  h.getActiveMediaItem.mockReturnValue({ mediaId: external.localId });
  h.session.setActive(1, resource);
  h.enabled.mockReturnValue(false);
  h.controller.disable();
  h.sample(external.localId, 1);
  await settle();
  expect(activateBridgeTrack).toHaveBeenCalledTimes(1);
  expect(h.play).not.toHaveBeenCalled();
});

it('reconcileAfterResume activates a bridge track the engine is already playing', async () => {
  const h = harness();
  h.sample(library.localId, 2);
  await settle();
  expect(h.prepare).toHaveBeenCalledTimes(1);
  expect(h.addMediaItems).toHaveBeenCalledTimes(1);
  expect(activateBridgeTrack).not.toHaveBeenCalled();

  // Simula: il motore è passato a B mentre JS era sospeso (B produce audio).
  h.sample(external.localId, 1);
  h.getActiveMediaItem.mockReturnValue({ mediaId: external.localId });
  h.controller.reconcileAfterResume();
  await settle();

  expect(activateBridgeTrack).toHaveBeenCalledTimes(1);
  expect(activateBridgeTrack).toHaveBeenCalledWith(connection, 'b-session', 'b-selection', expect.anything());
});

it('reconcileAfterResume does nothing when the engine plays a different track', async () => {
  const h = harness();
  h.sample(library.localId, 2);
  await settle();
  expect(activateBridgeTrack).not.toHaveBeenCalled();

  h.getActiveMediaItem.mockReturnValue({ mediaId: 'other-track' });
  h.controller.reconcileAfterResume();

  expect(activateBridgeTrack).not.toHaveBeenCalled();
});

it('reconcileAfterResume does nothing when there is no queued slot', async () => {
  const h = harness();
  h.controller.reconcileAfterResume();
  expect(activateBridgeTrack).not.toHaveBeenCalled();
});
