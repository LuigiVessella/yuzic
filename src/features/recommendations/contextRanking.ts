import type { Song } from '@/domain/entities/Song';
import type { RecommendationCandidate } from '@/domain/playback/RecommendationCandidate';
import type { ListenerModel } from '@/features/listening/listenerModel';
import { entityKey } from '@/features/listening/listenerKey';
import type { DiscoveryContext } from '@/providers/registry/contextDiscovery';
import { rankRecommendations, type RecommendationEntry } from './rankRecommendations';

type Policy = {
  model: ListenerModel;
  exclude: Song[];
  resolve: (candidate: RecommendationCandidate) => Song | null;
  artistKeyOf: (song: Song) => string | undefined;
  played?: (song: Song) => boolean;
};

export function rankContextDiscovery(
  context: DiscoveryContext, external: readonly RecommendationCandidate[], personal: readonly RecommendationEntry[],
  { resolve, model, exclude, artistKeyOf, played }: Policy,
) {
  const entries = external.flatMap(candidate => {
    const song = resolve(candidate);
    return song ? [{ song, candidate }] : [];
  });
  const relevant = new Set(entries.map(entry => entry.candidate.recordingIds.mbid));
  for (const { candidate } of personal) {
    const mbid = candidate.recordingIds.mbid;
    if (!mbid || (context !== 'discovery' && !relevant.has(mbid))) continue;
    const reference = resolve(candidate);
    if (reference) entries.push({ song: reference, candidate });
  }
  const noveltyOf = context === 'discovery' ? (song: Song) =>
    played?.(song) ? 0 : 0.45 * (1 - Math.min(1, model.affinityOf(entityKey(song), 'track'))) : undefined;
  const result = rankRecommendations(entries, {
    model, exclude, limit: 14, diversify: true, contextual: { artistKeyOf, noveltyOf },
  });
  return { ...result, externalCount: result.songs.filter(song => song.provenance.origin === 'integration').length };
}
