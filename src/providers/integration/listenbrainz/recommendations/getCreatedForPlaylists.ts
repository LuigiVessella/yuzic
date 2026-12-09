import { fetchWithTimeout } from '@/providers/http/fetchWithTimeout';
import type { Song } from '@/domain/entities/Song';
import { albumCoverSubject, artistCoverSubject, missingCover, type CoverSource } from '@/domain/entities/Cover';
import { makeLocalId } from '@/domain/identity/LocalId';
import { integrationProvenance } from '@/domain/identity/Provenance';
import { reportRecommendation } from '@/features/diagnostics/recommendations';

const BASE_URL = 'https://api.listenbrainz.org/1';
const PROVENANCE = integrationProvenance('musicbrainz');

/** The three periodic mixes troi-bot generates for a user. Anything else
 * ListenBrainz might create-for (a one-off, a different bot) is ignored —
 * this shelf mirrors the LOCKED set, not "whatever comes back". */
const CREATED_FOR_MIX_TYPES = ['daily-jams', 'weekly-jams', 'weekly-exploration'] as const;

export type CreatedForMixType = (typeof CREATED_FOR_MIX_TYPES)[number];

type LBCreatedForMix = {
  mixType: CreatedForMixType;
  title: string;
  playlistMbid: string;
  tracks: Song[];
};

type JspfTrack = {
  title?: string;
  creator?: string;
  album?: string;
  identifier?: string | string[];
  duration?: number;
  extension?: {
    'https://musicbrainz.org/doc/jspf#track'?: {
      additional_metadata?: {
        /** The credited artists, lead first; `creator` is them joined into one line. */
        artists?: { artist_mbid?: string }[];
        /** The release ListenBrainz found front art for on Cover Art Archive. */
        caa_release_mbid?: string;
      };
    };
  };
};

type JspfPlaylist = {
  title?: string;
  creator?: string;
  track?: JspfTrack[];
  identifier?: string;
  extension?: {
    'https://musicbrainz.org/doc/jspf#playlist'?: {
      additional_metadata?: {
        algorithm_metadata?: {
          source_patch?: string;
        };
      };
    };
  };
};

type CreatedForResponse = {
  playlists?: { playlist: JspfPlaylist }[];
};

type PlaylistResponse = {
  playlist?: JspfPlaylist;
};

