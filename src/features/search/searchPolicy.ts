/**
 * What gets searched, where, and in what order.
 *
 * Split out of `SearchContext` because the three legs — the on-device index,
 * the music server, and "Other sources" — are a decision about which sources
 * to ask and how to turn what they return into a `SearchResult`, not state.
 * `SearchContext` still owns *when* to run these (debounce, request-id
 * guarding, the library data itself); this owns the mapping and dispatch.
 *
 * External sources are asked through the capability broker's
 * `catalogue.search` — whichever keyless integration can search a catalogue
 * answers, and this file never names one. Each source is settled on its own,
 * so one over its rate limit (both Deezer and MusicBrainz enforce one, see
 * `providers/http/rateLimit.ts`) cannot throw away the others' results.
 */
import { offersFor } from '@/providers/registry/capabilityBroker';
import { KEYLESS_INTEGRATIONS } from '@/providers/registry/keyless';
import type { CoverSource } from '@/domain/entities/Cover';
import type { Album } from '@/domain/entities/Album';
import type { Artist } from '@/domain/entities/Artist';
import type { Playlist } from '@/domain/entities/Playlist';
import type { Song } from '@/domain/entities/Song';
import { searchText, type SearchResult } from '@/features/search/searchRanking';

/** Searchable external entity types. Playlists remain library-only. */
export type SearchEntityType = 'song' | 'album' | 'artist';

export const ALL_SEARCH_ENTITY_TYPES: SearchEntityType[] = ['song', 'album', 'artist'];

// --- result mapping: library entity -> SearchResult -------------------------

function albumToResult(
  album: { id: string; title: string; subtext: string; cover: CoverSource; externalIds: Album['externalIds']; releaseType: Album['releaseType'] },
  isDownloaded: boolean
): SearchResult {
  return { id: album.id, title: album.title, subtext: album.subtext, artistName: album.subtext, cover: album.cover, externalIds: album.externalIds, releaseType: album.releaseType, type: 'album', source: 'local', isDownloaded };
}

function artistToResult(
  artist: { id: string; name: string; subtext: string; cover: CoverSource; externalIds: Artist['externalIds'] }
): SearchResult {
  return { id: artist.id, title: artist.name, subtext: artist.subtext, cover: artist.cover, externalIds: artist.externalIds, type: 'artist', source: 'local', isDownloaded: false };
}

/**
 * `SearchResult.song` no longer carries a domain `Song` for a library match.
 * The entity has no `streamUrl` (see the domain `Song` doc — it's
 * credentialled and built on demand), and this row's own `Song` type still
 * requires one, so there's nothing safe to attach here without fabricating a
 * URL nobody asked for yet. Screens fall back to resolving the track by id
 * when they actually play it, same as they already do for any result that
 * arrives without one.
 */
function songToResult(
  song: Song,
  isDownloaded: boolean
): SearchResult {
  return {
    id: song.nativeId, title: song.title, subtext: song.artist.name, artistName: song.artist.name,
    albumTitle: song.album.title, durationSeconds: song.durationSeconds,
    cover: song.cover, externalIds: song.externalIds, type: 'song', source: 'local', isDownloaded,
  };
}

function playlistToResult(
  playlist: { id: string; title: string; subtext: string; cover: CoverSource },
  isDownloaded: boolean
): SearchResult {
  return { id: playlist.id, title: playlist.title, subtext: playlist.subtext, cover: playlist.cover, type: 'playlist', source: 'local', isDownloaded };
}

/**
 * Presentation strings the domain entities no longer carry (`subtext` was
 * dropped as a stored field — see the domain `EntityCore` doc). Kept in one
 * place rather than inlined at each `*ToResult` call site.
 */
const albumSubtext = (album: Album): string => album.artist.name;
const playlistSubtext = (playlist: Playlist): string => playlist.description ?? '';

const albumSearchRow = (album: Album) => ({ id: album.nativeId, title: album.title, subtext: albumSubtext(album), cover: album.cover, externalIds: album.externalIds, releaseType: album.releaseType });
const artistSearchRow = (artist: Artist) => ({ id: artist.nativeId, name: artist.name, subtext: '', cover: artist.cover, externalIds: artist.externalIds });
const playlistSearchRow = (playlist: Playlist) => ({ id: playlist.nativeId, title: playlist.title, subtext: playlistSubtext(playlist), cover: playlist.cover });

/** Pre-lowercased library indices, built once per library change rather than
 *  once per keystroke — see `SearchContext`'s `searchIndex` memo. */
export type SearchIndex = {
  tracks: { item: Song; lc: string }[];
  albums: { item: Album; lc: string }[];
  artists: { item: Artist; lc: string }[];
  playlists: { item: Playlist; lc: string }[];
};

export type DownloadedIds = {
  tracks: Set<string>;
  albums: Set<string>;
  playlists: Set<string>;
};

/**
 * Playlists out of the on-device index, which is where they always come from.
 *
 * Its own leg because it is the one part of the library the local index is
 * *authoritative* for. `CATALOG_RESOURCES` syncs `api.playlists.list()` whole
 * — every playlist, every sync — so unlike tracks and albums there is no tail
 * beyond what has been synced for a server search to reach. And no server
 * search would reach it anyway: Subsonic's `search3.view` returns artists,
 * albums and songs and has no playlist in its response at all.
 *
 * So switching Search from on-device to the server used to drop playlists
 * silently, on every provider, while the on-device scope found them.
 */
export function searchPlaylistIndexLeg(
  searchIndex: SearchIndex,
  query: string,
  downloaded: DownloadedIds
): SearchResult[] {
  const terms = searchText(query).split(' ');
  return searchIndex.playlists
    .filter(({ lc }) => terms.every(term => lc.includes(term)))
    .slice(0, 16)
    .map(({ item }) => playlistToResult(playlistSearchRow(item), downloaded.playlists.has(item.nativeId)));
}

