import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useQuery } from '@tanstack/react-query';
import { useCatalogStore } from '@/features/library/useCatalogStore';
import { useListenerModel } from '@/features/listening/useListenerModel';
import { useDownloadState } from '@/features/offline/DownloadContext';
import { LISTENERS_HOME_USE } from '@/providers/registry/homeDiscovery';
import { selectSourceUse } from '@/features/settings/sources/state';
import { selectActiveServerId } from '@/state/redux/selectors/serversSelectors';
import { selectSongLastPlayedAt } from '@/state/redux/selectors/statsSelectors';
import { rankRecommendations, recommendationFromSong, type RecommendationEntry } from './rankRecommendations';
import { useRecommendationCandidates } from './useRecommendationCandidates';

const EMPTY: RecommendationEntry[] = [];

export function useDiscoveryRecommendations(refreshKey: number, limit: number, online: boolean) {
  const serverId = useSelector(selectActiveServerId);
  const history = useSelector(selectSongLastPlayedAt);
  const model = useListenerModel('active-server');
  const { collectForSeed, serverOnline, acousticAvailable, listenersLabs } = useRecommendationCandidates();
  const catalog = useCatalogStore();
  const { isTrackDownloaded, downloadedTrackCount } = useDownloadState();
  const listenersHome = useSelector(selectSourceUse(LISTENERS_HOME_USE));

  const recent = useMemo(() => Object.entries(history).sort((a, b) => b[1] - a[1]).slice(0, 12)
    .flatMap(([id]) => {
      const song = catalog.songByNativeId.get(id);
      return song?.provenance.origin === 'server' && song.contentKind === 'song' ? [song] : [];
    }), [catalog, history]);
  const seed = model.informed ? recent[0] : undefined;
  const listenersEnabled = listenersHome && listenersLabs;
  const query = useQuery({
    queryKey: ['unified-discovery', serverId, refreshKey, seed?.localId, seed?.externalIds.mbid, online, serverOnline, acousticAvailable, listenersEnabled],
    enabled: Boolean(seed && online),
    staleTime: 15 * 60_000,
    gcTime: 20 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) => seed ? collectForSeed(seed, signal, listenersEnabled, seed) : Promise.resolve(EMPTY),
  });

  const library = useMemo(() => {
    const songs: RecommendationEntry[] = [];
    for (const song of catalog.songs.values()) {
      if (song.contentKind !== 'song' || song.provenance.origin !== 'server') continue;
      if ((!online || !serverOnline) && !isTrackDownloaded(song.localId)) continue;
      songs.push(recommendationFromSong(song, 'server', songs.length));
      if (songs.length >= 48) break;
    }
    return songs;
    // Downloads can finish while offline. This store function itself is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, online, serverOnline, isTrackDownloaded, downloadedTrackCount]);
  const candidates = online ? query.data ?? EMPTY : EMPTY;
  const personalized = candidates.length > 0 && model.informed;
  const ranked = useMemo(() => rankRecommendations(personalized ? candidates : library, {
    model: personalized ? model : undefined, exclude: recent.slice(0, 6), limit,
  }), [candidates, library, limit, model, personalized, recent]);

  return { ...ranked, personalized, pending: query.isFetching };
}
