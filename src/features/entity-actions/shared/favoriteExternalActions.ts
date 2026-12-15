import { useCallback, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { selection as hapticsSelection } from '@/components/haptics';
import { selectActiveServerId } from '@/state/redux/selectors/serversSelectors';
import { selectFavoritesExternalForActiveServer } from '@/state/redux/selectors/favoritesExternalSelectors';
import { addFavoriteExternal, removeFavoriteExternal, type FavoriteExternal, type FavoriteUnit } from '@/state/redux/slices/favoritesExternalSlice';
import type { LocalId } from '@/domain/identity/LocalId';
import type { ExternalIds } from '@/domain/identity/ExternalIds';
import { ID_FIELDS, sharedIdentifier } from '@/domain/identity/matching';
import type { CoverSource } from '@/domain/entities/Cover';

/**
 * The saved records that stand for one thing.
 *
 * A heart pressed twice — once on a Deezer result, once on the library copy of
 * the same recording after a Get — leaves two rows in `favoritesExternal`, and
 * removing one of them used to leave the other behind, so the collection went
 * on showing a song the user had just unfavorited. Removal therefore works on
 * the identity, not on the row.
 *
 * Identity only, never a name: two songs called "Yesterday" by the same artist
 * are not the same recording, and a shared identifier is the one thing that
 * says they are. A record with no identifiers matches on its own `localId` and
 * nothing else, which is what keeps a hand-typed entry from being swept up with
 * its lookalikes.
 *
 * `unit` narrows to one kind. An album and a track on it can carry the same
 * `upc`, so a heart pressed on a song would otherwise answer for the record
 * too — and an un-press would delete a favourite of a different thing entirely.
 */
export function favoritesForIdentity(
  favorites: readonly FavoriteExternal[],
  localId: LocalId | undefined,
  externalIds: ExternalIds | undefined,
  unit?: FavoriteUnit,
): LocalId[] {
  if (!localId) return [];
  const ids = externalIds ?? {};
  return favorites
    .filter(favorite =>
      (unit === undefined || favorite.unit === unit) && (
        favorite.localId === localId ||
        // ID_FIELDS is the canonical list — reading it here is what keeps this
        // from naming a provider inside feature code, and from drifting when the
        // set of trustworthy identifiers changes.
        ID_FIELDS.some(([, field]) => Boolean(ids[field])) &&
          Boolean(sharedIdentifier(favorite.externalIds ?? {}, ids))))
    .map(favorite => favorite.localId);
}

/**
 * Retires every saved record of one identity, within one kind.
 *
 * Split from the toggle because a control that also writes the server's own
 * star has to sequence the two: the Jellyfin mutation first, and the saved
 * records only once that mutation was accepted. Doing both in one press from the
 * row would report a favorite as gone when the server said otherwise.
 *
 * `unit` is required rather than inferred: a song and the album it sits on can
 * share an `upc`, and the two hearts are separate promises.
 */
export function useFavoriteExternalRemover() {
  const dispatch = useDispatch();
  const activeServerId = useSelector(selectActiveServerId);
  const favorites = useSelector(selectFavoritesExternalForActiveServer);
  const saved = useMemo(() => (Array.isArray(favorites) ? favorites : []), [favorites]);

  return useCallback((localId: LocalId | undefined, externalIds: ExternalIds | undefined, unit: FavoriteUnit) => {
    if (!activeServerId) return;
    for (const savedId of favoritesForIdentity(saved, localId, externalIds, unit)) {
      dispatch(removeFavoriteExternal({ serverId: activeServerId, localId: savedId }));
    }
  }, [activeServerId, dispatch, saved]);
}

/**
 * Il singolo toggle Preferito esterno, condiviso da canzoni, album e artisti
 * esterni. Salva/rimuove da `favoritesExternalSlice` (solo locale, per server
 * attivo). Non avvia alcun download né Get, e non tocca Wants né Get già
 * registrati: un cuore rimosso non annulla un'acquisizione in corso.
 *
 * `externalIds` is the record's own certified identifiers, passed where the
 * caller has them — which is everywhere a heart is drawn from a browsed entity.
 * Without them the read can only see a saved record carrying the same `localId`,
 * so a song favorited from one provider and browsed again from another shows an
 * empty heart on one surface and a filled one on the next.
 */
export function useFavoriteExternalToggle(
  localId: LocalId | undefined,
  unit: FavoriteUnit,
  externalIds?: ExternalIds,
) {
  const dispatch = useDispatch();
  const activeServerId = useSelector(selectActiveServerId);
  const favorites = useSelector(selectFavoritesExternalForActiveServer);
  const saved = useMemo(() => (Array.isArray(favorites) ? favorites : []), [favorites]);
  const isFavoriteExternal = favoritesForIdentity(saved, localId, externalIds, unit).length > 0;

  const toggle = useCallback((opts: { externalIds: ExternalIds; title: string; artist: string; cover: CoverSource }) => {
    if (!localId || !activeServerId) return;
    hapticsSelection();
    const matching = favoritesForIdentity(saved, localId, externalIds ?? opts.externalIds, unit);
    if (matching.length) {
      for (const savedId of matching) {
        dispatch(removeFavoriteExternal({ serverId: activeServerId, localId: savedId }));
      }
      return;
    }
    dispatch(addFavoriteExternal({
      serverId: activeServerId,
      favorite: {
        localId,
        externalIds: opts.externalIds,
        unit,
        title: opts.title,
        artist: opts.artist,
        cover: opts.cover,
      },
    }));
  }, [activeServerId, dispatch, externalIds, localId, saved, unit]);

  return { isFavoriteExternal, toggle };
}
