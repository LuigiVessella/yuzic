import { useSelector } from 'react-redux';
import { useStarredSongs } from '@/features/library/useStarredSongs';
import { favoritesForIdentity } from '@/features/entity-actions/shared/favoriteExternalActions';
import { selectFavoritesExternalForActiveServer } from '@/state/redux/selectors/favoritesExternalSelectors';
import { sharedIdentifier } from '@/domain/identity/matching';
import type { ExternalIds } from '@/domain/identity/ExternalIds';
import type { Song } from '@/domain/entities/Song';

/**
 * The heart's one answer about a song: is it a Favorite, and which library
 * record holds that favorite when it isn't this row.
 *
 * A recording can be kept in two places at once — starred on the server, and
 * saved as an external favorite before it ever arrived — and every surface that
 * draws a heart has to agree about it. A Deezer result whose library copy is
 * starred therefore reads as a favorite here, and reports the *server* song as
 * `starredCopy` so the control knows which record to write to. Without that the
 * same song showed a filled heart on the player and an empty one in a row, and
 * un-favoriting one left the other.
 *
 * Only identifiers reconcile. A title and a credit line are not identity: two
 * records that merely read the same are different recordings (live, remix,
 * collaboration), and removing one because it looks like the other loses a
 * favorite the user meant to keep. `sharedIdentifier` is the existing rule, so
 * a release id cannot answer to a recording id here either.
 *
 * Only track records count. An album and a track on it can share an identifier,
 * and the two hearts are separate promises: filling a song's heart with an
 * album's favorite would put a removal of one inside the other.
 *
 * A record with no identifiers matches on `localId` alone, which is also what
 * keeps a hand-typed entry from sweeping up its lookalikes.
 *
 * The writer over this read is `useSongFavorite`; a control that only shows the
 * state takes this one, a control that changes it takes that.
 */
export function useFavoriteRecord(song: Song | null): { isFavorite: boolean; starredCopy: Song | null } {
  const { songs: starredSongs } = useStarredSongs();
  const favoritesExternalRaw = useSelector(selectFavoritesExternalForActiveServer);
  const favoritesExternal = Array.isArray(favoritesExternalRaw) ? favoritesExternalRaw : [];

  if (!song) return { isFavorite: false, starredCopy: null };

  const ids: ExternalIds = song.externalIds ?? {};
  const reconciles = song.provenance.origin !== 'server';
  const starredCopy =
    starredSongs.find(item => item.localId === song.localId)
    ?? (reconciles ? starredSongs.find(item => Boolean(sharedIdentifier(item.externalIds ?? {}, ids))) ?? null : null);

  // The same rule the writer removes with, so a heart cannot read as one
  // recording and delete another.
  const isFavoriteExternal = favoritesForIdentity(
    favoritesExternal, song.localId, ids, 'track',
  ).length > 0;

  return { isFavorite: Boolean(starredCopy) || isFavoriteExternal, starredCopy };
}
