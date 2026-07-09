import { useSelector } from 'react-redux';
import { QueryKeys } from '@/enums/queryKeys';
import { AlbumBase, Song } from '@/types';
import { useApi } from '@/api';
import { staleTime } from '@/constants/staleTime';
import { selectActiveServer } from '@/utils/redux/selectors/serversSelectors';
import { useLibrary } from '@/contexts/LibraryContext';
import { hasArrayData, useOfflineFirstQuery } from '@/hooks/useOfflineFirstQuery';

type UseStarredSongsResult = {
  songs: Song[];
  isLoading: boolean;
  error: Error | null;
};

// Shares a single query (and cache entry) with useStarredAlbums — the
// underlying API call already returns both songs and albums together, so
// both hooks must use the identical queryKey/queryFn to avoid two hooks
// racing to populate the same cache slot with differently-shaped data.
export function useStarredSongs(): UseStarredSongsResult {
  const api = useApi();
  const activeServer = useSelector(selectActiveServer);
  const { starred: libraryStarred, starredAlbums: libraryStarredAlbums } = useLibrary();

  const query = useOfflineFirstQuery<{ songs: Song[]; albums: AlbumBase[] }>({
    queryKey: [QueryKeys.Starred, activeServer?.id],
    queryFn: api.starred.list,
    enabled: !!activeServer?.id,
    staleTime: staleTime.starred,
    fallbackData: { songs: libraryStarred, albums: libraryStarredAlbums },
    hasFallbackData: value => hasArrayData(value.songs) || hasArrayData(value.albums),
  });

  return {
    songs: query.data.songs,
    isLoading: query.isLoading,
    error: query.error,
  };
}
