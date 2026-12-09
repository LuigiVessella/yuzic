import type { Album } from '@/domain/entities/Album';
import type { ArtistRef } from '@/domain/entities/EntityRef';
import type { CoverSource } from '@/domain/entities/Cover';
import type { Playlist } from '@/domain/entities/Playlist';
import type { Song } from '@/domain/entities/Song';
import { leadArtistName, normalizeName } from '@/domain/identity/matching';
import { musicMatch, songIdentity, type MusicIdentity } from '@/domain/identity/musicIdentity';

export type RecentHomeItem = { kind: 'album'; data: Album; ts: number } | { kind: 'playlist'; data: Playlist; ts: number };
export type LibraryHomeShelf = 'recentlyAdded' | 'mostPlayed' | 'setAside';
const unknownCredits = new Set([
  '', '—', 'unknown', 'unknown artist', 'artista sconosciuto', 'sconosciuto', 'artiste inconnu', 'inconnu',
  '未知歌手', '未知艺术家', '未知', '不明なアーティスト', '不明',
]);
const usableCredit = (name?: string) => !unknownCredits.has(normalizeName(name ?? ''));
const uuid = (id?: string) => id && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id.trim()) ? id.trim().toLowerCase() : undefined;

/** Reuse corroborated catalogue references. The edited object is a Home copy. */
export function homeCredits(artists: Iterable<ArtistRef>) {
  const byId = new Map<string, ArtistRef>();
  const byMbid = new Map<string, ArtistRef>();
  for (const artist of artists) {
    if (!usableCredit(artist.name)) continue;
    if (artist.nativeId) byId.set(artist.localId, artist);
    const mbid = uuid(artist.externalIds?.mbid);
    if (mbid) byMbid.set(mbid, artist);
  }
  return <T extends { artist: ArtistRef }>(item: T): T | null => {
    if (usableCredit(item.artist.name)) return item;
    const mbid = uuid(item.artist.externalIds?.mbid);
    const owned = item.artist.nativeId ? byId.get(item.artist.localId) : undefined;
    const known = (mbid ? byMbid.get(mbid) : undefined) ?? owned;
    if (!known || (mbid && uuid(known.externalIds?.mbid) && mbid !== uuid(known.externalIds.mbid))) return null;
    return { ...item, artist: { ...item.artist, name: known.name } };
  };
}

export function hasHomeArtwork(cover?: CoverSource): boolean {
  return Boolean(cover && (cover.kind !== 'none' || cover.subject));
}

const withValidMbid = (identity: MusicIdentity): MusicIdentity => ({
  ...identity, ids: { ...identity.ids, mbid: uuid(identity.ids?.mbid) },
});
const recordIdentity = (song: Song) => withValidMbid(songIdentity(song));

function albumIdentity(item: Album | Song): MusicIdentity | null {
  const album = 'album' in item ? item.album : item;
  const mbid = uuid(album.externalIds?.mbid);
  if (!album.nativeId && !(mbid && album.externalIds?.mbidType)) return null;
  const key = album.nativeId ? album.localId : `album:${album.externalIds.mbidType}:${mbid}`;
  return withValidMbid({
    key, kind: 'album', ids: album.externalIds, title: album.title,
    artist: item.artist.name, origin: item.provenance.origin,
    releaseType: 'releaseType' in item ? item.releaseType : undefined,
  });
}

const artistName = (artist: ArtistRef) => normalizeName(leadArtistName(artist.name));
function groupArtists(artists: readonly ArtistRef[]) {
  const known = new Map<string, Set<string>>();
  for (const artist of artists) {
    const mbid = uuid(artist.externalIds?.mbid);
    if (!mbid) continue;
    const name = artistName(artist);
    const group = known.get(name) ?? new Set<string>();
    group.add(mbid);
    known.set(name, group);
  }
  return (artist: ArtistRef) => {
    const name = artistName(artist);
    const candidates = known.get(name);
    return uuid(artist.externalIds?.mbid) ?? (candidates?.size === 1 ? [...candidates][0] : name);
  };
}

type Candidates<A extends ArtistRef> = {
  quick: readonly Song[];
  recent: readonly RecentHomeItem[];
  recommended: readonly Song[];
  mix: readonly Song[];
  artists: readonly A[];
  discoveryAlbums: readonly Album[];
  discoverySongs: readonly Song[];
  library: Record<LibraryHomeShelf, readonly Album[]>;
};

