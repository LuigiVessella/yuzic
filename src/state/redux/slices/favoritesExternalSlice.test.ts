import { describe, it, expect } from '@jest/globals';
import favoritesExternalReducer, {
  addFavoriteExternal,
  migrateFavoriteExternal,
  removeFavoriteExternal,
  clearFavoritesExternalForServer,
  type FavoriteExternal,
  type FavoriteExternalInput,
} from './favoritesExternalSlice';
import { removeServer } from './serversSlice';

const serverId = 'srv:server-1';
const favorite: Omit<FavoriteExternal, 'createdAt' | 'updatedAt' | 'serverId'> = {
  localId: 'local:song:ext:deezer:track-123' as any,
  externalIds: { deezerId: '123', mbid: 'mbid-1' },
  unit: 'track',
  title: 'Test Song',
  artist: 'Test Artist',
  cover: { kind: 'none' },
};

describe('favoritesExternalSlice', () => {
  it('adds a new favorite external for a server', () => {
    const state = favoritesExternalReducer(undefined, addFavoriteExternal({ serverId, favorite }));
    expect(state.byServer[serverId]).toHaveLength(1);
    expect(state.byServer[serverId][0].title).toBe('Test Song');
    expect(state.byServer[serverId][0].createdAt).toBeDefined();
    expect(state.byServer[serverId][0].updatedAt).toBeDefined();
  });

  it('is idempotent: adding the same localId updates instead of duplicating', () => {
    let state = favoritesExternalReducer(undefined, addFavoriteExternal({ serverId, favorite }));
    state = favoritesExternalReducer(state, addFavoriteExternal({ serverId, favorite: { ...favorite, title: 'Updated' } }));
    expect(state.byServer[serverId]).toHaveLength(1);
    expect(state.byServer[serverId][0].title).toBe('Updated');
  });

  it('removes a favorite external', () => {
    let state = favoritesExternalReducer(undefined, addFavoriteExternal({ serverId, favorite }));
    state = favoritesExternalReducer(state, removeFavoriteExternal({ serverId, localId: favorite.localId }));
    expect(state.byServer[serverId]).toHaveLength(0);
  });

  it('clears all favorites for a server', () => {
    let state = favoritesExternalReducer(undefined, addFavoriteExternal({ serverId, favorite }));
    state = favoritesExternalReducer(state, clearFavoritesExternalForServer({ serverId }));
    expect(state.byServer[serverId]).toEqual([]);
  });

  it('isolates favorites per server', () => {
    const otherServer = 'srv:server-2';
    let state = favoritesExternalReducer(undefined, addFavoriteExternal({ serverId, favorite }));
    state = favoritesExternalReducer(state, addFavoriteExternal({ serverId: otherServer, favorite }));
    expect(state.byServer[serverId]).toHaveLength(1);
    expect(state.byServer[otherServer]).toHaveLength(1);
  });

  it('removes server favorites when server is removed', () => {
    let state = favoritesExternalReducer(undefined, addFavoriteExternal({ serverId, favorite }));
    state = favoritesExternalReducer(state, removeServer(serverId));
    expect(state.byServer[serverId]).toBeUndefined();
  });
});

/**
 * The migration marker is what stops the one-time pass from running again, so
 * its lifetime is the whole contract: persisted, immune to every removal that
 * was a user decision, and dropped only with the server it was written for.
 */
describe('favoritesExternalSlice — migration marker', () => {
  const migrate = (over: Partial<FavoriteExternalInput> = {}, forServer = serverId) =>
    migrateFavoriteExternal({
      serverId: forServer,
      favorite: { ...favorite, ...over } as FavoriteExternalInput,
    });

  it('writes the record and its tombstone together', () => {
    const state = favoritesExternalReducer(undefined, migrate());
    expect(state.byServer[serverId]).toHaveLength(1);
    expect(state.migratedByServer[serverId]).toEqual([favorite.localId]);
  });

  it('keeps one tombstone however often the same want is migrated', () => {
    let state = favoritesExternalReducer(undefined, migrate());
    state = favoritesExternalReducer(state, migrate({ title: 'Seen again' }));
    state = favoritesExternalReducer(state, migrate({ title: 'And again' }));
    expect(state.migratedByServer[serverId]).toEqual([favorite.localId]);
    expect(state.byServer[serverId]).toHaveLength(1);
  });

  it('survives removing the favorite, so the old want cannot come back', () => {
    let state = favoritesExternalReducer(undefined, migrate());
    state = favoritesExternalReducer(state, removeFavoriteExternal({ serverId, localId: favorite.localId }));
    expect(state.byServer[serverId]).toHaveLength(0);
    expect(state.migratedByServer[serverId]).toEqual([favorite.localId]);
  });

  it('survives clearing the server list for the same reason', () => {
    let state = favoritesExternalReducer(undefined, migrate());
    state = favoritesExternalReducer(state, clearFavoritesExternalForServer({ serverId }));
    expect(state.byServer[serverId]).toEqual([]);
    expect(state.migratedByServer[serverId]).toEqual([favorite.localId]);
  });

  it('is scoped to the server that was migrated', () => {
    const otherServer = 'srv:server-2';
    let state = favoritesExternalReducer(undefined, migrate());
    state = favoritesExternalReducer(state, migrate(
      { localId: 'local:song:ext:deezer:track-456' as any },
      otherServer,
    ));
    expect(state.migratedByServer[serverId]).toEqual([favorite.localId]);
    expect(state.migratedByServer[otherServer]).toEqual(['local:song:ext:deezer:track-456']);
  });

  it('goes away with the server, which starts the pass clean again', () => {
    let state = favoritesExternalReducer(undefined, migrate());
    state = favoritesExternalReducer(state, removeServer(serverId));
    expect(state.migratedByServer[serverId]).toBeUndefined();
  });
});
