import { useDispatch, useSelector } from 'react-redux';
import { selection as hapticsSelection } from '@/components/haptics';
import { selectActiveServerId } from '@/state/redux/selectors/serversSelectors';
import { selectIsFavoriteExternal } from '@/state/redux/selectors/favoritesExternalSelectors';
import { addFavoriteExternal, removeFavoriteExternal, type FavoriteUnit } from '@/state/redux/slices/favoritesExternalSlice';
import type { LocalId } from '@/domain/identity/LocalId';
import type { ExternalIds } from '@/domain/identity/ExternalIds';
import type { CoverSource } from '@/domain/entities/Cover';

/**
 * Il singolo toggle Preferito esterno, condiviso da canzoni, album e artisti
 * esterni. Salva/rimuove da `favoritesExternalSlice` (solo locale, per server
 * attivo). Non avvia alcun download né Get.
 */
export function useFavoriteExternalToggle(localId: LocalId | undefined, unit: FavoriteUnit) {
  const dispatch = useDispatch();
  const activeServerId = useSelector(selectActiveServerId);
  const isFavoriteExternal = useSelector(localId ? selectIsFavoriteExternal(localId) : () => false);

  const toggle = (opts: { externalIds: ExternalIds; title: string; artist: string; cover: CoverSource }) => {
    if (!localId || !activeServerId) return;
    hapticsSelection();
    if (isFavoriteExternal) {
      dispatch(removeFavoriteExternal({ serverId: activeServerId, localId }));
    } else {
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
    }
  };

  return { isFavoriteExternal, toggle };
}