function extractMbidFromIdentifier(identifier?: string | string[]): string | null {
  for (const value of Array.isArray(identifier) ? identifier : [identifier]) {
    if (typeof value !== 'string') continue;
    const match = /^(?:https?:\/\/musicbrainz\.org\/recording\/)?([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(value.trim());
    if (match) return match[1].toLowerCase();
  }
  return null;
}

function playlistMbidFromIdentifier(identifier?: string): string | null {
  if (typeof identifier !== 'string' || !identifier) return null;
  const parts = identifier.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? null;
}

function mapTrack(track: JspfTrack): Song | null {
  if (!track || typeof track.title !== 'string' || !track.title ||
    typeof track.creator !== 'string' || !track.creator) return null;
  const mbid = extractMbidFromIdentifier(track.identifier);
  // Falls back to a synthetic "creator:title" id when the JSPF entry carries
  // no MusicBrainz recording identifier — same fallback the pre-rewrite
  // shape used, so a track missing an mbid still gets a stable, distinct id
  // rather than colliding with every other id-less track.
  const nativeId = mbid ?? `${track.creator}:${track.title}`;
  const metadata = track.extension?.['https://musicbrainz.org/doc/jspf#track']?.additional_metadata;
  const releaseMbid = metadata?.caa_release_mbid;
  const leadMbid = metadata?.artists?.[0]?.artist_mbid;
  const albumIds = releaseMbid ? { mbid: releaseMbid, mbidType: 'release' as const } : {};
  // ListenBrainz names the release it has Cover Art Archive art for, so that
  // is this track's own picture; a track without one is a gap for the backups.
  const albumCover: CoverSource = releaseMbid
    ? { kind: 'coverartarchive', mbid: releaseMbid, mbidType: 'release' }
    : missingCover(albumCoverSubject(track.album, track.creator, albumIds));
  return {
    localId: makeLocalId('song', PROVENANCE, nativeId),
    nativeId,
    provenance: PROVENANCE,
    externalIds: mbid ? { mbid } : {},
    title: track.title,
    artist: {
      localId: makeLocalId('artist', PROVENANCE, leadMbid ?? `unresolved:${nativeId}`),
      nativeId: leadMbid ?? '',
      externalIds: leadMbid ? { mbid: leadMbid } : {},
      name: track.creator,
      cover: missingCover(artistCoverSubject(track.creator, leadMbid ? { mbid: leadMbid } : {})),
    },
    album: {
      localId: makeLocalId('album', PROVENANCE, releaseMbid ?? `unresolved:${nativeId}`),
      // Same — JSPF names the album, not its id.
      nativeId: '',
      externalIds: albumIds,
      title: track.album ?? '',
      cover: albumCover,
    },
    cover: albumCover,
    durationSeconds: track.duration ? Math.round(track.duration / 1000) : 0,
    contentKind: 'song',
    genres: [],
  };
}

/**
 * Fetches one createdfor playlist's full track listing.
 *
 * The created-for playlists are public and fetched without a token.
 */
async function fetchPlaylistTracks(playlistMbid: string, signal?: AbortSignal): Promise<Song[] | 'rate-limited'> {
  const res = await fetchWithTimeout(`${BASE_URL}/playlist/${encodeURIComponent(playlistMbid)}`, {
    headers: { 'Content-Type': 'application/json' },
    signal,
  });
  if (res.status === 204 || res.status === 404) {
    reportRecommendation('listenbrainz', 'jams', 'no-candidates');
    return [];
  }
  if (!res.ok) {
    reportRecommendation('listenbrainz', 'jams', res.status === 429 ? 'rate-limit' : 'http-error', res.status);
    return res.status === 429 ? 'rate-limited' : [];
  }
  const data = (await res.json()) as PlaylistResponse;
  const tracks = data?.playlist?.track;
  if (!Array.isArray(tracks)) {
    reportRecommendation('listenbrainz', 'jams', 'invalid-response');
    return [];
  }
  const mapped: Song[] = [];
  const seen = new Set<string>();
  for (const track of tracks) {
    const song = mapTrack(track);
    if (!song || (song.externalIds.mbid && seen.has(song.externalIds.mbid))) continue;
    if (song.externalIds.mbid) seen.add(song.externalIds.mbid);
    mapped.push(song);
  }
  if (!mapped.length) reportRecommendation('listenbrainz', 'jams', 'no-candidates');
  return mapped;
}

function identifyMix(playlist: JspfPlaylist, username: string): CreatedForMixType | undefined {
  const sourcePatch = playlist.extension?.['https://musicbrainz.org/doc/jspf#playlist']
    ?.additional_metadata?.algorithm_metadata?.source_patch;
  const known = CREATED_FOR_MIX_TYPES.find(type => type === sourcePatch);
  if (known || sourcePatch != null) return known;
  if (playlist.creator !== 'troi-bot' && playlist.creator !== 'listenbrainz') return undefined;
  const match = /^(Daily Jams|Weekly Jams|Weekly Exploration) for ([^,]+), (?:week of )?\d{4}-\d{2}-\d{2}(?: [A-Z][a-z]{2})?$/.exec(playlist.title ?? '');
  if (match?.[2].toLowerCase() !== username.toLowerCase()) return undefined;
  return CREATED_FOR_MIX_TYPES.find(type => type === match[1].toLowerCase().replaceAll(' ', '-'));
}

/**
 * ListenBrainz's periodic "created for you" mixes — Daily Jams, Weekly Jams,
 * Weekly Exploration — built by troi-bot, not by anything in this app. This
 * fetches the metadata list, keeps only the three known mix types (matched by
 * `source_patch` in the JSPF algorithm metadata, falling back to the title
 * when that's missing), and fills each one in with its tracks.
 *
 * Public — no auth required — but needs a username to fetch for. Returns []
 * rather than throwing on any failure, missing username, or empty response:
 * this is a Home shelf, not a critical path, and an empty array is what
 * makes the shelf hide itself.
 */
export async function getCreatedForPlaylists(username?: string | null, signal?: AbortSignal): Promise<LBCreatedForMix[]> {
  if (signal?.aborted) return [];
  if (!username) {
    reportRecommendation('listenbrainz', 'jams', 'not-configured');
    return [];
  }

  try {
    const res = await fetchWithTimeout(
      `${BASE_URL}/user/${encodeURIComponent(username)}/playlists/createdfor`,
      { headers: { 'Content-Type': 'application/json' }, signal }
    );
    if (res.status === 204 || res.status === 404) {
      reportRecommendation('listenbrainz', 'jams', 'no-generated-mixes');
      return [];
    }
    if (!res.ok) {
      reportRecommendation('listenbrainz', 'jams', res.status === 429 ? 'rate-limit' : 'http-error', res.status);
      return [];
    }
    const data = (await res.json()) as CreatedForResponse;
    const stubs = data?.playlists;
    if (!Array.isArray(stubs)) {
      reportRecommendation('listenbrainz', 'jams', 'invalid-response');
      return [];
    }

    const matched: { mixType: CreatedForMixType; title: string; playlistMbid: string }[] = [];
    for (const stub of stubs) {
      const playlist = stub?.playlist;
      if (!playlist) continue;
      const mixType = identifyMix(playlist, username);
      if (!mixType || matched.some(mix => mix.mixType === mixType)) continue;

      const playlistMbid = playlistMbidFromIdentifier(playlist.identifier);
      if (!playlistMbid) continue;

      matched.push({ mixType, title: playlist.title ?? mixType, playlistMbid });
    }

    if (!matched.length) reportRecommendation('listenbrainz', 'jams', 'no-generated-mixes');
    const mixes: LBCreatedForMix[] = [];
    for (const mix of matched) {
      if (signal?.aborted) return [];
      try {
        const tracks = await fetchPlaylistTracks(mix.playlistMbid, signal);
        if (tracks === 'rate-limited') break;
        if (tracks.length) mixes.push({ ...mix, tracks });
      } catch {
        if (!signal?.aborted) reportRecommendation('listenbrainz', 'jams', 'network-error');
      }
    }
    return mixes;
  } catch {
    if (!signal?.aborted) reportRecommendation('listenbrainz', 'jams', 'network-error');
    return [];
  }
}
