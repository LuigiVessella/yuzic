import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { selectActiveServerId } from '@/state/redux/selectors/serversSelectors';
import { selectWantsForActiveServer } from '@/state/redux/selectors/wantsSelectors';
import {
  selectFavoritesExternalForActiveServer,
  selectMigratedFavoriteIdsForActiveServer,
} from '@/state/redux/selectors/favoritesExternalSelectors';
import { migrateFavoriteExternal } from '@/state/redux/slices/favoritesExternalSlice';
import type { Want } from '@/state/redux/slices/wantsSlice';

/**
 * One additive pass over legacy wants. A migrated id is a tombstone, not a
 * favorite: it is persisted even after the user removes that favorite, so the
 * old want cannot reappear on a later render or relaunch. Original wants and
 * their Get records are left untouched.
 */
export function migrateWantsToFavorites(
  dispatch: (action: ReturnType<typeof migrateFavoriteExternal>) => void,
  wants: Want[],
  serverId: string,
  favoriteLocalIds: ReadonlySet<string>,
  migratedLocalIds: ReadonlySet<string>,
): number {
  let created = 0;
  for (const want of wants) {
    if (want.unit !== 'track' && want.unit !== 'album' && want.unit !== 'artist') continue;
    if (migratedLocalIds.has(want.localId)) continue;
    dispatch(migrateFavoriteExternal({
      serverId,
      favorite: {
        localId: want.localId,
        externalIds: want.externalIds,
        unit: want.unit,
        title: want.title,
        artist: want.artist,
        cover: want.cover,
      },
    }));
    if (!favoriteLocalIds.has(want.localId)) created += 1;
  }
  return created;
}

export function useFavoritesMigration(): void {
  const dispatch = useDispatch();
  const activeServerId = useSelector(selectActiveServerId);
  const wants = useSelector(selectWantsForActiveServer);
  const favoritesExternal = useSelector(selectFavoritesExternalForActiveServer);
  const migratedLocalIds = useSelector(selectMigratedFavoriteIdsForActiveServer);

  useEffect(() => {
    if (!activeServerId || wants.length === 0) return;
    migrateWantsToFavorites(
      dispatch,
      wants,
      activeServerId,
      new Set(favoritesExternal.map(f => f.localId)),
      new Set(migratedLocalIds),
    );
  }, [activeServerId, wants, favoritesExternal, migratedLocalIds, dispatch]);
}
