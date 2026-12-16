/**
 * Route params -> one canonical playlist -> one `PlaylistScreenModel`.
 *
 * Mirrors `useArtistScreenModel`/`useAlbumScreenModel`: identity resolution
 * (`playlistRepository.getPlaylist`, which relates the fetched playlist to
 * whatever is already loaded in the library — same reasoning as
 * `songRepository.getSong`) and the offline-first fallback both happen here,
 * once, instead of the screen re-deriving them. `origin` is the answer to
 * "where did this playlist come from" — see `playlistOrigin.ts` — computed
 * from the entity's own `provenance`/`isOwned` rather than inferred from its
 * title.
 */
import { useCallback, useMemo } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSelector } from 'react-redux';
import type { Album } from '@/domain/entities/Album';
import type { Artist } from '@/domain/entities/Artist';
import type { Playlist } from '@/domain/entities/Playlist';
import type { Song } from '@/domain/entities/Song';
import type { PlaylistDetail } from '@/domain/entities/Detail';
import { useApi } from '@/providers/registry/useApi';
import { QueryKeys } from '@/state/query/queryKeys';
import { staleTime } from '@/state/query/staleTime';
import { selectActiveServer } from '@/state/redux/selectors/serversSelectors';
import { hasValue, useOfflineFirstQuery } from '@/state/query/useOfflineFirstQuery';
import { usePlaylists } from '@/features/playlist/usePlaylists';
import { useCatalogStore } from '@/features/library/useCatalogStore';
import { songsByTrackIds } from '@/features/library/catalogStore';
import { useDownloadState } from '@/features/offline/DownloadContext';
import { getPlaylist } from './playlistRepository';
import { resolvePlaylistOrigin, type PlaylistOrigin } from './playlistOrigin';
import { FAVORITES_ID } from '@/constants/favorites';
import { useStarredSongs } from '@/features/library/useStarredSongs';
import { selectFavoritesExternalForActiveServer } from '@/state/redux/selectors/favoritesExternalSelectors';
import {
  favoriteExternalToAlbum,
  favoriteExternalToArtist,
  favoriteExternalToSong,
} from '@/features/favorites/favoriteExternalToSong';
import { sharedIdentifier } from '@/domain/identity/matching';
import { musicMatch, songIdentity, type MusicIdentity } from '@/domain/identity/musicIdentity';
import { serverProvenance } from '@/domain/identity/Provenance';
import { makeLocalId } from '@/domain/identity/LocalId';
import i18n from '@/i18n';
import type { FavoriteExternal } from '@/state/redux/slices/favoritesExternalSlice';

export type PlaylistRouteParams = {
  id: string;
};

/**
 * The Favorites collection is a projection, not a playlist the server holds, so
 * it carries the kinds no playlist can: a saved album and a saved artist.
 *
 * `songs` stays tracks only — it is what "play" queues — and the other two are
 * what the album and artist rows render and navigate with.
 */
export type PlaylistScreenModel = {
  status: 'loading' | 'not-found' | 'error' | 'ready';
  playlist: Playlist | null;
  /** The playlist's tracks, in playlist order — see `PlaylistDetail`. */
  songs: Song[];
  songsLoading: boolean;
  /** A playlist's membership was never synced list-wide — only its metadata
   *  is, so a degraded playlist that was never opened online goes to the
   *  local reconstruction: the playlist's own `songIds`, or the downloaded
   *  collection's tracks, both against the catalog. */
  degraded: boolean;
  /** Where this playlist came from — `null` until the playlist itself is
   *  known. */
  origin: PlaylistOrigin | null;
  /** Only the Favorites collection has these; every other playlist is a list
   *  of tracks and leaves them absent. */
  albums?: Album[];
  artists?: Artist[];
};

/** A server playlist is a list of tracks, so those two halves stay absent there. */
type FavoritesDetail = PlaylistDetail & { albums?: Album[]; artists?: Artist[] };

/**
 * One row per recording, in the shape the row can actually use.
 *
 * The heart was pressed on a browsed record, so a favorite of a track the
 * library already holds arrives as a second copy of the same recording with a
 * different `LocalId`. Two rows for one song, and a queue that plays it twice,
 * is what the collection looked like before this existed. Identity decides the
 * merge — `musicMatch` for a track (it is the rule that already refuses to call
 * a live take the studio recording), `sharedIdentifier` for an album or artist
 * (an id namespace, so a release-group id cannot answer to a release id) — and
 * never a title, which is how two different songs by a generic name got merged.
 *
 * The library's own copy always wins the row: it is the one that plays in full,
 * and it is what the heart on the server writes. The external record is not
 * deleted for being redundant — it stays in the saved collection, so the
 * favorite survives the library copy leaving it.
 */
