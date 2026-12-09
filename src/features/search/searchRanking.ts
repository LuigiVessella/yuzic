import type { ExternalIds } from '@/domain/identity/ExternalIds';
import type { CoverSource } from '@/domain/entities/Cover';
import type { Song } from '@/domain/entities/Song';
import type { ReleaseType } from '@/domain/entities/Album';
import { musicMatch, type MusicIdentity } from '@/domain/identity/musicIdentity';

export interface SearchResult {
  id: string;
  title: string;
  subtext: string;
  artistName?: string;
  albumTitle?: string;
  durationSeconds?: number;
  cover: CoverSource;
  type: MusicIdentity['kind'];
  source: 'local' | 'external';
  externalSource?: string;
  externalIds?: ExternalIds;
  releaseType?: ReleaseType;
  isDownloaded: boolean;
  song?: Song;
  /** First displayed identity, stable across progressive publications. */
  rowKey?: string;
  /** Candidate metadata, without the temporary audio resource. */
  identities?: MusicIdentity[];
}

export const resultKey = (result: SearchResult) =>
  result.rowKey ?? `${result.source}:${result.externalSource ?? ''}:${result.type}:${result.id}`;

function usableCredit(result: SearchResult): string | undefined {
  const credit = result.artistName ?? (result.type === 'song' ? result.song?.artist.name : undefined) ??
    (result.type === 'song' || result.type === 'album' ? result.subtext : '');
  const normalized = searchText(credit);
  return normalized && normalized !== 'unknown artist' ? credit : undefined;
}

function identity(result: SearchResult): MusicIdentity {
  return {
    key: resultKey(result),
    kind: result.type,
    origin: result.externalSource ?? result.source,
    ids: result.externalIds,
    title: result.title,
    artist: usableCredit(result),
    album: result.albumTitle ?? result.song?.album.title,
    durationSeconds: result.durationSeconds,
    releaseType: result.releaseType,
  };
}

function merge(primary: SearchResult, extra: SearchResult, identities: MusicIdentity[]): SearchResult {
  const useExtra = (extra.source === 'local' && primary.source !== 'local') ||
    (extra.isDownloaded && !primary.isDownloaded);
  const preferred = useExtra ? extra : primary;
  const other = useExtra ? primary : extra;
  const recoveredCredit = usableCredit(preferred) ? undefined : usableCredit(other);
  return {
    ...preferred,
    rowKey: resultKey(primary),
    identities,
    artistName: recoveredCredit ?? (preferred.artistName || other.artistName),
    albumTitle: preferred.albumTitle || other.albumTitle,
    durationSeconds: preferred.durationSeconds || other.durationSeconds,
    subtext: recoveredCredit ?? (preferred.subtext || other.subtext),
    cover: preferred.cover.kind === 'none' ? other.cover : preferred.cover,
    externalIds: { ...other.externalIds, ...preferred.externalIds },
  };
}

export function dedupeResults(results: SearchResult[]): SearchResult[] {
  const groups: SearchResult[] = [];
  const evidence: MusicIdentity[][] = [];
  for (const result of results) {
    const incoming = result.identities ?? [identity(result)];
    const exact = evidence.findIndex(group => incoming.some(candidate => group.some(item => item.key === candidate.key)));
    const compatible = exact < 0 ? evidence.flatMap((group, index) =>
      incoming.every(candidate => group.every(item => musicMatch(candidate, item))) ? [index] : []) : [];
    const index = exact >= 0 ? exact : compatible.length === 1 ? compatible[0] : -1;
    if (index < 0) {
      groups.push(result);
      evidence.push(incoming);
      continue;
    }
    evidence[index] = [...new Map([...evidence[index], ...incoming].map(item => [item.key, item])).values()];
    groups[index] = merge(groups[index], result, evidence[index]);
  }
  return groups;
}

export const searchText = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function relevance(result: SearchResult, query: string): number {
  if (!query) return 0;
  const title = searchText(result.title);
  const credits = searchText(result.artistName ?? result.subtext);
  if (result.type === 'artist' && title === query) return 6;
  if (result.type === 'song' && credits === query) return 5;
  if (title === query) return 4;
  const terms = query.split(' ');
  if (terms.every(term => `${title} ${credits}`.includes(term))) return title.includes(query) ? 3 : 2;
  return terms.some(term => title.includes(term)) ? 1 : 0;
}

const typeRank = { song: 0, album: 1, artist: 2, playlist: 3 };

export function compareResults(a: SearchResult, b: SearchResult, query: string): number {
  return relevance(b, query) - relevance(a, query) ||
    typeRank[a.type] - typeRank[b.type] ||
    Number(Boolean(usableCredit(b))) - Number(Boolean(usableCredit(a))) ||
    Number(a.source !== 'local') - Number(b.source !== 'local') ||
    Number(b.isDownloaded) - Number(a.isDownloaded) ||
    a.title.localeCompare(b.title) || resultKey(a).localeCompare(resultKey(b));
}

export function dedupeAndSort(results: SearchResult[], query: string): SearchResult[] {
  const normalized = searchText(query);
  return dedupeResults(results).sort((a, b) => compareResults(a, b, normalized));
}

export function findTopResult(results: SearchResult[], query: string): SearchResult | undefined {
  const text = searchText(query);
  if (!text) return undefined;
  const exact = results.filter(result => searchText(result.title) === text);
  const artists = exact.filter(result => result.type === 'artist');
  if (artists.length === 1) return artists[0];
  const ownedArtists = artists.filter(result => result.source === 'local');
  if (ownedArtists.length === 1) return ownedArtists[0];
  return exact.length === 1 ? exact[0] : undefined;
}
