import type { Song } from '@/domain/entities/Song';
import { musicMatch, songIdentity } from '@/domain/identity/musicIdentity';
import { normalizeName } from '@/domain/identity/matching';
import type { RecommendationCandidate } from '@/domain/playback/RecommendationCandidate';
import { entityKey, relatedKey } from '@/features/listening/listenerKey';
import type { ListenerModel } from '@/features/listening/listenerModel';

export type RecommendationEntry = { candidate: RecommendationCandidate; song: Song };

export function recommendationFromSong(
  song: Song,
  provider: RecommendationCandidate['provider'],
  rank: number,
): RecommendationEntry {
  const identity = songIdentity(song);
  return {
    song: song.streamId ? { ...song, streamId: undefined } : song,
    candidate: {
      recordingIds: song.externalIds,
      title: song.title,
      artist: song.artist.name,
      album: identity.album,
      durationSeconds: identity.durationSeconds,
      provider,
      rank,
    },
  };
}

type Policy = {
  model?: ListenerModel;
  exclude?: readonly Song[];
  limit: number;
};

/** Reciprocal rank fusion with a bounded vote per independent signal. */
export function rankRecommendations(entries: RecommendationEntry[], { model, exclude = [], limit }: Policy) {
  if (limit <= 0) return { songs: [], duplicates: 0 };
  const blocked = exclude.map(songIdentity);
  let duplicates = 0;
  const groups: { representative: RecommendationEntry; identities: ReturnType<typeof songIdentity>[]; votes: Map<string, number> }[] = [];
  for (const entry of entries) {
    const identity = { ...songIdentity(entry.song), version: entry.candidate.version };
    if (!identity.title.trim() || !identity.artist?.trim() || blocked.some(other => musicMatch(identity, other))) continue;
    const matches = groups.filter(group => group.identities.every(other => musicMatch(identity, other)));
    const group = matches.length === 1 ? matches[0] : {
      representative: entry, identities: [], votes: new Map<string, number>(),
    };
    if (matches.length !== 1) groups.push(group);
    else duplicates++;
    group.identities.push(identity);
    if (entry.song.provenance.origin === 'server' && group.representative.song.provenance.origin !== 'server') group.representative = entry;
    const provider = entry.candidate.provider;
    const vote = 1 / (1 + 0.18 * entry.candidate.rank);
    group.votes.set(provider, Math.max(vote, group.votes.get(provider) ?? 0));
  }

  const ranked = groups.map(group => {
    const { song } = group.representative;
    const votes = [...group.votes.values()].sort((a, b) => b - a);
    const key = relatedKey(song, song.artist.nativeId);
    const affinity = model?.informed && key ? Math.min(1, model.affinityOf(key, 'artist')) : 0;
    const rejection = model?.informed && song.provenance.origin === 'server' ? model.rejectionOf(entityKey(song)) : 0;
    const evidence = song.externalIds.mbid ? 0.05 : 0;
    return { song, score: votes[0] + 0.15 * (votes[1] ?? 0) + 0.18 * affinity - 0.16 * rejection + evidence };
  }).sort((a, b) => b.score - a.score);

  const fromArtist = new Map<string, number>();
  const results: Song[] = [];
  for (const { song } of ranked) {
    const artist = normalizeName(song.artist.name);
    const already = fromArtist.get(artist) ?? 0;
    if (already >= 2) continue;
    fromArtist.set(artist, already + 1);
    results.push(song);
    if (results.length >= limit) break;
  }
  return { songs: results, duplicates };
}
