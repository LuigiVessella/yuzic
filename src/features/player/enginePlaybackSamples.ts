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
  const bridgeSample = (playing: boolean, fields: { listenedMs?: number; retired?: boolean } = {}) => {
    if (activeId?.startsWith('local:song:ext:externalStreaming:')) {
      emit({ type: 'bridgePlaybackSample', mediaId: activeId, playing, durationSeconds: duration, ...fields });
    }
  };
  const moveTo = (mediaId: string | null) => {
    if (mediaId === activeId) return;
    bridgeSample(false, { retired: true });
    activeId = mediaId;
    position = 0;
    duration = 0;
  };
  return (event: EngineEvent) => {
    if (event.type === 'stateChange') {
      if (event.state !== 'playing') bridgeSample(false);
      emit({
        type: 'stateChange', buffering: event.state === 'buffering', playing: event.state === 'playing',
        ...(event.state === 'idle' || event.state === 'paused' ? { nativeStatus: event.state } : {}),
      });
      if (event.state === 'ended' && activeId && (!duration || duration - position <= END_TOLERANCE_SECONDS)) {
        emit({ type: 'queueEnded', mediaId: activeId });
      }
    }
    if (event.type === 'trackChange') moveTo(event.id);
    if (event.type !== 'progress' || !event.id || typeof event.playing !== 'boolean') return;
    if (event.sequence !== undefined) {
      if (event.sequence <= sequence) return;
      sequence = event.sequence;
      if (event.retired) {
        emit({ type: 'bridgePlaybackSample', mediaId: event.id, playing: false, retired: true,
          durationSeconds: event.progress.durationSec, listenedMs: event.listenedMs });
        return;
      }
      if (event.id !== activeId && recoverTrack?.(event.id)) moveTo(event.id);
    }
    if (event.id !== activeId) return;
    const { positionSec, durationSec } = event.progress;
    const advancing = event.playing && positionSec > position;
    position = positionSec;
    duration = durationSec;
    bridgeSample(advancing, event.listenedMs === undefined ? undefined : { listenedMs: event.listenedMs });
    emit({ type: 'positionSample', mediaId: event.id, positionSeconds: positionSec, durationSeconds: durationSec, playing: advancing });
  };
}
