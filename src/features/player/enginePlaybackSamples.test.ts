import { createEnginePlaybackSamples } from './enginePlaybackSamples';

it('rejects missing or stale native IDs and uses native playing evidence', () => {
  const emit = jest.fn();
  const sample = createEnginePlaybackSamples(emit);
  const id = 'local:song:ext:externalStreaming:occurrence-2';
  sample({ type: 'trackChange', id, index: 1 });
  const progress = { positionSec: 10, durationSec: 200, bufferedSec: 20 };
  sample({ type: 'progress', progress });
  sample({ type: 'progress', id: 'occurrence-1', playing: true, progress });
  expect(emit).not.toHaveBeenCalled();
  sample({ type: 'progress', id, playing: true, progress });
  expect(emit).toHaveBeenCalledWith({ type: 'bridgePlaybackSample', mediaId: id, playing: true, durationSeconds: 200 });
  expect(emit).toHaveBeenCalledWith({ type: 'positionSample', mediaId: id, playing: true, positionSeconds: 10, durationSeconds: 200 });
});

it('ignores early native endings while allowing an exhausted track to continue', () => {
  const emit = jest.fn();
  const sample = createEnginePlaybackSamples(emit);
  sample({ type: 'trackChange', id: 'track', index: 0 });
  sample({ type: 'progress', id: 'track', playing: true, progress: { positionSec: 70, durationSec: 200, bufferedSec: 70 } });
  sample({ type: 'stateChange', state: 'ended' });
  expect(emit.mock.calls.some(([event]) => event.type === 'queueEnded')).toBe(false);
  sample({ type: 'progress', id: 'track', playing: true, progress: { positionSec: 199, durationSec: 200, bufferedSec: 200 } });
  sample({ type: 'stateChange', state: 'ended' });
  expect(emit).toHaveBeenCalledWith({ type: 'queueEnded', mediaId: 'track' });
});

it('recovers the current tagged occurrence after service reattachment and ignores older native samples', () => {
  const emit = jest.fn();
  const old = 'local:song:ext:externalStreaming:a';
  const next = 'local:song:ext:externalStreaming:b';
  const recover = jest.fn((id: string) => id === next);
  const sample = createEnginePlaybackSamples(emit, recover);
  sample({ type: 'trackChange', id: old, index: 0 });
  const progress = { positionSec: 60, durationSec: 200, bufferedSec: 80 };
  sample({ type: 'progress', id: next, playing: true, sequence: 39, listenedMs: 21_000, progress });
  sample({ type: 'progress', id: old, playing: true, sequence: 38, listenedMs: 55_000, progress });
  expect(recover.mock.calls).toEqual([[next]]);
  expect(emit.mock.calls.map(([event]) => event)).toEqual([
    { type: 'bridgePlaybackSample', mediaId: old, playing: false, retired: true, durationSeconds: 0 },
    { type: 'bridgePlaybackSample', mediaId: next, playing: true, durationSeconds: 200, listenedMs: 21_000 },
    { type: 'positionSample', mediaId: next, positionSeconds: 60, durationSeconds: 200, playing: true },
  ]);
});

it('reports cumulative time independently of seek and buffering and flushes at natural end', () => {
  const emit = jest.fn();
  const sample = createEnginePlaybackSamples(emit);
  const id = 'local:song:ext:externalStreaming:replay';
  sample({ type: 'trackChange', id, index: 0 });
  const progress = (positionSec: number, sequence: number, playing: boolean, listenedMs: number) =>
    sample({ type: 'progress', id, playing, sequence, listenedMs, progress: { positionSec, durationSec: 200, bufferedSec: 200 } });
  progress(3, 1, true, 3_000);
  progress(100, 2, false, 3_000);
  sample({ type: 'stateChange', state: 'buffering' });
  progress(90, 3, false, 3_000);
  sample({ type: 'stateChange', state: 'paused' });
  progress(199, 4, true, 4_000);
  sample({ type: 'stateChange', state: 'ended' });
  progress(200, 5, false, 5_000);
  expect(emit.mock.calls.filter(([event]) => event.listenedMs !== undefined).map(([event]) => event.listenedMs))
    .toEqual([3_000, 3_000, 3_000, 4_000, 5_000]);
  expect(emit).toHaveBeenCalledWith({ type: 'queueEnded', mediaId: id });
});

/**
 * 6B second increment — occurrence-safe ended.
 *
 * `stateChange` carries no occurrence id (engine 1.3.2 contract), so an
 * `ended` arriving after a transition can belong to the track being left.
 * Attributing it to the track now active ends a song that just started and
 * starts a continuation over music that is playing.
 */
it('does not end the new occurrence when a late ended belongs to the outgoing one', () => {
  const emit = jest.fn();
  const sample = createEnginePlaybackSamples(emit);
  sample({ type: 'trackChange', id: 'a', index: 0 });
  sample({ type: 'progress', id: 'a', playing: true, sequence: 1, progress: { positionSec: 199, durationSec: 200, bufferedSec: 200 } });
  sample({ type: 'trackChange', id: 'b', index: 1 });
  sample({ type: 'stateChange', state: 'ended' });
  expect(emit.mock.calls.some(([event]) => event.type === 'queueEnded')).toBe(false);
  // The new occurrence ends for real once it has produced its own evidence.
  sample({ type: 'progress', id: 'b', playing: true, sequence: 2, progress: { positionSec: 200, durationSec: 200, bufferedSec: 200 } });
  sample({ type: 'stateChange', state: 'ended' });
  expect(emit).toHaveBeenCalledWith({ type: 'queueEnded', mediaId: 'b' });
});

