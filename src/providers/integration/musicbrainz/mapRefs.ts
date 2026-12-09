/**
 * The artist and album references embedded in MusicBrainz release-group and
 * track payloads.
 *
 * MusicBrainz names a neighbour through an "artist credit" — a list, because
 * a work can be credited to several artists, but this app only surfaces the
 * primary one, same as it does for every other provider. An album reference
 * is built straight from the release-group DTO it was resolved from, since
 * that is the only shape a MusicBrainz release-group ever names itself with.
 */
import type { AlbumRef, ArtistRef } from '@/domain/entities/EntityRef';
import { makeLocalId } from '@/domain/identity/LocalId';
import type { Provenance } from '@/domain/identity/Provenance';
import { artistCoverSubject, missingCover } from '@/domain/entities/Cover';
import type { ReleaseType } from '@/domain/entities/ReleaseType';
import type { MbReleaseGroup } from './';
import { internAlbumRef, internArtistRef } from '@/domain/entities/internRef';

/** The `artist-credit` entry shape MusicBrainz embeds on releases and tracks. */
type MbArtistCredit = { name?: string; artist: { id?: string; name: string } };

const creditName = (credit?: MbArtistCredit) => credit?.name?.trim() || credit?.artist.name?.trim();

export function artistRef(provenance: Provenance, credits: MbArtistCredit[] | undefined): ArtistRef {
  const credit = credits?.[0];
  const nativeId = credit?.artist.id ?? '';
  const name = creditName(credit);
  return internArtistRef({
    localId: makeLocalId('artist', provenance, nativeId),
    nativeId,
    externalIds: nativeId ? { mbid: nativeId } : {},
    name: name ?? 'Unknown Artist',
    // MusicBrainz's search/lookup responses used here carry no artist image.
    cover: missingCover(artistCoverSubject(name, nativeId ? { mbid: nativeId } : {})),
  });
}

/** Keep the release and its corroboration identical on album and track surfaces. */
export function releaseGroupDetails(dto: MbReleaseGroup) {
  const nativeId = dto.id ?? '';
  const title = dto.title ?? 'Unknown Album';
  const credit = dto['artist-credit']?.[0];
  const artistName = creditName(credit) ?? 'Unknown Artist';
  const parsedYear = Number(dto['first-release-date']?.slice(0, 4));
  const year = Number.isFinite(parsedYear) && parsedYear > 0 ? parsedYear : undefined;
  const releaseType: ReleaseType = dto['secondary-types']?.includes('Compilation') ? 'compilation'
    : dto['primary-type'] === 'Single' ? 'single' : dto['primary-type'] === 'EP' ? 'ep' : 'album';
  const safeNameFallback = nativeId && year && title !== 'Unknown Album' && artistName !== 'Unknown Artist' &&
    !dto['secondary-types']?.length;
  const cover = missingCover(nativeId ? {
    kind: 'album', title, artistName, mbid: nativeId, mbidType: 'release-group', exact: true,
    ...(safeNameFallback ? { year, releaseType, deezerFallback: true as const } : {}),
  } : undefined);
  return { nativeId, title, year, releaseType, cover };
}

export function albumRef(provenance: Provenance, releaseGroup: MbReleaseGroup): AlbumRef {
  const { nativeId, title, cover } = releaseGroupDetails(releaseGroup);
  return internAlbumRef({
    localId: makeLocalId('album', provenance, nativeId),
    nativeId,
    externalIds: nativeId ? { mbid: nativeId, mbidType: 'release-group' } : {},
    title,
    cover,
  });
}
