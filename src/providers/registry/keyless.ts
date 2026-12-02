/**
 * The integrations that need nothing injected to be usable.
 *
 * Keyless public APIs: no client, no credentials, no server URL, so they can
 * be handed to the broker as declarations rather than built per call.
 *
 * These are every provider the broker serves today. The jobs a credentialed
 * integration does — scrobbling, downloading, AudioMuse's queue fill and
 * playlists — are owned by the features that do them (`features/playback`,
 * `features/downloaders`, `features/playlist/generateSimilarPlaylist`), not by a capability, because
 * each has exactly one provider and behaviour a shared contract would have to
 * invent. See the note at the top of `contracts/Capabilities.ts`.
 */
import type { Provider } from '../contracts/Provider';
import type { ExternalIds } from '@/domain/identity/ExternalIds';
import { deezerProvider } from './deezer';
import { musicbrainzProvider } from './musicbrainz';
import { lastfmProvider } from './lastfm';

export const KEYLESS_INTEGRATIONS: readonly Provider[] = [
  deezerProvider,
  musicbrainzProvider,
  lastfmProvider,
];

/** Short-lived discovery cache covers MusicBrainz core identity metadata. */
export const mayCacheSearchMetadata = (providerId: string): boolean => providerId === musicbrainzProvider.id;

/** Older search-history entries can reconstruct the id in their known catalogue namespace. */
export function searchRecordingIds(providerId?: string, id?: string, externalIds?: ExternalIds): ExternalIds {
  return {
    mbid: externalIds?.mbid,
    isrc: externalIds?.isrc,
    deezerId: externalIds?.deezerId ?? (providerId === deezerProvider.id ? id : undefined),
  };
}
