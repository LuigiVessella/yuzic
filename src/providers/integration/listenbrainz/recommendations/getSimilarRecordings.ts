import type { RecommendationCandidate } from '@/domain/playback/RecommendationCandidate';
import { fetchWithTimeout, RequestTimeoutError } from '@/providers/http/fetchWithTimeout';
import { reportRecommendation } from '@/features/diagnostics/recommendations';

const SIMILAR_RECORDINGS_ALGORITHM =
  'session_based_days_7500_session_300_contribution_5_threshold_15_limit_50_skip_30_top_n_listeners_1000';
const ENDPOINT = 'https://labs.api.listenbrainz.org/similar-recordings/json';
const MBID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const CACHE_TTL = 24 * 60 * 60 * 1000;
const CACHE_LIMIT = 48;
const REQUEST_INTERVAL_MS = 1_050;

type SimilarRecordingsErrorCode = 'invalid-seed' | 'cancelled' | 'timeout' | 'network' | 'http' | 'rate-limit' | 'invalid-response';

class SimilarRecordingsError extends Error {
  constructor(readonly code: SimilarRecordingsErrorCode, readonly status?: number) {
    super(code);
    this.name = 'SimilarRecordingsError';
  }
}

function checkCancelled(signal?: AbortSignal) {
  if (signal?.aborted) throw new SimilarRecordingsError('cancelled');
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  checkCancelled(signal);
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(new SimilarRecordingsError('cancelled'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

function readCandidates(payload: unknown, seed: string) {
  if (!Array.isArray(payload)) throw new SimilarRecordingsError('invalid-response');
  const seen = new Set<string>([seed]);
  let duplicates = 0;
  let recognized = false;
  const candidates: RecommendationCandidate[] = [];
  for (const row of payload) {
    if (!row || typeof row.recording_mbid !== 'string' || !MBID.test(row.recording_mbid)
      || typeof row.recording_name !== 'string' || typeof row.artist_credit_name !== 'string') continue;
    recognized = true;
    const mbid = row.recording_mbid.toLowerCase();
    if (seen.has(mbid)) {
      if (mbid !== seed) duplicates++;
      continue;
    }
    seen.add(mbid);
    candidates.push({
      recordingIds: { mbid },
      title: row.recording_name,
      artist: row.artist_credit_name,
      artistMbids: Array.isArray(row.artist_credit_mbids)
        ? row.artist_credit_mbids.filter((id: unknown) => typeof id === 'string' && MBID.test(id))
        : undefined,
      album: typeof row.release_name === 'string' ? row.release_name : undefined,
      provider: 'listenbrainz',
      rank: candidates.length,
      score: Number.isFinite(row.score) ? row.score : undefined,
    });
  }
  if (payload.length && !recognized) throw new SimilarRecordingsError('invalid-response');
  if (duplicates) reportRecommendation('listenbrainz', 'similar-recordings', 'duplicates', duplicates);
  return candidates;
}

export function createSimilarRecordingsClient() {
  const cache = new Map<string, { expires: number; candidates: readonly RecommendationCandidate[] }>();
  let nextRequestAt = 0;
  let rateLimitedUntil = 0;

  return async (recordingMbid: string, signal?: AbortSignal): Promise<readonly RecommendationCandidate[]> => {
    checkCancelled(signal);
    if (!MBID.test(recordingMbid)) {
      reportRecommendation('listenbrainz', 'similar-recordings', 'missing-mbid');
      throw new SimilarRecordingsError('invalid-seed');
    }
    const seed = recordingMbid.toLowerCase();
    const cached = () => {
      const hit = cache.get(seed);
      return hit && hit.expires > Date.now() ? hit.candidates : undefined;
    };
    try {
      // Recheck when the timer fires. Backgrounded timers can all wake up together.
      const hit = cached();
      if (hit) return hit;
      if (Date.now() < rateLimitedUntil) throw new SimilarRecordingsError('rate-limit', 429);
      while (Date.now() < nextRequestAt) await wait(nextRequestAt - Date.now(), signal);
      checkCancelled(signal);
      const newerHit = cached();
      if (newerHit) return newerHit;
      if (Date.now() < rateLimitedUntil) throw new SimilarRecordingsError('rate-limit', 429);
      nextRequestAt = Date.now() + REQUEST_INTERVAL_MS;
      const params = new URLSearchParams({ algorithm: SIMILAR_RECORDINGS_ALGORITHM, recording_mbids: seed });
      const response = await fetchWithTimeout(`${ENDPOINT}?${params}`, {
        signal, timeoutMs: 8_000,
        headers: { 'User-Agent': 'Yuzic (https://github.com/yuzicapp/yuzic)', Accept: 'application/json' },
      });
      if (signal?.aborted) {
        reportRecommendation('listenbrainz', 'similar-recordings', 'cancelled');
        checkCancelled(signal);
      }
      if (response.status === 429) {
        const seconds = Number(response.headers.get('X-RateLimit-Reset-In') ?? response.headers.get('Retry-After'));
        rateLimitedUntil = Date.now() + (seconds > 0 ? seconds * 1_000 : 30_000);
        throw new SimilarRecordingsError('rate-limit', 429);
      }
      if (!response.ok) throw new SimilarRecordingsError('http', response.status);
      const data: unknown = await response.json().catch(() => { throw new SimilarRecordingsError('invalid-response'); });
      checkCancelled(signal);
      const candidates = readCandidates(data, seed);
      if (!candidates.length) reportRecommendation('listenbrainz', 'similar-recordings', 'no-candidates');
      if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
      cache.set(seed, { expires: Date.now() + CACHE_TTL, candidates });
      return candidates;
    } catch (error) {
      checkCancelled(signal);
      const failure = error instanceof SimilarRecordingsError
        ? error
        : new SimilarRecordingsError(error instanceof RequestTimeoutError ? 'timeout' : 'network');
      reportRecommendation('listenbrainz', 'similar-recordings',
        failure.code === 'rate-limit' ? 'rate-limit' : failure.code === 'http' ? 'http-error'
          : failure.code === 'invalid-response' ? 'invalid-response'
            : failure.code === 'timeout' ? 'timeout' : 'network-error', failure.status);
      throw failure;
    }
  };
}

export const getSimilarRecordings = createSimilarRecordingsClient();
