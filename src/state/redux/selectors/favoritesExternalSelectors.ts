import { createSelector } from '@reduxjs/toolkit';
import { RootState } from '@/state/redux/store';
import type { LocalId } from '@/domain/identity/LocalId';

/** Tutti i Preferiti esterni del server attivo. */
export const selectFavoritesExternalForActiveServer = createSelector(
  [(s: RootState) => s.favoritesExternal?.byServer, (s: RootState) => s.servers?.activeServerId],
  (byServer, activeServerId) => (activeServerId ? byServer?.[activeServerId] ?? [] : [])
);

/**
 * Selettore curato: `selectIsFavoriteExternal(localId)(state)`.
 * True quando l'entità con quel `localId` è tra i Preferiti esterni del
 * server attivo. Accetta `undefined` (es. entità ancora non nota) e restituisce
 * false in quel caso.
 */
export const selectIsFavoriteExternal = (localId: LocalId | undefined) =>
  createSelector(
    [selectFavoritesExternalForActiveServer],
    (favorites) => {
      if (!localId) return false;
      return favorites.some(f => f.localId === localId);
    }
  );

/** Wants already handled by the one-time migration, including removed Favorites. */
export const selectMigratedFavoriteIdsForActiveServer = createSelector(
  [(s: RootState) => s.favoritesExternal?.migratedByServer, (s: RootState) => s.servers?.activeServerId],
  (migratedByServer, activeServerId) => (activeServerId ? migratedByServer?.[activeServerId] ?? [] : [])
);