it('treats a same-id restart as a new occurrence the previous ended cannot end', () => {
  const emit = jest.fn();
  const sample = createEnginePlaybackSamples(emit);
  sample({ type: 'trackChange', id: 'a', index: 0 });
  sample({ type: 'progress', id: 'a', playing: true, sequence: 1, progress: { positionSec: 199, durationSec: 200, bufferedSec: 200 } });
  // Repeat one: progress flowed between the announcements, so the backend
  // forwards this as a real restart rather than a re-emission.
  sample({ type: 'trackChange', id: 'a', index: 0 });
  sample({ type: 'stateChange', state: 'ended' });
  expect(emit.mock.calls.some(([event]) => event.type === 'queueEnded')).toBe(false);
  sample({ type: 'progress', id: 'a', playing: true, sequence: 2, progress: { positionSec: 200, durationSec: 200, bufferedSec: 200 } });
  sample({ type: 'stateChange', state: 'ended' });
  expect(emit).toHaveBeenCalledWith({ type: 'queueEnded', mediaId: 'a' });
});

/**
 * 6B third increment — native occurrence identity.
 *
 * When the engine tags events with the occurrence they belong to, attribution
 * is exact: no heuristic, no sampling window, and a repeat-one restart is a
 * different occurrence of the same id. Events without the tag keep the
 * second increment's fallback.
 */
it('accepts an ended carrying the current occurrence even with zero samples of it', () => {
  const emit = jest.fn();
  const sample = createEnginePlaybackSamples(emit);
  sample({ type: 'trackChange', id: 'a', index: 0, occurrence: 1 });
  sample({ type: 'progress', id: 'a', playing: true, sequence: 1, progress: { positionSec: 50, durationSec: 100, bufferedSec: 60 } });
  sample({ type: 'trackChange', id: 'b', index: 1, occurrence: 2 });
  // No progress for b yet: the occurrence tag is the proof, not a sample.
  sample({ type: 'stateChange', state: 'ended', occurrence: 2 });
  expect(emit).toHaveBeenCalledWith({ type: 'queueEnded', mediaId: 'b' });
});

it('rejects an ended carrying a superseded occurrence even after the new one sampled near its end', () => {
  const emit = jest.fn();
  const sample = createEnginePlaybackSamples(emit);
  sample({ type: 'trackChange', id: 'a', index: 0, occurrence: 1 });
  // Repeat one: a new occurrence of the same id.
  sample({ type: 'trackChange', id: 'a', index: 0, occurrence: 2 });
  sample({ type: 'progress', id: 'a', playing: true, sequence: 1, progress: { positionSec: 99, durationSec: 100, bufferedSec: 100 } });
  sample({ type: 'stateChange', state: 'ended', occurrence: 1 });
  expect(emit.mock.calls.some(([event]) => event.type === 'queueEnded')).toBe(false);
  sample({ type: 'stateChange', state: 'ended', occurrence: 2 });
  expect(emit).toHaveBeenCalledWith({ type: 'queueEnded', mediaId: 'a' });
});

it('does not reset the playhead when a track change re-announces the same occurrence', () => {
  const emit = jest.fn();
  const sample = createEnginePlaybackSamples(emit);
  const id = 'local:song:ext:externalStreaming:occ';
  sample({ type: 'trackChange', id, index: 0, occurrence: 1 });
  sample({ type: 'progress', id, playing: true, sequence: 1, progress: { positionSec: 50, durationSec: 100, bufferedSec: 60 } });
  // A re-emission of the same occurrence is not a restart: the playhead stands.
  sample({ type: 'trackChange', id, index: 0, occurrence: 1 });
  sample({ type: 'progress', id, playing: true, sequence: 2, progress: { positionSec: 40, durationSec: 100, bufferedSec: 60 } });
  const last = emit.mock.calls.filter(([event]) => event.type === 'bridgePlaybackSample').at(-1)?.[0];
  expect(last).toMatchObject({ type: 'bridgePlaybackSample', mediaId: id, playing: false });
});

it('delivers buffered terminal evidence without restoring the previous active occurrence', () => {
  const emit = jest.fn();
  const old = 'local:song:ext:externalStreaming:a';
  const next = 'local:song:ext:externalStreaming:b';
  const recover = jest.fn(() => true);
  const sample = createEnginePlaybackSamples(emit, recover);
  sample({ type: 'trackChange', id: next, index: 1 });
  const progress = { positionSec: 60, durationSec: 200, bufferedSec: 80 };
  sample({ type: 'progress', id: old, playing: false, retired: true, sequence: 38, listenedMs: 55_000, progress });
  sample({ type: 'progress', id: next, playing: true, sequence: 39, listenedMs: 21_000, progress });
  expect(recover).not.toHaveBeenCalled();
  expect(emit.mock.calls.map(([event]) => [event.type, event.mediaId, event.listenedMs])).toEqual([
    ['bridgePlaybackSample', old, 55_000], ['bridgePlaybackSample', next, 21_000], ['positionSample', next, undefined],
  ]);
});
