import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { removeServer } from '@/state/redux/slices/serversSlice';
import type { LocalId } from '@/domain/identity/LocalId';
import type { ExternalIds } from '@/domain/identity/ExternalIds';
import type { CoverSource } from '@/domain/entities/Cover';

export type FavoriteUnit = 'track' | 'album' | 'artist';

/**
 * An external entity saved as Favorite, scoped to the active library server.
 * It is deliberately local to this device: no provider, Jellyfin or Hub call.
 */
export interface FavoriteExternal {
  localId: LocalId;
  externalIds?: ExternalIds;
  unit: FavoriteUnit;
  title: string;
  artist: string;
  cover?: CoverSource;
  serverId: string;
  createdAt: number;
  updatedAt: number;
}

export type FavoriteExternalInput = Omit<FavoriteExternal, 'createdAt' | 'updatedAt' | 'serverId'>;

interface FavoritesExternalState {
  byServer: Record<string, FavoriteExternal[]>;
  /**
   * Wants already seen by the one-time migration. These are deliberately not
   * removed with a Favorite: absence is a user decision, not a reason to run
   * the migration again on the next render or cold start.
   */
  migratedByServer: Record<string, LocalId[]>;
}

const initialState: FavoritesExternalState = {
  byServer: {},
  migratedByServer: {},
};

type ServerRef = { serverId: string };

function addFavoriteToState(
  state: FavoritesExternalState,
  serverId: string,
  favorite: FavoriteExternalInput,
) {
  const existing = state.byServer[serverId] ?? [];
  const now = Date.now();
  const index = existing.findIndex(f => f.localId === favorite.localId);
  if (index === -1) {
    state.byServer[serverId] = [
      ...existing,
      { ...favorite, serverId, createdAt: now, updatedAt: now },
    ];
    return;
  }
  const current = existing[index];
  const updated = [...existing];
  updated[index] = { ...current, ...favorite, serverId, createdAt: current.createdAt, updatedAt: now };
  state.byServer[serverId] = updated;
}

const favoritesExternalSlice = createSlice({
  name: 'favoritesExternal',
  initialState,
  reducers: {
    addFavoriteExternal(state, action: PayloadAction<ServerRef & { favorite: FavoriteExternalInput }>) {
      const { serverId, favorite } = action.payload;
      addFavoriteToState(state, serverId, favorite);
    },
    migrateFavoriteExternal(state, action: PayloadAction<ServerRef & { favorite: FavoriteExternalInput }>) {
      const { serverId, favorite } = action.payload;
      const migrated = state.migratedByServer[serverId] ?? [];
      if (!migrated.includes(favorite.localId)) {
        state.migratedByServer[serverId] = [...migrated, favorite.localId];
      }
      addFavoriteToState(state, serverId, favorite);
    },
    removeFavoriteExternal(state, action: PayloadAction<ServerRef & { localId: LocalId }>) {
      const { serverId, localId } = action.payload;
      const existing = state.byServer[serverId];
      if (!existing) return;
      state.byServer[serverId] = existing.filter(f => f.localId !== localId);
    },
    clearFavoritesExternalForServer(state, action: PayloadAction<ServerRef>) {
      state.byServer[action.payload.serverId] = [];
      // Migration tombstones survive an explicit clear for the same reason they
      // survive an individual removal: old wants must not be reintroduced.
    },
  },
  extraReducers: builder => {
    builder.addCase(removeServer, (state, action) => {
      delete state.byServer[action.payload];
      delete state.migratedByServer[action.payload];
    });
  },
});

export const {
  addFavoriteExternal,
  migrateFavoriteExternal,
  removeFavoriteExternal,
  clearFavoritesExternalForServer,
} = favoritesExternalSlice.actions;

export default favoritesExternalSlice.reducer;
