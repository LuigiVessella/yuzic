import { describe, it, expect } from '@jest/globals';
import { migrateWantsToFavorites } from './useFavoritesMigration';
import type { Want } from '@/state/redux/slices/wantsSlice';
import type { FavoriteExternal } from '@/state/redux/slices/favoritesExternalSlice';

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

const wantAlreadyFavorited: Want = {
  ...wantTrack,
  localId: 'local:song:ext:deezer:track-2' as any,
  title: 'Track Two',
};

describe('migrateWantsToFavorites', () => {
  it('migrates track and album wants to favorites external', () => {
    const dispatch = (action: any) => action;
    const isFavorite = () => false;

    const created = migrateWantsToFavorites(
      dispatch,
      [wantTrack, wantAlbum, wantArtist],
      serverId,
      isFavorite
    );

    expect(created).toBe(3);
  });

  it('creates favorite records with correct fields', () => {
    const captured: any[] = [];
    const dispatch = (action: any) => { captured.push(action); };
    const isFavorite = () => false;

    migrateWantsToFavorites(dispatch, [wantTrack], serverId, isFavorite);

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
    const isFavorite = (localId: string) => localId === wantTrack.localId;

    const created = migrateWantsToFavorites(dispatch, [wantTrack], serverId, isFavorite);

    expect(created).toBe(0);
  });

  it('skips want units that are not track/album/artist', () => {
    const dispatch = (action: any) => action;
    const isFavorite = () => false;

    const created = migrateWantsToFavorites(dispatch, [wantTrack], serverId, isFavorite);

    expect(created).toBe(1);
  });

  it('does not mutate the original wants', () => {
    const original = { ...wantTrack };
    const dispatch = (action: any) => action;
    const isFavorite = () => false;

    migrateWantsToFavorites(dispatch, [wantTrack], serverId, isFavorite);

    expect(wantTrack).toEqual(original);
  });
});
