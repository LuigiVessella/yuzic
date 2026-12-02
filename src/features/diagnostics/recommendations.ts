import { log } from '@/features/diagnostics/log';

type RecommendationOutcome =
  | 'not-configured' | 'disabled' | 'no-generated-mixes' | 'missing-mbid'
  | 'http-error' | 'rate-limit' | 'network-error' | 'timeout' | 'invalid-response'
  | 'no-candidates' | 'no-playable-candidates' | 'duplicates' | 'ambiguous-match'
  | 'unavailable' | 'cancelled';

export function reportRecommendation(
  provider: string,
  operation: 'jams' | 'similar-recordings' | 'song-radio',
  outcome: RecommendationOutcome,
  countOrStatus?: number,
) {
  log.integration.info('recommendation outcome', { provider, operation, outcome, countOrStatus });
}