/** The on-device index leg: local, synchronous, always available. */
export function searchLibraryLeg(searchIndex: SearchIndex, query: string, downloaded: DownloadedIds): SearchResult[] {
  const terms = searchText(query).split(' ');

  const albumResults = searchIndex.albums
    .filter(({ lc }) => terms.every(term => lc.includes(term)))
    .slice(0, 20)
    .map(({ item }) => albumToResult(albumSearchRow(item), downloaded.albums.has(item.nativeId)));

  const artistResults = searchIndex.artists
    .filter(({ lc }) => terms.every(term => lc.includes(term)))
    .slice(0, 16)
    .map(({ item }) => artistToResult(artistSearchRow(item)));

  const playlistResults = searchPlaylistIndexLeg(searchIndex, query, downloaded);

  const songResults = searchIndex.tracks
    .filter(({ lc }) => terms.every(term => lc.includes(term)))
    .slice(0, 20)
    .map(({ item }) => songToResult(item, downloaded.tracks.has(item.localId) || downloaded.tracks.has(item.nativeId)));

  return [...songResults, ...albumResults, ...artistResults, ...playlistResults];
}

/** Minimal shape of `useApi()['search']` — the api client's search namespace. */
type ServerSearchApi = {
  search: (query: string) => Promise<{ albums?: Album[]; artists?: Artist[]; songs?: Song[] }>;
} | undefined;

/** The music-server leg: asks the origin server directly, for library scope
 *  when `searchScope` is `'server'`. `searchApi` is `useApi().search`. */
export async function searchServerLeg(searchApi: ServerSearchApi, query: string, downloaded: DownloadedIds): Promise<SearchResult[]> {
  if (!searchApi) return [];
  const { albums = [], artists = [], songs = [] } = await searchApi.search(query);
  return [
    ...songs.map(song => songToResult(song, downloaded.tracks.has(song.localId) || downloaded.tracks.has(song.nativeId))),
    ...albums.map(album => albumToResult(albumSearchRow(album), downloaded.albums.has(album.nativeId))),
    ...artists.map(artist => artistToResult(artistSearchRow(artist))),
  ];
}

/**
 * Each enabled catalogue publishes independently. The feed reconciles its metadata
 * after mapping and preserves ambiguous identities.
 */
export async function searchExternalLeg(
  sourceIds: string[],
  query: string,
  entityTypes: SearchEntityType[],
  signal?: AbortSignal,
  onSourceSettled?: (sourceId: string, results: SearchResult[] | null, incomplete?: boolean) => void,
): Promise<SearchResult[]> {
  if (!query.trim() || sourceIds.length === 0) return [];
  const kinds = {
    songs: entityTypes.includes('song'),
    artists: entityTypes.includes('artist'),
    albums: entityTypes.includes('album'),
  };

  // Asked of the broker, not of a list of sources: whoever can search a
  // catalogue answers, and search never learns who that is. The enabled set
  // arrives as ids from `planSearchLegs`, which remains the only authority on
  // whether this leg runs at all.
  const offers = offersFor(
    {
      providers: KEYLESS_INTEGRATIONS,
      isConnected: id => sourceIds.includes(id),
      isAllowed: id => sourceIds.includes(id),
      order: sourceIds,
    },
    'catalogue.search'
  );
  if (offers.length === 0) return [];

  type Found = Awaited<ReturnType<(typeof offers)[number]['invoke']>>;
  const mapFound = (providerId: string, found: Found): SearchResult[] => {
    const results: SearchResult[] = [];
    for (const { entity, subtitle } of found.songs ?? []) {
      results.push({
        id: entity.nativeId, title: entity.title, subtext: subtitle,
        cover: entity.cover, type: 'song', source: 'external',
        externalSource: providerId, externalIds: entity.externalIds,
        isDownloaded: false, song: entity, artistName: entity.artist.name, albumTitle: entity.album.title,
        durationSeconds: entity.contentKind === 'preview' && entity.durationSeconds <= 30 ? undefined : entity.durationSeconds,
      });
    }
    for (const { entity, subtitle } of found.artists) {
      results.push({
        id: entity.nativeId,
        title: entity.name,
        subtext: subtitle,
        cover: entity.cover,
        type: 'artist',
        source: 'external',
        externalSource: providerId,
        externalIds: entity.externalIds,
        isDownloaded: false,
      });
    }
    for (const { entity, subtitle } of found.albums) {
      results.push({
        id: entity.nativeId,
        title: entity.title,
        subtext: subtitle,
        artistName: entity.artist.name,
        cover: entity.cover,
        type: 'album',
        source: 'external',
        externalSource: providerId,
        externalIds: entity.externalIds,
        releaseType: entity.releaseType,
        isDownloaded: false,
      });
    }
    return results;
  };

  // Publish each source as soon as it answers, without waiting for the others.
  const settled = await Promise.allSettled(offers.map(async offer => {
    try {
      const found = await offer.invoke(query, kinds, signal);
      const mapped = mapFound(offer.providerId, found);
      onSourceSettled?.(offer.providerId, mapped, found.incomplete);
      return mapped;
    } catch (error) {
      if (!signal?.aborted) onSourceSettled?.(offer.providerId, null);
      throw error;
    }
  }));
  const answered = settled.flatMap(outcome => outcome.status === 'fulfilled' ? [outcome.value] : []);
  if (answered.length === 0) {
    const firstFailure = settled.find((outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected');
    throw firstFailure?.reason ?? new Error('No external source answered');
  }
  return answered.flat();
}
