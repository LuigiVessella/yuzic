import type { Song } from '@/domain/entities/Song';
import { makeLocalId } from '@/domain/identity/LocalId';
import { integrationProvenance } from '@/domain/identity/Provenance';
import {
  BridgeError, bridgeHeaders, cancelBridgeTrack, startBridgeTrack, waitForBridgeAudio,
  type BridgeListenBrainzMode,
} from '@/providers/integration/externalStreaming/client';
import type { PlayableResource } from '@/features/playback/playableResource';
import { log } from '@/features/diagnostics/log';
import { bridgeEvidenceFields, bridgeSourceEvidence } from './bridgeSourceEvidence';

type Connection = Parameters<typeof startBridgeTrack>[0];
const provenance = integrationProvenance('externalStreaming');

function newOccurrenceId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // The ID names an occurrence. The Bearer token is its authorization.
  const randomness = Array.from({ length: 4 }, () => Math.floor(Math.random() * 0x100000000).toString(36)).join('-');
  return `${Date.now().toString(36)}-${randomness}`;
}

/** Prepare audio without touching the playback queue or starting listen reporting. */
export async function prepareBridgeRecording(
  song: Song,
  connection: Connection,
  signal: AbortSignal,
  enqueue: (create: () => Promise<string>) => Promise<string>,
  onProgress: (progress: number | null) => void,
  options: { listenBrainzMode: BridgeListenBrainzMode; activationMode?: 'onAudio' | 'explicit' },
) {
  const occurrenceId = newOccurrenceId();
  const duration = song.durationSeconds > 0 && (song.contentKind !== 'preview' || song.durationSeconds > 30)
    ? song.durationSeconds : undefined;
  const assertCurrent = () => { if (signal.aborted) throw new BridgeError('CANCELLED'); };
  let postedAt = performance.now();
  const sessionId = await enqueue(() => {
    assertCurrent();
    postedAt = performance.now();
    return startBridgeTrack(connection, {
      title: song.title,
      artist: song.artist.name,
      album: song.album.title || undefined,
      durationMs: duration ? Math.round(duration * 1000) : undefined,
      occurrenceId,
      activationMode: options.activationMode ?? 'onAudio',
      listenBrainzMode: options.listenBrainzMode,
    });
  });
  try {
    assertCurrent();
    const ready = await waitForBridgeAudio(connection, sessionId, signal, onProgress);
    assertCurrent();
    const readyAt = performance.now();
    const compatibility = bridgeSourceEvidence(song, ready.selectedSource);
    log.integration.info('bridge audio ready', { postToReadyMs: Math.round(readyAt - postedAt), explicit: options.activationMode === 'explicit' });
    log.integration.info('bridge source evidence', {
      ...bridgeEvidenceFields(compatibility, ready.selectedSource),
      requestedDurationMs: duration ? Math.round(duration * 1000) : undefined,
      selectedDurationMs: ready.selectedSource?.durationMs,
    });
    if (options.activationMode === 'explicit' && (ready.retiring || ready.active)) {
      throw new BridgeError('INVALID_RESPONSE');
    }
    const resource: PlayableResource = {
      streamUrl: ready.url,
      headers: bridgeHeaders(connection),
      bridgeReplay: compatibility.outcome === 'compatible' ? song : undefined,
      song: {
        ...song, provenance, contentKind: 'externalStream',
        durationSeconds: ready.selectedSource?.durationMs ? ready.selectedSource.durationMs / 1000 : duration ?? 0,
        // A catalogue ID on the request is not an ID confirmed by the selected audio.
        externalIds: {}, streamId: undefined, nativeId: sessionId, localId: makeLocalId('song', provenance, occurrenceId),
      },
    };
    return { sessionId, occurrenceId, resource, ready, readyAt, compatibility };
  } catch (error) {
    void cancelBridgeTrack(connection, sessionId).catch(() => {});
    throw error;
  }
}