function buildFavoritesDetail(
  serverId: string,
  starredSongs: Song[],
  starredAlbums: Album[],
  favoritesExternal: FavoriteExternal[],
): FavoritesDetail {
  const songKeys: MusicIdentity[] = [];
  const songs: Song[] = [];
  const albumKeys: Album['externalIds'][] = [];
  const albums: Album[] = [];
  const artistKeys: Artist['externalIds'][] = [];
  const artists: Artist[] = [];
  const seen = new Set<string>();

  const addSong = (song: Song) => {
    if (seen.has(song.localId)) return;
    const identity = songIdentity(song);
    if (songKeys.some(known => musicMatch(known, identity))) return;
    seen.add(song.localId);
    songKeys.push(identity);
    songs.push(song);
  };

  const addAlbum = (album: Album) => {
    if (seen.has(album.localId)) return;
    if (albumKeys.some(known => sharedIdentifier(known, album.externalIds))) return;
    seen.add(album.localId);
    albumKeys.push(album.externalIds);
    albums.push(album);
  };

  const addArtist = (artist: Artist) => {
    if (seen.has(artist.localId)) return;
    if (artistKeys.some(known => sharedIdentifier(known, artist.externalIds))) return;
    seen.add(artist.localId);
    artistKeys.push(artist.externalIds);
    artists.push(artist);
  };

  starredSongs.forEach(addSong);
  starredAlbums.forEach(addAlbum);
  for (const favorite of favoritesExternal) {
    const track = favoriteExternalToSong(favorite);
    if (track) addSong(track);
    const album = favoriteExternalToAlbum(favorite);
    if (album) addAlbum(album);
    const artist = favoriteExternalToArtist(favorite);
    if (artist) addArtist(artist);
  }

  const playlist: Playlist = {
    localId: makeLocalId('playlist', serverProvenance(serverId), FAVORITES_ID),
    nativeId: FAVORITES_ID,
    provenance: serverProvenance(serverId),
    externalIds: {},
    title: i18n.t('playlist.favoritesTitle'),
    cover: { kind: 'special', name: 'heart' },
    isOwned: true,
    // The queue is made of tracks, so membership lists tracks and nothing else.
    songIds: songs.map(song => song.localId),
    // `songCount` is the playlist's track count (see `Playlist.songCount`):
    // albums and artists sit beside the tracks in the collection but are not
    // queue members, so they are not counted here.
    songCount: songs.length,
  };
  return { playlist, songs, albums, artists };
}

export function usePlaylistScreenModel(params: PlaylistRouteParams): PlaylistScreenModel {
  const { id } = params;
  const api = useApi();
  const activeServer = useSelector(selectActiveServer);
  const serverId = activeServer?.id;
  const { playlists: libraryPlaylists } = usePlaylists();
  const { songs: starredSongs, albums: starredAlbums } = useStarredSongs();
  const favoritesExternal = useSelector(selectFavoritesExternalForActiveServer);
  const store = useCatalogStore();
  const { getAllDownloadedCollections } = useDownloadState();
  const downloadedCollections = getAllDownloadedCollections();

  // Computed once for both halves of the offline-first pair: the fallback and
  // the query answer are the same projection, and were written out twice.
  const favorites = useMemo(
    () => (id === FAVORITES_ID && serverId
      ? buildFavoritesDetail(serverId, starredSongs, starredAlbums ?? [], favoritesExternal)
      : null),
    [id, serverId, starredSongs, starredAlbums, favoritesExternal],
  );

  const fallbackPlaylist = useMemo(() => {
    // La playlist sintetica Preferiti è una proiezione mista: anche offline
    // deve mostrare le canzoni starred del server (dalla cache query), gli
    // album starred e i Preferiti esterni (da MMKV) salvati per tipo.
    if (favorites) return favorites;

    const playlist = store.playlistByNativeId.get(id);
    if (!playlist) return undefined;
    // The playlist without a server fetch of its tracks. A server playlist's
    // membership is not in the catalog's playlist record — a listing maps no
    // tracks — so an offline open used to show the playlist and an empty
    // list. Two local sources put the songs back: the playlist's own
    // `songIds` when it has them (a generated or favorites playlist), and
    // otherwise the downloaded collection's `trackIds` in playlist order,
    // each resolved against the catalog, which holds every track — so a
    // fully downloaded playlist keeps its songs visible with the server
    // unreachable. Same shape as `useAlbum`, whose songs come out of the
    // catalog by album id instead.
    const songs = playlist.songIds.length
      ? songsByTrackIds(store, playlist.songIds)
      : songsByTrackIds(
          store,
          downloadedCollections.find(entry => entry.type === 'playlist' && entry.id === id)?.trackIds ?? [],
        );
    return { playlist, songs };
  }, [store, id, downloadedCollections, favorites]);

  const query = useOfflineFirstQuery<FavoritesDetail | null>({
    queryKey: [QueryKeys.Playlist, serverId, id],
    queryFn: async () => {
      // La playlist sintetica Preferiti è una proiezione mista: non passa
      // per l'adapter del server, che conosce solo le starred di quel server.
      if (favorites) return favorites;
      return getPlaylist({ kind: 'server', nativeId: id }, { api: api.playlists, libraryPlaylists });
    },
    enabled: !!serverId && !!id,
    staleTime: staleTime.playlists,
    emptyValue: null,
    hasData: hasValue,
    // The playlist with the songs reconstructed locally — `fallbackPlaylist`
    // — for a screen opened while the server cannot be asked.
    fallbackValue: fallbackPlaylist,
  });

  // Ask the server again each time the screen is opened.
  //
  // The list of playlists is refreshed on focus by the route (`syncPlaylists`),
  // but a playlist's *tracks* live in this query, at the catalog's
  // `staleTime: Infinity` — so a song added from another client, or from the
  // server's own web UI, never appeared until the half-hourly sync came round.
  // Offline the refetch is skipped: the cached detail is already the answer.
  const { refetch } = query.query;
  const offline = query.isOffline || query.serverUnreachable;
  useFocusEffect(
    useCallback(() => {
      if (!offline && serverId && id) void refetch();
    }, [offline, serverId, id, refetch]),
  );

  const playlist = query.data?.playlist ?? null;
  const songs = query.data?.songs ?? [];

  const origin = useMemo(() => (playlist ? resolvePlaylistOrigin(playlist) : null), [playlist]);

  const status: PlaylistScreenModel['status'] = (() => {
    if (query.isLoading) return 'loading';
    if (!playlist) return query.error ? 'error' : 'not-found';
    return 'ready';
  })();

  return {
    status,
    playlist,
    songs,
    songsLoading: query.query.isFetching && songs.length === 0,
    degraded: query.degraded,
    origin,
    albums: query.data?.albums,
    artists: query.data?.artists,
  };
}
