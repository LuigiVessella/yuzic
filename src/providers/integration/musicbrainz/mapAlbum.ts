/**
 * MusicBrainz release-group DTO -> domain Album.
 *
 * This adapter never fetches a MusicBrainz *release* on its own — every
 * lookup (`searchReleaseGroup`, `getReleaseGroup`, ...) works in
 * release-group terms, and `getTracksForReleaseGroup` only reaches into a
 * concrete release internally to read its tracks back out. So the id this
 * mapper records is always a release-group id, and `mbidType` is always
 * `'release-group'` — never `'release'` — which matters because Cover Art
 * Archive indexes releases and release-groups under different paths.
 */
import type { Album } from '@/domain/entities/Album';
import { makeLocalId } from '@/domain/identity/LocalId';
import type { LocalId } from '@/domain/identity/LocalId';
import type { Provenance } from '@/domain/identity/Provenance';
import { artistRef, releaseGroupDetails } from './mapRefs';
import type { MbReleaseGroup } from './';

interface MapAlbumContext {
  provenance: Provenance;
  /**
   * Ids of the album's tracks, in running order, where they have been mapped.
   * Passed in rather than derived here, same contract as the Navidrome and
   * Deezer mappers — mapping an album never implies mapping its songs.
   */
  songIds?: LocalId[];
}

export function mapAlbum(dto: MbReleaseGroup, context: MapAlbumContext): Album {
  const { provenance } = context;
  const { nativeId, title, year, releaseType, cover } = releaseGroupDetails(dto);
  const firstReleaseDate = dto['first-release-date'];
  const artist = artistRef(provenance, dto['artist-credit']);

  return {
    localId: makeLocalId('album', provenance, nativeId),
    nativeId,
    provenance,
    externalIds: nativeId ? { mbid: nativeId, mbidType: 'release-group' } : {},
    // Browsing MusicBrainz's catalogue is not owning it — see mapArtist's
    // comment on why this mapper never guesses further than 'external'.
    title,
    cover,
    artist,
    year,
    // Only carried when it is finer than the year already captured above —
    // a bare 'YYYY' first-release-date says nothing releaseDate wouldn't.
    releaseDate: firstReleaseDate && firstReleaseDate.length > 4 ? firstReleaseDate : undefined,
    releaseType,
    // This adapter never requests genre/tag data for a release-group.
    genres: [],
    songIds: context.songIds ?? [],
  };
}
