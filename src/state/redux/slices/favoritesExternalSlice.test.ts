import { describe, it, expect } from '@jest/globals';
import favoritesExternalReducer, {
  addFavoriteExternal,
  removeFavoriteExternal,
  clearFavoritesExternalForServer,
  type FavoriteExternal,
} from './favoritesExternalSlice';

const serverId = 'srv:server-1';
const favorite: Omit<FavoriteExternal, 'createdAt' | 'updatedAt'> = {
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
    state = favoritesExternalReducer(state, { type: '@@servers/removeServer', payload: serverId } as any);
    expect(state.byServer[serverId]).toBeUndefined();
  });
});
