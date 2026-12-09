import type { RecommendationCandidate } from '@/domain/playback/RecommendationCandidate';
import { getTagRecordings, type TagRecordingQuery } from '@/providers/integration/listenbrainz/recommendations/getTagRecordings';
import { getCollaborativeRecordingMetadata } from '@/providers/integration/listenbrainz/recommendations/getCollaborativeRecordings';
import { mapRecording } from '@/providers/integration/musicbrainz/mapRecording';
import { normalizeName } from '@/domain/identity/matching';
import { selectSourceServerUrls } from '@/features/settings/sources/state';
import type { RootState } from '@/state/redux/store';
import { currentMusicbrainzClient } from './musicbrainz';
import { LISTENERS_HOME_USE } from './homeDiscovery';
import type { SourceUseId } from './sources';

export type DiscoveryContext = 'energy' | 'relax' | 'focus' | 'discovery';
export const CONTEXT_TAG_USE = LISTENERS_HOME_USE;
export const CONTEXT_INDEX_USE: SourceUseId = 'musicbrainz.search';
export const CONTEXT_TAG_SOURCE = 'listenbrainz-tag-radio';
export const CONTEXT_INDEX_SOURCE = 'musicbrainz';
export const CONTEXT_TAG_CATALOGUE = 'listenbrainz';
export const selectContextIndexUrl = (state: RootState) => selectSourceServerUrls(state).musicbrainz;
const MBID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const MAX_ROWS = 24;
const SUCCESS_TTL = 30 * 60_000;
const EMPTY_TTL = 5 * 60_000;
const FAILURE_TTL = 45_000;

const plans: Record<DiscoveryContext, readonly [TagRecordingQuery, TagRecordingQuery]> = {
  energy: [
    { tags: ['energetic', 'dance'], operator: 'OR', min: 20, max: 80 },
    { tags: ['dance'], operator: 'OR', min: 10, max: 90 },
  ],
  relax: [
    { tags: ['relaxing', 'chillout'], operator: 'OR', min: 15, max: 75 },
    { tags: ['chillout'], operator: 'OR', min: 5, max: 85 },
  ],
  focus: [
    { tags: ['ambient', 'instrumental'], operator: 'AND', min: 10, max: 70 },
    { tags: ['ambient'], operator: 'OR', min: 0, max: 80 },
  ],
  discovery: [
    { tags: ['experimental', 'indie'], operator: 'OR', min: 0, max: 40 },
    { tags: ['indie'], operator: 'OR', min: 0, max: 55 },
  ],
};

type ProviderResult = { candidates: RecommendationCandidate[]; incomplete: boolean; retryAt?: number };
type Options = { tags: boolean; index: boolean };
type ContextDiscoveryResult = ProviderResult & { freshFor: number };
const failed: ProviderResult = { candidates: [], incomplete: true };

function tagRelevance(context: DiscoveryContext, tags: readonly string[], evidence: RecommendationCandidate['metadataTags']) {
  const source = (scope: NonNullable<RecommendationCandidate['metadataTags']>[number]['scope']) => (evidence ?? [])
    .filter(tag => tag.scope === scope && tags.includes(normalizeName(tag.name)) && tag.count > 0);
  const recordings = source('recording');
  const releases = source('release_group');
  if (context === 'focus') {
    if (evidence?.some(tag => tag.scope === 'recording' && normalizeName(tag.name) === 'spoken word' && tag.count > 0)) return 0;
    const ambientRecording = recordings.some(tag => normalizeName(tag.name) === 'ambient');
    const instrumentalAmbient = recordings.some(tag => normalizeName(tag.name) === 'instrumental') &&
      releases.some(tag => normalizeName(tag.name) === 'ambient');
    if (!ambientRecording && !instrumentalAmbient) return 0;
  } else if (!recordings.length && !releases.length) return 0;
  const votes = (rows: typeof recordings) => Math.min(5, rows.reduce((count, item) => count + item.count, 0));
  return (recordings.length ? 2 : 1) + 0.1 * votes(recordings) + 0.05 * votes(releases) + 0.01 * votes(source('artist'));
}

