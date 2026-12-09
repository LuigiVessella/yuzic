import type { RecommendationCandidate } from '@/domain/playback/RecommendationCandidate';
import { requestTagDiscoveryResponse, TagDiscoveryCooldown } from '../client';

export type TagRecordingQuery = { tags: readonly string[]; operator: 'AND' | 'OR'; min: number; max: number };
type TagRow = { mbid: string; contextEvidence: NonNullable<RecommendationCandidate['contextEvidence']> };
type TagResult = { kind: 'ready' | 'invalid-tags' | 'unavailable'; rows: TagRow[]; retryAt?: number };
const MBID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const MAX_ROWS = 24;

export async function getTagRecordings(query: TagRecordingQuery, signal: AbortSignal): Promise<TagResult> {
  if (signal.aborted) return { kind: 'unavailable', rows: [] };
  const params = new URLSearchParams();
  for (const tag of query.tags) params.append('tag', tag);
  params.set('operator', query.operator);
  params.set('pop_begin', String(query.min));
  params.set('pop_end', String(query.max));
  params.set('count', String(MAX_ROWS));
  try {
    const response = await requestTagDiscoveryResponse(`/lb-radio/tags?${params}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'Yuzic (https://github.com/yuzicapp/yuzic)' },
      signal, timeoutMs: 8_000,
    });
    if (response.status === 400) return { kind: 'invalid-tags', rows: [] };
    if (response.status === 204) return { kind: 'ready', rows: [] };
    if (response.status !== 200) return { kind: 'unavailable', rows: [] };
    const body: unknown = await response.json();
    if (!Array.isArray(body) || signal.aborted) return { kind: 'unavailable', rows: [] };
    const rows = new Map<string, TagRow>();
    for (const row of body.slice(0, MAX_ROWS)) {
      if (typeof row?.recording_mbid !== 'string' || !MBID.test(row.recording_mbid.trim())) continue;
      const mbid = row.recording_mbid.trim().toLowerCase();
      const votes = Number.isFinite(row.tag_count) && row.tag_count >= 0 ? row.tag_count : undefined;
      const popularity = Number.isFinite(row.percent) && row.percent >= 0 && row.percent <= 100 ? row.percent : undefined;
      const evidence = { tags: query.tags, operator: query.operator, votes, popularity,
        source: typeof row.source === 'string' ? row.source.slice(0, 64) : undefined };
      if (!rows.has(mbid) || (votes ?? 0) > (rows.get(mbid)?.contextEvidence.votes ?? 0)) {
        rows.set(mbid, { mbid, contextEvidence: evidence });
      }
    }
    return { kind: 'ready', rows: [...rows.values()] };
  } catch (error) {
    return { kind: 'unavailable', rows: [],
      retryAt: error instanceof TagDiscoveryCooldown ? Date.now() + error.remainingMs : undefined };
  }
}
