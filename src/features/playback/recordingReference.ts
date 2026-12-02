import type { Song } from '@/domain/entities/Song';
import { songIdentity, type MusicIdentity } from '@/domain/identity/musicIdentity';
import type { LocalId } from '@/domain/identity/LocalId';

/** Musical and occurrence identity stay valid after the audio session expires. */
export interface RecordingReference {
  occurrenceId: string;
  context: 'single' | 'discovery' | 'autoplay';
  recording: MusicIdentity;
  libraryId?: LocalId;
  state: 'unresolved' | 'ready' | 'unavailable';
}

/** A real queue occurrence whose resource has not been handed to the native engine. */
export type PendingRecording = { song: Song; reference: RecordingReference; contextId: string };

export function recordingReference(
  song: Song,
  occurrenceId: string,
  context: RecordingReference['context'],
  state: RecordingReference['state'],
): RecordingReference {
  return {
    occurrenceId,
    context,
    recording: songIdentity(song),
    libraryId: song.provenance.origin === 'server' ? song.localId : undefined,
    state,
  };
}
