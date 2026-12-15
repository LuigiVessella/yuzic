import { useSelector } from 'react-redux';
import { QueryKeys } from '@/state/query/queryKeys';
import type { Album } from '@/domain/entities/Album';
import type { Song } from '@/domain/entities/Song';
import { useApi } from '@/providers/registry/useApi';
import { staleTime } from '@/state/query/staleTime';
import { selectActiveServer } from '@/state/redux/selectors/serversSelectors';
import { hasArrayData, useOfflineFirstQuery } from '@/state/query/useOfflineFirstQuery';
import { useCatalogHydrated } from '@/features/library/useCatalogHydration';

type UseStarredSongsResult = {
  songs: Song[];
  /**
   * The starred albums, from the same response.
   *
   * `api.starred.list` returns both halves in one call and this hook has always
   * held both in its cache entry; only `songs` used to come out of it. The
   * Favorites collection shows the starred albums too, and already reads this
   * hook for the songs, so it takes them here rather than subscribing a second
   * hook (`useStarredAlbums`) to the same query for the same data.
   */
  albums: Album[];
  isLoading: boolean;
  error: Error | null;
  /** True when showing persisted-cache data because the server couldn't be asked. */
  degraded: boolean;
};

const EMPTY: { songs: Song[]; albums: Album[] } = { songs: [], albums: [] };

// Shares a single query (and cache entry) with useStarredAlbums — the
// underlying API call already returns both songs and albums together, so
// both hooks must use the identical queryKey/queryFn to avoid two hooks
// racing to populate the same cache slot with differently-shaped data.
//
// See `useAlbums` for why the persisted query cache is the whole offline
// story now.
export function useStarredSongs(): UseStarredSongsResult {
  const api = useApi();
  const activeServer = useSelector(selectActiveServer);
  const hydrated = useCatalogHydrated(activeServer?.id);

  const query = useOfflineFirstQuery<{ songs: Song[]; albums: Album[] }>({
    queryKey: [QueryKeys.Starred, activeServer?.id],
    queryFn: api.starred.list,
    // Not until the stored catalog has had its chance. A cold start otherwise
    // downloads the whole library again while hydration is reading it off
    // disk, and holds both — see `useCatalogHydrated`.
    enabled: !!activeServer?.id && hydrated,
    staleTime: staleTime.starred,
    emptyValue: EMPTY,
    hasData: value => hasArrayData(value.songs) || hasArrayData(value.albums),
  });

  return {
    songs: query.data.songs,
    albums: query.data.albums,
    isLoading: query.isLoading,
    error: query.error,
    degraded: query.degraded,
  };
}
