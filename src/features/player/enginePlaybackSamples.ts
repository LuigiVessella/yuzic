import type { EngineEvent } from 'yuzic-engine';
import type { BackendEvent } from './backend';

// Android can emit ended just before its native retry of a truncated file.
// The latest advancing position normally trails a genuine end by one sample.
const END_TOLERANCE_SECONDS = 5;

/** Route only progress that the engine tagged with the occurrence it actually sampled. */
export function createEnginePlaybackSamples(emit: (event: BackendEvent) => void, recoverTrack?: (mediaId: string) => boolean) {
  let activeId: string | null = null;
  let position = 0;
  let duration = 0;
  let sequence = 0;
  /** Whether the active occurrence has produced a progress sample of its own. */
  let sampledCurrent = false;
  /** Whether an outgoing occurrence exists that a late `ended` could belong to. */
  let hadPreviousOccurrence = false;
  /** The engine's occurrence tag for the active track, when it sends one. */
  let activeOccurrence: number | null = null;
  const bridgeSample = (playing: boolean, fields: { listenedMs?: number; retired?: boolean } = {}) => {
    if (activeId?.startsWith('local:song:ext:externalStreaming:')) {
      emit({ type: 'bridgePlaybackSample', mediaId: activeId, playing, durationSeconds: duration, ...fields });
    }
  };
  const moveTo = (mediaId: string | null) => {
    if (mediaId === activeId) {
      // A same-id announcement that reaches here is a proven new occurrence —
      // the backend drops re-emissions with no progress between. Re-arm the
      // ended guard without retiring the bridge stretch: the outgoing figures
      // belong to the shadow's transition, and a second retirement would
      // flush the same listen twice.
      if (mediaId !== null) {
        hadPreviousOccurrence = true;
        sampledCurrent = false;
        position = 0;
        duration = 0;
      }
      return;
    }
    bridgeSample(false, { retired: true });
    hadPreviousOccurrence = hadPreviousOccurrence || activeId !== null;
    activeId = mediaId;
    position = 0;
    duration = 0;
    sampledCurrent = false;
  };
  return (event: EngineEvent) => {
    if (event.type === 'stateChange') {
      if (event.state !== 'playing') bridgeSample(false);
      emit({
        type: 'stateChange', buffering: event.state === 'buffering', playing: event.state === 'playing',
        ...(event.state === 'idle' || event.state === 'paused' ? { nativeStatus: event.state } : {}),
      });
      // When the engine tags the ended with the occurrence it finished, that
      // tag is the proof: accept it for the active occurrence even with no
      // sample yet, reject it for any other. Without the tag (an older engine)
      // fall back to the sampling guard: after a transition the new track must
      // have produced a sample of its own before a late ended can be attributed
      // to it, unless it is the session's first occurrence with no outgoing one.
      // The duration tolerance stays in both cases: a truncated file's early
      // ended is the engine's retry signal, not a natural end.
      if (event.state === 'ended' && activeId) {
        const attributable = event.occurrence !== undefined
          ? event.occurrence === activeOccurrence
          : sampledCurrent || !hadPreviousOccurrence;
        if (attributable && (!duration || duration - position <= END_TOLERANCE_SECONDS)) {
          emit({ type: 'queueEnded', mediaId: activeId });
        }
      }
    }
    if (event.type === 'trackChange') {
      const occurrence = event.occurrence;
      if (occurrence !== undefined && occurrence === activeOccurrence && event.id === activeId) {
        // A re-emission of the same occurrence is not a restart: the playhead
        // and the bridge stretch stand. The backend drops these before they
        // reach here when it can; this is the samples-level identity guard.
      } else {
        moveTo(event.id);
        activeOccurrence = occurrence ?? null;
      }
    }
    if (event.type !== 'progress' || !event.id || typeof event.playing !== 'boolean') return;
    if (event.sequence !== undefined) {
      if (event.sequence <= sequence) return;
      sequence = event.sequence;
      if (event.retired) {
        if (event.id === activeId) sampledCurrent = true;
        emit({ type: 'bridgePlaybackSample', mediaId: event.id, playing: false, retired: true,
          durationSeconds: event.progress.durationSec, listenedMs: event.listenedMs });
        return;
      }
      if (event.id !== activeId && recoverTrack?.(event.id)) moveTo(event.id);
    }
    if (event.id !== activeId) return;
    sampledCurrent = true;
    const { positionSec, durationSec } = event.progress;
    const advancing = event.playing && positionSec > position;
    position = positionSec;
    duration = durationSec;
    bridgeSample(advancing, event.listenedMs === undefined ? undefined : { listenedMs: event.listenedMs });
    emit({ type: 'positionSample', mediaId: event.id, positionSeconds: positionSec, durationSeconds: durationSec, playing: advancing });
  };
}
