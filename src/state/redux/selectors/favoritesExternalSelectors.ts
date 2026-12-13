import { createSelector } from '@reduxjs/toolkit';
import { RootState } from '@/state/redux/store';
import type { LocalId } from '@/domain/identity/LocalId';

/** Tutti i Preferiti esterni del server attivo. */
export const selectFavoritesExternalForActiveServer = createSelector(
  [(s: RootState) => s.favoritesExternal.byServer, (s: RootState) => s.servers.activeServerId],
  (byServer, activeServerId) => (activeServerId ? byServer[activeServerId] ?? [] : [])
);

/**
 * Selettore curato: `selectIsFavoriteExternal(localId)(state)`.
 * True quando l'entità con quel `localId` è tra i Preferiti esterni del
 * server attivo.
 */
export const selectIsFavoriteExternal = (localId: LocalId) =>
  createSelector(
    [selectFavoritesExternalForActiveServer],
    (favorites) => favorites.some(f => f.localId === localId)
  );