/** Allocate only Home previews. Inputs and referenced catalogue entities stay intact. */
export function allocateHomeFeed<A extends ArtistRef>(input: Candidates<A>, recommendationLimit = 10) {
  const recordings: MusicIdentity[] = [];
  const albums: MusicIdentity[] = [];
  const omitted = { duplicate: 0, credit: 0, artwork: 0 };
  const represented = (identities: MusicIdentity[], identity: MusicIdentity | null) =>
    identity !== null && identities.some(other => musicMatch(other, identity));
  const addAlbum = (item: Album | Song) => {
    const identity = albumIdentity(item);
    if (identity && !represented(albums, identity)) albums.push(identity);
  };
  const take = <T>(items: readonly T[], max: number, eligible: (item: T) => boolean) => {
    const result: T[] = [];
    for (const item of items) {
      if (result.length >= max) break;
      if (eligible(item)) result.push(item);
    }
    return result;
  };
  const duplicates = (yes: boolean) => {
    if (yes) omitted.duplicate++;
    return yes;
  };
  const editorial = (item: Song | Album | ArtistRef, needsArtwork = true) => {
    if (!usableCredit('artist' in item ? item.artist.name : item.name) || ('title' in item && !item.title.trim())) {
      omitted.credit++;
      return false;
    }
    if (needsArtwork && !hasHomeArtwork(item.cover) && !('album' in item && hasHomeArtwork(item.album.cover))) {
      omitted.artwork++;
      return false;
    }
    return true;
  };
  const takeSong = (item: Song, distinctAlbum = false) => {
    const identity = recordIdentity(item);
    if (duplicates(represented(recordings, identity) || (distinctAlbum && represented(albums, albumIdentity(item))))) return false;
    recordings.push(identity);
    addAlbum(item);
    return true;
  };
  const takeAlbum = (item: Album) => {
    if (duplicates(represented(albums, albumIdentity(item)))) return false;
    addAlbum(item);
    return true;
  };

  const quick = take(input.quick, 4, item => takeSong(item, true));
  const playlists = new Set<string>();
  const recent = take(input.recent, 12, item => {
    if (item.kind === 'album') return takeAlbum(item.data);
    if (duplicates(playlists.has(item.data.localId))) return false;
    playlists.add(item.data.localId);
    return true;
  });

  // First pass: distinct artists and albums. Second pass: fill with the next
  // relevant recording, at most twice per artist for Recommended.
  const music = (pool: readonly Song[], limit: number, artistCap: number, needsArtwork: boolean) => {
    const options = pool.filter(song => editorial(song, needsArtwork));
    const selected: Song[] = [];
    const evaluated = new Set<Song>();
    const keyOf = groupArtists(options.map(song => song.artist));
    const artists = new Map<string, number>();
    for (const firstPass of [true, false]) {
      for (const song of options) {
        if (selected.length >= limit) return selected;
        if (evaluated.has(song)) continue;
        const key = keyOf(song.artist);
        const count = artists.get(key) ?? 0;
        const release = albumIdentity(song);
        if (count >= artistCap || (firstPass && (count || represented(albums, release)))) continue;
        evaluated.add(song);
        if (!takeSong(song)) continue;
        selected.push(song);
        artists.set(key, count + 1);
      }
    }
    return selected;
  };

  const recommended = music(input.recommended, recommendationLimit, 2, true);
  const mix = music(input.mix, 10, Infinity, false);
  const featuredArtists = new Set([...recommended, ...mix].map(song => artistName(song.artist)));
  const discoveryOrder = <T>(items: readonly T[], credit: (item: T) => ArtistRef) => [
    ...items.filter(item => !featuredArtists.has(artistName(credit(item)))),
    ...items.filter(item => featuredArtists.has(artistName(credit(item)))),
  ];
  const shownArtists: MusicIdentity[] = [];
  const artists = take(discoveryOrder(input.artists, artist => artist), 10, item => {
    if (!editorial(item)) return false;
    const identity = withValidMbid({
      key: item.nativeId ? item.localId : `artist:${uuid(item.externalIds?.mbid) ?? artistName(item)}`,
      kind: 'artist', ids: item.externalIds, title: item.name, origin: 'home',
    });
    if (duplicates(represented(shownArtists, identity))) return false;
    shownArtists.push(identity);
    return true;
  });
  const discoveryAlbums = take(discoveryOrder(input.discoveryAlbums, album => album.artist), 10, item => editorial(item) && takeAlbum(item));
  const discoverySongs = take(discoveryOrder(input.discoverySongs, song => song.artist), 12, item => editorial(item) && takeSong(item, true));
  const library = {
    recentlyAdded: take(input.library.recentlyAdded, 10, item => editorial(item) && takeAlbum(item)),
    mostPlayed: take(input.library.mostPlayed, 10, item => editorial(item) && takeAlbum(item)),
    setAside: take(input.library.setAside, 10, item => editorial(item) && takeAlbum(item)),
  };
  return { quick, recent, recommended, mix, artists, discoveryAlbums, discoverySongs, library, omitted };
}
