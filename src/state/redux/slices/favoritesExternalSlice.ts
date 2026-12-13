import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { removeServer } from '@/state/redux/slices/serversSlice';
import type { LocalId } from '@/domain/identity/LocalId';
import type { ExternalIds } from '@/domain/identity/ExternalIds';
import type { CoverSource } from '@/domain/entities/Cover';

export type FavoriteUnit = 'track' | 'album' | 'artist';

/**
 * Un Preferito esterno: un'entità non Jellyfin (Deezer, MusicBrainz, ecc.)
 * che l'utente ha segnato come Preferito senza possederla ancora in libreria.
 *
 * I Preferiti esterni vivono solo sul dispositivo, isolati per server attivo.
 * Non vengono sincronizzati con Jellyfin né con alcun provider esterno: un
 * Preferito esterno salvato su un dispositivo non appare automaticamente su
 * un altro dispositivo dello stesso account. Questo è il limite di
 * sincronizzazione noto e documentato.
 *
 * `localId` è la chiave di deduplicazione per server: due entità con lo
 * stesso `localId` sono lo stesso Preferito esterno. `externalIds` (mbid,
 * isrc, deezerId, ...) è il riferimento esterno usato per il riconoscimento
 * dopo un'acquisizione; non è mai usato da solo come prova di identità tra
 * provider diversi.
 */
export interface FavoriteExternal {
  localId: LocalId;
  externalIds?: ExternalIds;
  unit: FavoriteUnit;
  title: string;
  artist: string;
  cover?: CoverSource;
  /** Server attivo al momento del salvataggio; usato per l'isolamento per server. */
  serverId: string;
  createdAt: number;
  updatedAt: number;
}

interface FavoritesExternalState {
  byServer: Record<string, FavoriteExternal[]>;
}

const initialState: FavoritesExternalState = {
  byServer: {},
};

type ServerRef = { serverId: string };

const favoritesExternalSlice = createSlice({
  name: 'favoritesExternal',
  initialState,
  reducers: {
    addFavoriteExternal(
      state,
      action: PayloadAction<ServerRef & { favorite: Omit<FavoriteExternal, 'createdAt' | 'updatedAt'> }>
    ) {
      const { serverId, favorite } = action.payload;
      const existing = state.byServer[serverId] ?? [];
      const now = Date.now();
      const index = existing.findIndex(f => f.localId === favorite.localId);
      if (index === -1) {
        state.byServer[serverId] = [...existing, { ...favorite, createdAt: now, updatedAt: now }];
      } else {
        const current = existing[index];
        const updated = [...existing];
        updated[index] = { ...current, ...favorite, createdAt: current.createdAt, updatedAt: now };
        state.byServer[serverId] = updated;
      }
    },
    removeFavoriteExternal(state, action: PayloadAction<ServerRef & { localId: LocalId }>) {
      const { serverId, localId } = action.payload;
      const existing = state.byServer[serverId];
      if (!existing) return;
      state.byServer[serverId] = existing.filter(f => f.localId !== localId);
    },
    clearFavoritesExternalForServer(state, action: PayloadAction<ServerRef>) {
      state.byServer[action.payload.serverId] = [];
    },
  },
  /**
   * Dimentica i Preferiti esterni di un server che l'utente ha rimosso.
   * Wired all'azione come gli altri slice, per non lasciare orfani.
   */
  extraReducers: builder => {
    builder.addCase(removeServer, (state, action) => {
      delete state.byServer[action.payload];
    });
  },
});

export const {
  addFavoriteExternal,
  removeFavoriteExternal,
  clearFavoritesExternalForServer,
} = favoritesExternalSlice.actions;

export default favoritesExternalSlice.reducer;
