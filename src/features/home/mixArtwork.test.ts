import type { Song } from '@/domain/entities/Song';
import { missingCover } from '@/domain/entities/Cover';
import { makeLocalId } from '@/domain/identity/LocalId';
import { integrationProvenance, serverProvenance } from '@/domain/identity/Provenance';

import { artworkSongs, collageKey } from './mixArtwork';

const outside = integrationProvenance('listenbrainz');
const library = serverProvenance('server-A');

/**
 * A mix member, built the way `candidateSong` builds a discovered pick: an
 * album whose `nativeId` is empty until the release is identified, and the same
 * cover on the track and on the album.
 */
function pick(options: {
  recording: string;
  albumNativeId?: string;
  albumTitle?: string;
  origin?: Song['provenance'];
  cover?: Song['cover'];
  albumCover?: Song['album']['cover'];
}): Song {
  const origin = options.origin ?? outside;
  const albumId = options.albumNativeId ?? '';
  const cover = options.cover ?? { kind: 'none' as const };
  return {
    localId: makeLocalId('song', origin, options.recording),
    nativeId: options.recording,
    provenance: origin,
    externalIds: {},
    title: `Track ${options.recording}`,
    artist: {
      localId: makeLocalId('artist', origin, 'a1'),
      nativeId: 'a1',
      externalIds: {},
      name: 'Guè',
      cover: { kind: 'none' },
    },
    album: {
      localId: makeLocalId('album', origin, albumId),
      nativeId: albumId,
      externalIds: {},
      title: options.albumTitle ?? 'Madreperla',
      cover: options.albumCover ?? cover,
    },
    cover,
    durationSeconds: 228,
    contentKind: 'song',
    genres: [],
  };
}

const sameArt = (n: string) => ({ kind: 'url' as const, url: `https://cd.example/${n}.jpg` });

describe('mixArtwork', () => {
  it('keeps one tile for two tracks of the same unidentified release', () => {
    // The 6 December collaudo: *Madreperla* filled two squares of one collage.
    // Both picks came from the same outside album, which nothing had matched
    // yet, so their album ids were empty and each was keyed by its own
    // recording — while both drew the same picture.
    const songs = [
      pick({ recording: 'r1', cover: sameArt('madreperla') }),
      pick({ recording: 'r2', cover: sameArt('madreperla') }),
    ];

    expect(collageKey(songs[0])).toBe(collageKey(songs[1]));
    expect(artworkSongs(songs).map(song => song.nativeId)).toEqual(['r1']);
  });

  it('keeps one tile when the library album and the picked cover are the same picture', () => {
    const songs = [
      pick({ recording: 'r1', origin: library, albumNativeId: 'al-1', cover: sameArt('same') }),
      pick({ recording: 'r2', albumNativeId: 'al-2', cover: sameArt('same') }),
    ];

    expect(artworkSongs(songs)).toHaveLength(1);
  });

  it('holds one place for two gaps naming the same album', () => {
    // Nothing has resolved yet, so there is no picture to compare — but two
    // tiles seeded from one subject paint one stand-in, and belong together.
    const songs = [
      pick({ recording: 'r1', albumTitle: 'Caos', cover: missingCover({ kind: 'album', title: 'Caos', artistName: 'Fabri Fibra' }) }),
      pick({ recording: 'r2', albumTitle: 'Caos', cover: missingCover({ kind: 'album', title: 'Caos', artistName: 'Fabri Fibra' }) }),
    ];

    expect(artworkSongs(songs)).toHaveLength(1);
  });

  it('keeps distinct albums that really do have distinct art', () => {
    const songs = [
      pick({ recording: 'r1', albumNativeId: 'al-1', origin: library, cover: { kind: 'jellyfin', itemId: 'i1' } }),
      pick({ recording: 'r2', albumNativeId: 'al-2', origin: library, cover: { kind: 'jellyfin', itemId: 'i2' } }),
    ];

    expect(artworkSongs(songs).map(song => song.nativeId)).toEqual(['r1', 'r2']);
  });

  it('leaves out a track with nothing to show at all', () => {
    expect(artworkSongs([pick({ recording: 'r1' })])).toEqual([]);
  });

  it('fills four tiles and stops there', () => {
    const songs = Array.from({ length: 6 }, (_, i) =>
      pick({ recording: `r${i}`, albumNativeId: `al-${i}`, origin: library, cover: sameArt(`a${i}`) }));

    expect(artworkSongs(songs)).toHaveLength(4);
  });
});
