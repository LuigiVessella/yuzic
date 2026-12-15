import { favoriteExternalToSong } from './favoriteExternalToSong';
import type { FavoriteExternal } from '@/state/redux/slices/favoritesExternalSlice';

const base: Omit<FavoriteExternal, 'createdAt' | 'updatedAt' | 'serverId'> = {
  localId: 'local:song:ext:deezer:track-1' as FavoriteExternal['localId'],
  externalIds: { deezerId: 'track-1', mbid: 'recording-1' },
  unit: 'track',
  title: 'A track',
  artist: 'An artist',
  cover: { kind: 'none' },
};

describe('favoriteExternalToSong', () => {
  it('keeps a track as a track with its own identity', () => {
    const song = favoriteExternalToSong(base);

    expect(song).not.toBeNull();
    expect(song?.localId).toBe(base.localId);
    expect(song?.contentKind).toBe('song');
    expect(song?.externalIds).toEqual(base.externalIds);
  });

  it.each([
    ['album', 'local:album:ext:deezer:album-1'],
    ['artist', 'local:artist:ext:deezer:artist-1'],
  ])('returns null for a %s instead of fabricating a zero-duration Song', (unit, localId) => {
    const favorite = { ...base, unit, localId } as FavoriteExternal;

    expect(favoriteExternalToSong(favorite)).toBeNull();
  });
});
