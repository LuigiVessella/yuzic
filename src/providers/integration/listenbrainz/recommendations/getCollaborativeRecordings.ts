import type { RecommendationCandidate } from '@/domain/playback/RecommendationCandidate';
import { listenBrainzRetryAfterMs, requestListenBrainzResponse, requestTagDiscoveryResponse, TagDiscoveryCooldown } from '../client';
import { recordingReleaseArtwork, recordingReleaseIdentity, type RecordingRelease } from '../recordingArtwork';

export const COLLABORATIVE_SOURCE = 'listenbrainz-collaborative';
const PAGE_SIZE = 25;
const SUCCESS_TTL = 6 * 60 * 60_000;
const EMPTY_TTL = 5 * 60_000;
const FAILURE_BACKOFF = 30_000;
const MBID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const headers = { 'User-Agent': 'Yuzic (https://github.com/yuzicapp/yuzic)', Accept: 'application/json' };

type RankedRecording = { mbid: string; score: number; rank: number };
type CollaborativeResponse = { rows: RankedRecording[]; freshFor: number };

export async function getCollaborativeRecordings(username: string, signal: AbortSignal): Promise<CollaborativeResponse> {
  if (!username.trim() || signal.aborted) return { rows: [], freshFor: EMPTY_TTL };
  try {
    const response = await requestListenBrainzResponse(
      `/cf/recommendation/user/${encodeURIComponent(username)}/recording?count=${PAGE_SIZE}&offset=0`,
      { headers, signal, timeoutMs: 8_000 },
    );
    if ([204, 400, 404].includes(response.status)) return { rows: [], freshFor: EMPTY_TTL };
    if (response.status === 429) return { rows: [], freshFor: listenBrainzRetryAfterMs(response.headers) };
    if (response.status !== 200) return { rows: [], freshFor: FAILURE_BACKOFF };
    const data = await response.json() as { payload?: { entity?: string; mbids?: unknown } } | null;
    const payload = data?.payload;
    if (!Array.isArray(payload?.mbids) || (payload.entity && payload.entity !== 'recording')) {
      return { rows: [], freshFor: FAILURE_BACKOFF };
    }
    const scores = new Map<string, number>();
    for (const row of payload.mbids.slice(0, PAGE_SIZE)) {
      if (typeof row?.recording_mbid !== 'string' || !MBID.test(row.recording_mbid) || !Number.isFinite(row.score)) continue;
      const mbid = row.recording_mbid.toLowerCase();
      scores.set(mbid, Math.max(scores.get(mbid) ?? -Infinity, row.score));
    }
    const rows = [...scores].sort((a, b) => b[1] - a[1]).map(([mbid, score], rank) => ({ mbid, score, rank }));
    return { rows, freshFor: rows.length ? SUCCESS_TTL : EMPTY_TTL };
  } catch {
    return { rows: [], freshFor: FAILURE_BACKOFF };
  }
}

type RecordingMetadata = {
  recording?: { name?: unknown; length?: unknown };
  artist?: { name?: unknown; artists?: { name?: unknown; artist_mbid?: unknown }[] };
  release?: RecordingRelease;
  tag?: Partial<Record<'recording' | 'release_group' | 'artist', { tag?: unknown; count?: unknown }[]>>;
};

function readTags(tag: RecordingMetadata['tag']): RecommendationCandidate['metadataTags'] {
  return (['recording', 'release_group', 'artist'] as const).flatMap(scope => {
    const entries = tag?.[scope];
    return Array.isArray(entries) ? entries.slice(0, 100).flatMap(entry =>
      typeof entry?.tag === 'string' && entry.tag.trim() && typeof entry.count === 'number' && Number.isFinite(entry.count) && entry.count > 0
        ? [{ name: entry.tag.trim(), count: entry.count, scope }] : []) : [];
  });
}

/** Reuse the batched recording metadata endpoint used by Artist Radio. */
export async function getCollaborativeRecordingMetadata(
  rows: RankedRecording[], signal: AbortSignal, provider = COLLABORATIVE_SOURCE, includeTags = false,
) {
  if (!rows.length || signal.aborted) return { candidates: [], freshFor: SUCCESS_TTL };
  try {
    const ids = encodeURIComponent(rows.map(row => row.mbid).join(','));
    const includes = includeTags ? 'artist%20tag%20release' : 'artist%20release';
    const request = includeTags ? requestTagDiscoveryResponse : requestListenBrainzResponse;
    const response = await request(`/metadata/recording/?recording_mbids=${ids}&inc=${includes}`, {
      headers, signal, timeoutMs: 10_000,
    });
    if (response.status === 429) return { candidates: [], freshFor: listenBrainzRetryAfterMs(response.headers), unavailable: true };
    if (response.status !== 200) return { candidates: [], freshFor: FAILURE_BACKOFF };
    const data = await response.json() as Record<string, RecordingMetadata> | null;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { candidates: [], freshFor: FAILURE_BACKOFF };
    const candidates = rows.flatMap(({ mbid, score, rank }): RecommendationCandidate[] => {
      const metadata = data[mbid];
      const title = metadata?.recording?.name;
      const length = metadata?.recording?.length;
      const credits = metadata?.artist?.artists;
      if (typeof title !== 'string' || !title.trim() || !Array.isArray(credits)) return [];
      const names = credits.flatMap(credit => typeof credit?.name === 'string' && credit.name.trim() ? [credit.name.trim()] : []);
      if (!names.length) return [];
      const leadMbid = credits[0]?.artist_mbid;
      const album = metadata?.release?.name;
      const credit = metadata?.artist?.name;
      return [{
        recordingIds: { mbid }, title: title.trim(),
        artist: includeTags && typeof credit === 'string' && credit.trim() ? credit.trim() : names.join(', '), provider, score, rank,
        artistMbids: typeof leadMbid === 'string' && MBID.test(leadMbid) ? [leadMbid.toLowerCase()] : undefined,
        album: typeof album === 'string' ? album : undefined,
        durationSeconds: typeof length === 'number' && Number.isFinite(length) && length > 0 ? length / 1000 : undefined,
        releaseIdentity: recordingReleaseIdentity(metadata?.release),
        artworkRelease: recordingReleaseArtwork(metadata?.release),
        ...(includeTags ? { metadataTags: readTags(metadata?.tag) } : {}),
      }];
    });
    return { candidates, freshFor: SUCCESS_TTL };
  } catch (error) {
    if (error instanceof TagDiscoveryCooldown) return { candidates: [], freshFor: error.remainingMs, unavailable: true };
    return { candidates: [], freshFor: FAILURE_BACKOFF };
  }
}
