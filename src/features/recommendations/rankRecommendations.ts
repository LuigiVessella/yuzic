import type { Song } from '@/domain/entities/Song';
import { musicMatch, songIdentity } from '@/domain/identity/musicIdentity';
import { leadArtistName, normalizeName } from '@/domain/identity/matching';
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
  diversify?: boolean;
  artistLimit?: number;
  contextual?: { artistKeyOf: (song: Song) => string | undefined; noveltyOf?: (song: Song) => number };
};

/** Reciprocal rank fusion with a bounded vote per independent signal. */
export function rankRecommendations(entries: RecommendationEntry[], {
  model, exclude = [], limit, diversify = false, artistLimit = 2, contextual,
}: Policy) {
  const sourcesBySong = new Map<Song['localId'], ReadonlySet<string>>();
  if (limit <= 0) return { songs: [], duplicates: 0, sourcesBySong };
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
    const { song, candidate } = group.representative;
    const votes = [...group.votes.values()].sort((a, b) => b - a);
    const key = contextual?.artistKeyOf(song) ?? relatedKey(song, song.artist.nativeId);
    const affinity = model?.informed && key ? Math.min(1, model.affinityOf(key, 'artist')) : 0;
    const rejection = model?.informed && (contextual || song.provenance.origin === 'server') ? model.rejectionOf(entityKey(song)) : 0;
    const evidence = song.externalIds.mbid ? 0.05 : 0;
    const artistId = candidate.artistMbids?.[0] ?? song.artist.externalIds?.mbid;
    const artist = contextual ? artistId?.toLowerCase() || normalizeName(leadArtistName(song.artist.name))
      : normalizeName(song.artist.name);
    const title = normalizeName(song.album.title ?? '');
    const release = song.album.externalIds?.mbid;
    return {
      song, artist, sources: group.votes.keys(), rejected: Boolean(contextual && rejection >= 0.75),
      album: release ? `mbid:${release.toLowerCase()}` : title ? `${artist}\u0000${title}` : '',
      score: votes[0] + 0.15 * (votes[1] ?? 0) + 0.18 * affinity - 0.16 * rejection + evidence
        + (contextual?.noveltyOf?.(song) ?? 0),
    };
  }).filter(item => !item.rejected).sort((a, b) => b.score - a.score);

  const fromArtist = new Map<string, number>();
  const fromAlbum = new Map<string, number>();
  const results: Song[] = [];
  const adjustedScore = ({ score, artist, album }: typeof ranked[number]) =>
    score / (1 + 0.15 * (fromArtist.get(artist) ?? 0) + 0.30 * (fromAlbum.get(album) ?? 0));
  while (ranked.length && results.length < limit) {
    const { song, artist, album, sources } = ranked.shift()!;
    const artistCount = fromArtist.get(artist) ?? 0;
    if (artistCount >= artistLimit) continue;
    results.push(song);
    sourcesBySong.set(song.localId, new Set(sources));
    fromArtist.set(artist, artistCount + 1);
    if (album) fromAlbum.set(album, (fromAlbum.get(album) ?? 0) + 1);
    if (diversify) ranked.sort((a, b) => adjustedScore(b) - adjustedScore(a) || b.score - a.score);
  }
  return { songs: results, duplicates, sourcesBySong };
}
