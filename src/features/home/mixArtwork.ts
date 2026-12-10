import type { CoverSource } from '@/domain/entities/Cover';
import { coverSubjectKey } from '@/domain/entities/Cover';
import type { Song } from '@/domain/entities/Song';
import { coverIdentity } from '@/providers/registry/covers';

import { hasHomeArtwork } from './homeFeed';

/**
 * Which tile a song would paint, as one string.
 *
 * Two songs answering the same string are the same picture, which is what the
 * mix's collage must not show twice. The answer comes from the *resolved* cover
 * rather than the filed one: a mix is assembled from the library and from
 * discovered picks, and one album reaches this list as two different
 * `CoverSource`s — a Jellyfin item id and an archive URL, or a track cover that
 * resolves to its album's — none of which an entity id can see.
 *
 * A cover that has resolved to nothing yet falls back to what it is *about*, so
 * a pending album holds one place rather than two, and only a song with no
 * album and no subject at all counts as itself.
 */
export function collageKey(song: Song): string {
  const subject = (source?: CoverSource) =>
    source && source.kind === 'none' && source.subject ? coverSubjectKey(source.subject) : null;
  return coverIdentity(song.cover)
    ?? coverIdentity(song.album.cover)
    ?? subject(song.cover)
    ?? subject(song.album.cover)
    ?? (song.album.nativeId ? song.album.localId : song.localId);
}

/**
 * Which of the mix's songs may stand in the collage, four at most.
 *
 * Four tiles of one size, so two of them showing one picture does not read as
 * "two albums that look alike" — it reads as a bug, and on the device it was
 * exactly that: one album twice in the same square. The key that let it through
 * was the album's when there was one and the song's otherwise, and a discovered
 * pick carries an empty `nativeId` until it is matched, so two tracks from one
 * outside album each fell back to their own id and each passed.
 */
export function artworkSongs(songs: Song[]): Song[] {
  const seen = new Set<string>();
  return songs.filter(song => {
    if (!hasHomeArtwork(song.cover) && !hasHomeArtwork(song.album.cover)) return false;
    const key = collageKey(song);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 4);
}
