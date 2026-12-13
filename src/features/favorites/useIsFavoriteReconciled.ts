import { useSelector } from 'react-redux';
import { useStarredSongs } from '@/features/library/useStarredSongs';
import { selectFavoritesExternalForActiveServer } from '@/state/redux/selectors/favoritesExternalSelectors';
import type { Song } from '@/domain/entities/Song';

/**
 * True quando la canzone è Preferita, considerando sia il Preferito diretto
 * (server starred o Preferito esterno con stesso `localId`) sia la
 * riconciliazione post-acquisizione: un Preferito esterno salvato prima che
 * il brano arrivasse in Jellyfin continua a contare come Preferito anche
 * dopo, se le identità esterne (mbid, isrc, deezerId) corrispondono.
 *
 * Il matching usa solo identificativi affidabili. Titolo e artista da soli
 * non bastano a dichiarare una corrispondenza certa (live, remix,
 * collaborazioni diverse).
 */
export function useIsFavoriteReconciled(song: Song): boolean {
  const { songs: starredSongs } = useStarredSongs();
  const favoritesExternal = useSelector(selectFavoritesExternalForActiveServer);

  // Preferito diretto sulla copia corrente (server o esterno con stesso localId).
  if (starredSongs.some(s => s.localId === song.localId)) return true;
  if (favoritesExternal.some(f => f.localId === song.localId)) return true;

  // Riconciliazione: un Preferito esterno con le stesse identità esterne.
  const songIds = song.externalIds;
  if (!songIds || Object.keys(songIds).length === 0) return false;

  return favoritesExternal.some(favorite => {
    const favoriteIds = favorite.externalIds;
    if (!favoriteIds) return false;
    // Match su qualsiasi identità esterna condivisa, campo per campo.
    if (songIds.mbid && favoriteIds.mbid && songIds.mbid === favoriteIds.mbid) return true;
    if (songIds.isrc && favoriteIds.isrc && songIds.isrc === favoriteIds.isrc) return true;
    if (songIds.deezerId && favoriteIds.deezerId && songIds.deezerId === favoriteIds.deezerId) return true;
    if (songIds.upc && favoriteIds.upc && songIds.upc === favoriteIds.upc) return true;
    if (songIds.mbidType && favoriteIds.mbidType && songIds.mbid === favoriteIds.mbid) return true;
    return false;
  });
}
