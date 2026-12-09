import type { Song } from '@/domain/entities/Song';
import { artistCoverSubject, missingCover } from '@/domain/entities/Cover';
import { makeLocalId } from '@/domain/identity/LocalId';
import { integrationProvenance } from '@/domain/identity/Provenance';
import type { RecommendationCandidate } from '@/domain/playback/RecommendationCandidate';

export function candidateSong(candidate: RecommendationCandidate, provider = candidate.provider): Song | null {
  const id = candidate.recordingIds.mbid;
  if (!id) return null;
  const origin = integrationProvenance(provider);
  const artistId = candidate.artistMbids?.[0] ?? '';
  const externalIds = artistId ? { mbid: artistId } : {};
  const artistCover = missingCover(artistCoverSubject(candidate.artist, externalIds));
  const release = candidate.artworkRelease;
  const cover = candidate.cover && (candidate.cover.kind !== 'none' || candidate.cover.subject) ? candidate.cover : missingCover(release
    ? { kind: 'album', title: candidate.album ?? '', artistName: candidate.artist, exact: true, ...release }
    : { kind: 'recording', mbid: id, artistName: candidate.artist, albumTitle: candidate.album });
  const releaseIdentity = candidate.releaseIdentity;
  return {
    localId: makeLocalId('song', origin, id), nativeId: id, provenance: origin, externalIds: candidate.recordingIds,
    title: candidate.title,
    artist: { localId: makeLocalId('artist', origin, artistId), nativeId: artistId, externalIds, name: candidate.artist, cover: artistCover },
    album: { localId: makeLocalId('album', origin, releaseIdentity?.mbid ?? ''), nativeId: releaseIdentity?.mbid ?? '',
      externalIds: releaseIdentity ?? {}, title: candidate.album ?? '', cover },
    cover, durationSeconds: candidate.durationSeconds ?? 0, contentKind: 'song', genres: [],
  };
}
