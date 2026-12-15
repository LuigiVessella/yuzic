/**
 * A saved external favorite, back in the shape the rest of the app speaks.
 *
 * Like a want, a favorite is stored rather than held: the browsed record it
 * came from is long gone by the time the Preferiti collection draws its row.
 * These rebuild one record from what the favorite saved — and only for the kind
 * the caller asked for.
 *
 * **A track becomes a `Song`; nothing else does.** A `Song` is a playable
 * queue member, and the playback queue is made of tracks only, so handing a
 * saved album or artist back as a `Song` would put a zero-duration,
 * unplayable stand-in into the queue and into every row that offers to play it.
 * Those two are album and artist records, drawn by `AlbumRow` and `ArtistRow`,
 * so they go through `wantAlbum`/`wantArtist` — the saved-record rebuilders the
 * wishlist already uses — rather than through a second invention here. A caller
 * that only takes songs gets `null` and drops the entry.
 *
 * Nothing is invented, either. Identity comes out of the favorite's own
 * `localId` via `parseLocalId`, so the rebuilt record points at the same
 * catalogue entry the heart was pressed on. The favorite's external ids are the
 * *recording's*: they go on the song and nowhere else, because a recording MBID
 * written onto an artist or album reference is a different namespace claiming to
 * be the same thing — which is how one record gets matched to its own album.
 * The album a saved single belongs to is genuinely unknown, so that reference
 * carries no id and no title: `PlayingHeader` already reads an empty album as
 * "not from an album", and an invented title would make local-first matching
 * reject the library copy of this very track.
 */
import type { Album } from '@/domain/entities/Album';
import type { Artist } from '@/domain/entities/Artist';
import type { Song } from '@/domain/entities/Song';
import { makeLocalId, parseLocalId } from '@/domain/identity/LocalId';
import { integrationProvenance, type Provenance } from '@/domain/identity/Provenance';
import { normalizeExternalIds } from '@/domain/identity/ExternalIds';
import { wantAlbum, wantArtist } from '@/features/wants/wantEntity';
import type { FavoriteExternalInput } from '@/state/redux/slices/favoritesExternalSlice';

/**
 * Where the saved record came from, and what it was called there.
 *
 * A favorite whose id is not parseable has no origin to recover, so it falls
 * back to a name-only identity — the same answer `wantEntity` gives, and the
 * honest one: it carries no provider and no id.
 */
function identityOf(favorite: FavoriteExternalInput): { provenance: Provenance; nativeId: string } {
  const parsed = parseLocalId(favorite.localId);
  if (parsed) return { provenance: parsed.provenance, nativeId: parsed.nativeId };
  return { provenance: integrationProvenance('unknown'), nativeId: favorite.localId };
}

/** The playable form of a saved external track — `null` for an album or artist. */
export function favoriteExternalToSong(favorite: FavoriteExternalInput): Song | null {
  if (favorite.unit !== 'track') return null;

  const { provenance, nativeId } = identityOf(favorite);
  const cover = favorite.cover ?? { kind: 'none' as const };

  return {
    localId: favorite.localId,
    nativeId,
    provenance,
    externalIds: normalizeExternalIds(favorite.externalIds),
    title: favorite.title,
    artist: {
      // The favorite stored the credit line, not an artist record.
      localId: makeLocalId('artist', provenance, ''),
      nativeId: '',
      externalIds: {},
      name: favorite.artist,
      cover,
    },
    album: {
      // Unknown, and left unknown rather than renamed after the track.
      localId: makeLocalId('album', provenance, ''),
      nativeId: '',
      externalIds: {},
      title: '',
      cover,
    },
    cover,
    durationSeconds: 0,
    contentKind: 'song',
    genres: [],
  };
}

/** The saved external album, as the album row and its navigation need it. */
export function favoriteExternalToAlbum(favorite: FavoriteExternalInput): Album | null {
  return favorite.unit === 'album' ? wantAlbum(favorite) : null;
}

/**
 * The saved external artist, as the artist row and its navigation need it.
 *
 * A favorite's `title` is the name of the thing the heart was pressed on, and
 * its `artist` is the credit line that disambiguates it. On an artist record
 * those are the same name — which is how the artist screen stores it — so the
 * name is handed in as both, rather than letting a credit field decide what an
 * artist is called.
 */
export function favoriteExternalToArtist(favorite: FavoriteExternalInput): Artist | null {
  return favorite.unit === 'artist' ? wantArtist({ ...favorite, artist: favorite.title || favorite.artist }) : null;
}
