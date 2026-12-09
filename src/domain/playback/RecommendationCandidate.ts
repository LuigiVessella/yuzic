import type { ExternalIds } from '@/domain/identity/ExternalIds';
import type { LocalId } from '@/domain/identity/LocalId';
import type { CoverSource } from '@/domain/entities/Cover';

/** A musical recommendation before any decision about where to play it. */
export interface RecommendationCandidate {
  recordingIds: ExternalIds;
  releaseIdentity?: { mbid: string; mbidType: 'release' | 'release-group' };
  title: string;
  artist: string;
  artistMbids?: readonly string[];
  album?: string;
  cover?: CoverSource;
  artworkRelease?: { mbid: string; mbidType: 'release' | 'release-group'; archiveFront?: true };
  durationSeconds?: number;
  version?: string;
  provider: string;
  rank: number;
  score?: number;
  libraryMatch?: LocalId;
  metadataTags?: readonly { name: string; count: number; scope: 'recording' | 'release_group' | 'artist' }[];
  contextEvidence?: {
    tags: readonly string[];
    operator: 'AND' | 'OR';
    votes?: number;
    popularity?: number;
    source?: string;
    relevance?: number;
  };
}
