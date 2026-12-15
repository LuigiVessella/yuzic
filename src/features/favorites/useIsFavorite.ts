import { useSelector } from 'react-redux';
import { useStarredAlbums } from '@/features/library/useStarredAlbums';
import { selectIsFavoriteExternal } from '@/state/redux/selectors/favoritesExternalSelectors';
import type { Album } from '@/domain/entities/Album';
import type { Artist } from '@/domain/entities/Artist';

/**
 * Stesso contratto per gli album.
 *
 * A song is deliberately absent here: a recording can be kept in two places at
 * once, so its heart reads and writes through `useFavoriteRecord` and
 * `useSongFavorite` rather than through a per-kind boolean that was the second
 * answer to one question.
 */
export function useIsFavoriteAlbum(album: Album | null): boolean {
  const { albums: starredAlbums } = useStarredAlbums();
  const isFavoriteExternal = useSelector(selectIsFavoriteExternal(album?.localId));
  if (!album) return false;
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