async function tagBatch(context: DiscoveryContext, query: TagRecordingQuery, seen: Set<string>, signal: AbortSignal): Promise<ProviderResult> {
  const result = await getTagRecordings(query, signal);
  if (result.kind === 'unavailable') return { ...failed, retryAt: result.retryAt ?? Date.now() + FAILURE_TTL };
  const rows = new Map(result.rows.filter(row => !seen.has(row.mbid)).map(row => [row.mbid, row.contextEvidence]));
  if (!rows.size || signal.aborted) return { candidates: [], incomplete: result.kind === 'invalid-tags' };
  for (const id of rows.keys()) seen.add(id);
  const metadata = await getCollaborativeRecordingMetadata(
    [...rows.keys()].map((mbid, rank) => ({ mbid, rank, score: 0 })), signal, CONTEXT_TAG_SOURCE, true,
  );
  const incomplete = Boolean(metadata.unavailable) || metadata.freshFor < SUCCESS_TTL;
  return {
    candidates: metadata.candidates.flatMap(item => {
      const supplied = rows.get(item.recordingIds.mbid ?? '');
      const relevance = tagRelevance(context, query.tags, item.metadataTags);
      return supplied && relevance ? [{ ...item, contextEvidence: { ...supplied, relevance } }] : [];
    }),
    incomplete,
    retryAt: incomplete ? Date.now() + metadata.freshFor : undefined,
  };
}

async function tagCandidates(context: DiscoveryContext, signal: AbortSignal): Promise<ProviderResult> {
  const [primary, alternate] = plans[context];
  const seen = new Set<string>();
  const first = await tagBatch(context, primary, seen, signal);
  const next = !first.retryAt && first.candidates.length < 8 && !signal.aborted
    ? await tagBatch(context, alternate, seen, signal) : undefined;
  const candidates = [...first.candidates, ...(next?.candidates ?? [])]
    .sort((a, b) => (b.contextEvidence?.relevance ?? 0) - (a.contextEvidence?.relevance ?? 0))
    .slice(0, MAX_ROWS).map((item, rank) => ({ ...item, rank }));
  return { candidates, incomplete: next?.incomplete ?? first.incomplete, retryAt: next?.retryAt ?? first.retryAt };
}

async function indexCandidates(context: DiscoveryContext, signal: AbortSignal): Promise<ProviderResult> {
  const [primary, alternate] = plans[context];
  const groups = context === 'focus' ? alternate : primary;
  const recordings = await currentMusicbrainzClient().searchRecordingsByTags(groups.tags, groups.operator, signal);
  const candidates = recordings.slice(0, MAX_ROWS).flatMap((recording): RecommendationCandidate[] => {
    const credits = recording?.['artist-credit'];
    if (typeof recording?.id !== 'string' || !MBID.test(recording.id) || recording.video ||
      typeof recording.title !== 'string' || !recording.title.trim() || !Array.isArray(credits) || !credits.length ||
      !credits.every(credit => typeof credit?.artist?.name === 'string' && credit.artist.name.trim())) return [];
    const metadataTags = (Array.isArray(recording.tags) ? recording.tags : []).flatMap(tag =>
      typeof tag?.name === 'string' && Number.isFinite(tag.count) && tag.count > 0
        ? [{ name: normalizeName(tag.name), count: tag.count, scope: 'recording' as const }] : []);
    const relevance = tagRelevance(context, groups.tags, metadataTags);
    if (!relevance) return [];
    const confirmed = metadataTags.filter(tag => groups.tags.includes(tag.name));
    const song = mapRecording(recording);
    const mbid = song.album.externalIds.mbid;
    const mbidType = song.album.externalIds.mbidType;
    const votes = confirmed.reduce((sum, tag) => sum + tag.count, 0);
    return [{
      provider: CONTEXT_INDEX_SOURCE, rank: 0, score: votes, recordingIds: { mbid: recording.id.toLowerCase() },
      title: song.title.trim(), artist: song.artist.name, album: song.album.title || undefined,
      artistMbids: song.artist.externalIds.mbid ? [song.artist.externalIds.mbid] : undefined,
      durationSeconds: song.durationSeconds || undefined,
      releaseIdentity: mbid && mbidType ? { mbid, mbidType } : undefined,
      cover: song.cover, metadataTags,
      contextEvidence: { tags: confirmed.map(tag => tag.name), operator: groups.operator, votes, relevance },
    }];
  });
  return { candidates: candidates.sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .map((item, rank) => ({ ...item, rank })), incomplete: false };
}

export async function readContextDiscovery(context: DiscoveryContext, options: Options, signal: AbortSignal): Promise<ContextDiscoveryResult> {
  const jobs = [
    ...(options.tags ? [tagCandidates(context, signal)] : []),
    ...(options.index ? [indexCandidates(context, signal)] : []),
  ];
  const settled = await Promise.allSettled(jobs);
  const results = settled.map(result => result.status === 'fulfilled' ? result.value : failed);
  const candidates = results.flatMap(result => result.candidates);
  const incomplete = results.some(result => result.incomplete);
  const retryAt = incomplete ? Math.max(Date.now() + FAILURE_TTL, ...results.map(result => result.retryAt ?? 0)) : undefined;
  return { candidates, incomplete, retryAt, freshFor: retryAt ? retryAt - Date.now() : candidates.length ? SUCCESS_TTL : EMPTY_TTL };
}
