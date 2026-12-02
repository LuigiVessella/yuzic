import { getSimilarRecordings } from '@/providers/integration/listenbrainz/recommendations/getSimilarRecordings';
import { getArtistRadio } from '@/providers/integration/listenbrainz/recommendations/getArtistRadio';
import type { Song } from '@/domain/entities/Song';
import type { AutoplayTrace } from '@/features/diagnostics/autoplay';
import type { SourceUseId } from './sources';
import { resolveMusicIdentity, type MusicIdentityLookupConfig } from './musicIdentityResolver';

export const RECORDING_AFFINITY_SOURCE = 'listenbrainz';
export const ARTIST_AFFINITY_SOURCE = 'listenbrainz-artist-radio';
export const RECORDING_AFFINITY_USE: SourceUseId = 'listenbrainz.songRadio';
export const CATALOGUE_AFFINITY_SOURCE = 'deezer';
export const ACOUSTIC_AFFINITY_SOURCE = 'audiomuse';
export const readRecordingAffinity = getSimilarRecordings;

export async function resolveRecordingAffinitySeed(song: Song, signal: AbortSignal, trace?: AutoplayTrace, listenBrainz?: MusicIdentityLookupConfig) {
  const resolved = await resolveMusicIdentity(song, signal, trace, listenBrainz);
  if (resolved?.recordingMbid) return resolved.recordingMbid;
  trace?.('recording-identity', { outcome: resolved ? 'artist-only' : 'insufficient-evidence' });
  return null;
}

export async function readArtistAffinity(song: Song, signal: AbortSignal, trace?: AutoplayTrace, listenBrainz?: MusicIdentityLookupConfig) {
  const artist = song.artist.name.trim();
  if (!artist || signal.aborted) return [];
  const resolved = await resolveMusicIdentity(song, signal, trace, listenBrainz);
  const id = song.artist.externalIds.mbid || resolved?.artistMbid;
  if (signal.aborted) return [];
  if (id) trace?.('artist-identity', { outcome: 'resolved' });
  else trace?.('discovery-limited', { reason: 'identity-unresolved' });
  return id ? getArtistRadio({ id, title: song.title }, signal, trace) : [];
}
