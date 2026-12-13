import { useSelector } from 'react-redux';
import { useStarredSongs } from '@/features/library/useStarredSongs';
import { useStarredAlbums } from '@/features/library/useStarredAlbums';
import { selectIsFavoriteExternal } from '@/state/redux/selectors/favoritesExternalSelectors';
import type { Song } from '@/domain/entities/Song';
import type { Album } from '@/domain/entities/Album';
import type { Artist } from '@/domain/entities/Artist';

/**
 * True quando la canzone è Preferita, sia che il Preferito risieda sul
 * server Jellyfin (starred) sia che sia un Preferito esterno salvato
 * localmente per il server attivo.
 *
 * Stesso contratto ovunque: Player, Playing Bar, Search, SongRow,
 * ExternalRow, Home, Playlist.
 */
export function useIsFavoriteSong(song: Song): boolean {
  const { songs: starredSongs } = useStarredSongs();
  const isFavoriteExternal = useSelector(selectIsFavoriteExternal(song.localId));
  return Boolean(starredSongs.some(s => s.localId === song.localId) || isFavoriteExternal);
}

/**
 * Stesso contratto per gli album.
 */
export function useIsFavoriteAlbum(album: Album): boolean {
  const { albums: starredAlbums } = useStarredAlbums();
  const isFavoriteExternal = useSelector(selectIsFavoriteExternal(album.localId));
  return Boolean(starredAlbums.some(a => a.localId === album.localId) || isFavoriteExternal);
}

/**
 * Per gli artisti non esiste un Preferito Jellyfin (si mette like a canzoni
 * e album, non agli artisti), quindi il Preferito artista è solo esterno.
 */
export function useIsFavoriteArtist(artist: Artist): boolean {
  const isFavoriteExternal = useSelector(selectIsFavoriteExternal(artist.localId));
  return isFavoriteExternal;
}
