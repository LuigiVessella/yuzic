import { describe, it, expect } from '@jest/globals';
import { migrateWantsToFavorites } from './useFavoritesMigration';
import favoritesExternalReducer, { removeFavoriteExternal } from '@/state/redux/slices/favoritesExternalSlice';
import wantsReducer, { addWant, setWantJobRef } from '@/state/redux/slices/wantsSlice';
import type { Want } from '@/state/redux/slices/wantsSlice';

const serverId = 'srv:server-1';

const wantTrack: Want = {
  localId: 'local:song:ext:deezer:track-1' as any,
  externalIds: { deezerId: '1', mbid: 'mbid-1' },
  unit: 'track',
  title: 'Track One',
  artist: 'Artist One',
  cover: { kind: 'none' },
  origin: 'search',
  createdAt: 1000,
  updatedAt: 1000,
};

const wantAlbum: Want = {
  localId: 'local:album:ext:deezer:album-1' as any,
  externalIds: { deezerId: 'album-1', mbid: 'mbid-album-1' },
  unit: 'album',
  title: 'Album One',
  artist: 'Artist One',
  cover: { kind: 'none' },
  origin: 'album-page',
  createdAt: 2000,
  updatedAt: 2000,
};

const wantArtist: Want = {
  localId: 'local:artist:ext:deezer:artist-1' as any,
  externalIds: { deezerId: 'artist-1' },
  unit: 'artist',
  title: 'Artist One',
  artist: 'Artist One',
  cover: { kind: 'none' },
  origin: 'artist-page',
  createdAt: 3000,
  updatedAt: 3000,
};

describe('migrateWantsToFavorites', () => {
  it('migrates track and album wants to favorites external', () => {
    const dispatch = (action: any) => action;
    const favoriteLocalIds = new Set<string>();

    const created = migrateWantsToFavorites(
      dispatch,
      [wantTrack, wantAlbum, wantArtist],
      serverId,
      favoriteLocalIds,
      new Set()
    );

    expect(created).toBe(3);
  });

  it('creates favorite records with correct fields', () => {
    const captured: any[] = [];
    const dispatch = (action: any) => { captured.push(action); };
    const favoriteLocalIds = new Set<string>();

    migrateWantsToFavorites(dispatch, [wantTrack], serverId, favoriteLocalIds, new Set());

    expect(captured).toHaveLength(1);
    const payload = captured[0].payload;
    expect(payload.serverId).toBe(serverId);
    expect(payload.favorite.localId).toBe(wantTrack.localId);
    expect(payload.favorite.unit).toBe('track');
    expect(payload.favorite.title).toBe('Track One');
    expect(payload.favorite.externalIds).toEqual(wantTrack.externalIds);
  });

  it('is idempotent: does not recreate an already existing favorite', () => {
    const dispatch = (action: any) => action;
    const favoriteLocalIds = new Set<string>([wantTrack.localId]);

    const created = migrateWantsToFavorites(dispatch, [wantTrack], serverId, favoriteLocalIds, new Set());

    expect(created).toBe(0);
  });

  it('skips want units that are not track/album/artist', () => {
    const dispatch = (action: any) => action;
    const favoriteLocalIds = new Set<string>();
    const invalid = { ...wantTrack, unit: 'playlist' } as unknown as Want;

    const created = migrateWantsToFavorites(dispatch, [invalid], serverId, favoriteLocalIds, new Set());

    expect(created).toBe(0);
  });

  it('does not mutate the original wants', () => {
    const original = { ...wantTrack };
    const dispatch = (action: any) => action;
    const favoriteLocalIds = new Set<string>();

    migrateWantsToFavorites(dispatch, [wantTrack], serverId, favoriteLocalIds, new Set());

    expect(wantTrack).toEqual(original);
  });

  it('does not recreate a migrated favorite after removal, a new render and a restart', () => {
    let state = favoritesExternalReducer(undefined, { type: 'test/init' });
    const dispatch = (action: any) => {
      state = favoritesExternalReducer(state, action);
      return action;
    };

    expect(migrateWantsToFavorites(dispatch, [wantTrack], serverId, new Set(), new Set())).toBe(1);
    expect(state.byServer[serverId]).toHaveLength(1);

    state = favoritesExternalReducer(state, removeFavoriteExternal({ serverId, localId: wantTrack.localId }));
    expect(state.byServer[serverId]).toHaveLength(0);

    // A second render runs the effect against the still-present Want.
    expect(migrateWantsToFavorites(dispatch, [wantTrack], serverId, new Set(), new Set(state.migratedByServer[serverId]))).toBe(0);

    // A persisted/rehydrated state must make the same decision after a restart.
    state = JSON.parse(JSON.stringify(state));
    expect(migrateWantsToFavorites(dispatch, [wantTrack], serverId, new Set(), new Set(state.migratedByServer[serverId]))).toBe(0);
    expect(state.byServer[serverId]).toHaveLength(0);
  });

  it('still migrates a want saved after the pass ran', () => {
    // The tombstone is per record, not a global "migration done" flag: a new
    // Want is a new recording the user asked for, and it deserves a heart.
    const later: Want = { ...wantAlbum, localId: 'local:album:ext:deezer:album-2' as any };
    const dispatch = (action: any) => action;
    const migrated = new Set<string>([wantTrack.localId]);

    const created = migrateWantsToFavorites(
      dispatch,
      [wantTrack, later],
      serverId,
      new Set(),
      migrated,
    );

    expect(created).toBe(1);
  });

  it('leaves the wants themselves, and the Get job on them, untouched', () => {
    // The pass is additive by contract: un-favouriting is not a way to cancel a
    // request, and favouriting one must not disturb the job that is filling it.
    let wants = wantsReducer(undefined, { type: 'test/init' });
    wants = wantsReducer(wants, addWant({
      serverId,
      want: {
        localId: wantTrack.localId,
        externalIds: wantTrack.externalIds,
        unit: 'track',
        title: wantTrack.title,
        artist: wantTrack.artist,
        cover: wantTrack.cover,
        origin: wantTrack.origin,
      },
    }));
    wants = wantsReducer(wants, setWantJobRef({
      serverId,
      localId: wantTrack.localId,
      jobRef: { downloader: 'lidarr', requestedAt: 4_000 },
    }));
    const before = JSON.parse(JSON.stringify(wants));

    let favorites = favoritesExternalReducer(undefined, { type: 'test/init' });
    const dispatch = (action: any) => {
      expect(String(action.type)).toMatch(/^favoritesExternal\//);
      favorites = favoritesExternalReducer(favorites, action);
    };
    migrateWantsToFavorites(dispatch, [wantTrack], serverId, new Set(), new Set());

    expect(favorites.byServer[serverId]).toHaveLength(1);
    expect(wants).toEqual(before);
  });
});
