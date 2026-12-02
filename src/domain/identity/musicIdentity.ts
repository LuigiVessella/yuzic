import type { Song } from '@/domain/entities/Song';
import type { ExternalIds } from './ExternalIds';
import { normalizeName, sharedCatalogueId } from './matching';

/** Descriptive identity only. Callers retain their own navigation and playback references. */
export interface MusicIdentity {
  key: string;
  kind: 'artist' | 'album' | 'song' | 'playlist';
  origin: string;
  ids?: ExternalIds;
  title: string;
  artist?: string;
  album?: string;
  durationSeconds?: number;
  version?: string;
  releaseType?: string;
}

const part = (value?: string) => normalizeName(value ?? '');
const VERSION = /\b(?:live|remix|mix|edit|acoustic|instrumental|karaoke|demo|cover|remaster(?:ed)?|reprise|mono|stereo|radio version|extended)\b/i;

export function recordingVersion(title: string) {
  // Edition suffixes are significant. Keep the whole qualifier, including DJ or venue.
  const qualifier = title.match(/(?:\s+[-–—]\s+|\s*[(\[])([^)\]]+)\s*[)\]]?$/)?.[1];
  return qualifier && VERSION.test(qualifier) ? qualifier.trim() : '';
}

export function songIdentity(song: Song): MusicIdentity {
  return {
    key: song.localId,
    kind: 'song',
    origin: song.provenance.origin === 'server' ? 'library' : song.provenance.providerId,
    ids: song.externalIds,
    title: song.title,
    artist: song.artist.name,
    album: song.album.title,
    durationSeconds: song.contentKind === 'preview' && song.durationSeconds <= 30 ? undefined : song.durationSeconds,
  };
}

function same(a?: string, b?: string): boolean {
  return Boolean(a && b && a.trim() && b.trim() && part(a) === part(b));
}

function conflicts(a?: string, b?: string): boolean {
  return Boolean(a && b && !same(a, b));
}

export function musicMatch(a: MusicIdentity, b: MusicIdentity): 'exact' | 'corroborated' | null {
  if (a.kind !== b.kind) return null;
  if (a.key === b.key) return 'exact';
  if (a.kind === 'playlist') return null;
  const left = a.ids ?? {};
  const right = b.ids ?? {};
  if (a.kind === 'album' && (left.mbidType !== right.mbidType) && (left.mbid || right.mbid)) {
    // A release group is a browse target, and may represent several different releases.
    if (left.mbid && right.mbid) return null;
  }
  if (conflicts(left.mbid, right.mbid)) return null;

  const sameMbid = same(left.mbid, right.mbid) &&
    (a.kind !== 'album' || Boolean(left.mbidType && left.mbidType === right.mbidType));
  const sameCatalogueId = sharedCatalogueId(left, right);
  if (a.kind === 'artist') return sameMbid || sameCatalogueId ? 'exact' : null;

  const sameCredit = same(a.artist, b.artist);
  const sameTitle = same(a.title, b.title);
  if (a.kind === 'album') {
    if (conflicts(a.releaseType, b.releaseType)) return null;
    return sameMbid || sameCatalogueId || (same(left.upc, right.upc) && sameTitle && sameCredit) ? 'exact' : null;
  }

  if (conflicts(left.isrc, right.isrc) || part(a.version || recordingVersion(a.title)) !== part(b.version || recordingVersion(b.title))) return null;
  const haveDurations = Boolean(a.durationSeconds && b.durationSeconds);
  if (haveDurations && Math.abs(a.durationSeconds! - b.durationSeconds!) > 5) return null;
  if (sameMbid || sameCatalogueId) return 'exact';
  if (!sameTitle || !sameCredit) return null;
  if (same(left.isrc, right.isrc) && (haveDurations || same(a.album, b.album))) return 'corroborated';
  return a.origin !== b.origin && haveDurations && same(a.album, b.album) ? 'corroborated' : null;
}
