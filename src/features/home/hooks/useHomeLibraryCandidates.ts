import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useAlbums } from '@/features/album/useAlbums';
import { useCatalogStore } from '@/features/library/useCatalogStore';
import { useListenerModel } from '@/features/listening/useListenerModel';
import { entityKey } from '@/features/listening/listenerKey';
import { selectAlbumLastPlayedAt, selectAlbumPlayCounts, selectPlaylistLastPlayedAt } from '@/state/redux/selectors/statsSelectors';
import type { RecentHomeItem } from '../homeFeed';

const CANDIDATE_LIMIT = 48;

export function useHomeLibraryCandidates() {
  const { albums } = useAlbums();
  const { albumByNativeId, playlistByNativeId } = useCatalogStore();
  const albumDates = useSelector(selectAlbumLastPlayedAt);
  const playlistDates = useSelector(selectPlaylistLastPlayedAt);
  const albumCounts = useSelector(selectAlbumPlayCounts);
  const listener = useListenerModel();

  const recent = useMemo(() => {
    const history: RecentHomeItem[] = [];
    for (const [id, ts] of Object.entries(albumDates)) {
      const data = albumByNativeId.get(id);
      if (ts > 0 && data) history.push({ kind: 'album', data, ts });
    }
    for (const [id, ts] of Object.entries(playlistDates)) {
      const data = playlistByNativeId.get(id);
      if (ts > 0 && data) history.push({ kind: 'playlist', data, ts });
    }
    return history.sort((a, b) => b.ts - a.ts).slice(0, CANDIDATE_LIMIT);
  }, [albumByNativeId, albumDates, playlistByNativeId, playlistDates]);

  const recentlyAdded = useMemo(() => albums.filter(album => (album.addedAt ?? 0) > 0)
    .sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0)).slice(0, CANDIDATE_LIMIT), [albums]);
  const mostPlayed = useMemo(() => albums.filter(album => (albumCounts[album.nativeId] ?? 0) > 0)
    .sort((a, b) => albumCounts[b.nativeId] - albumCounts[a.nativeId]).slice(0, CANDIDATE_LIMIT), [albums, albumCounts]);
  const setAside = useMemo(() => listener.informed
    ? listener.order(albums, entityKey, 'rediscover', { scope: 'album', limit: CANDIDATE_LIMIT }) : [], [albums, listener]);
  const library = useMemo(() => ({ recentlyAdded, mostPlayed, setAside }), [recentlyAdded, mostPlayed, setAside]);
  return { recent, library };
}
