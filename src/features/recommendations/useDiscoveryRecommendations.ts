import { useMemo, useRef } from 'react';
import { useSelector } from 'react-redux';
import { useQuery } from '@tanstack/react-query';
import { useCatalogStore } from '@/features/library/useCatalogStore';
import { useListenerModel } from '@/features/listening/useListenerModel';
import { useDownloadState } from '@/features/offline/DownloadContext';
import { normalizeName } from '@/domain/identity/matching';
import { useBridgePlaybackControls } from '@/features/playback/PlayingContext';
import { LISTENERS_HOME_USE } from '@/providers/registry/homeDiscovery';
import { selectSourceUse } from '@/features/settings/sources/state';
import { selectActiveServerId } from '@/state/redux/selectors/serversSelectors';
import { selectSongLastPlayedAt } from '@/state/redux/selectors/statsSelectors';
import { getDayKey } from '@/features/home/hooks/useDailyLayout';
import type { Song } from '@/domain/entities/Song';
import { useCollaborativeRecommendations } from './useCollaborativeRecommendations';
import { rankRecommendations, recommendationFromSong, type RecommendationEntry } from './rankRecommendations';
import { useRecommendationCandidates } from './useRecommendationCandidates';

const EMPTY: RecommendationEntry[] = [];

export function useDiscoveryRecommendations(refreshKey: number, limit: number, online: boolean, enabled = true) {
  const serverId = useSelector(selectActiveServerId);
  const history = useSelector(selectSongLastPlayedAt);
  const model = useListenerModel('active-server');
  const { collectForSeed, collectCollaborative, serverOnline, acousticAvailable, listenersLabs } = useRecommendationCandidates();
  const catalog = useCatalogStore();
  const { isTrackDownloaded, downloadedTrackCount } = useDownloadState();
  const listenersHome = useSelector(selectSourceUse(LISTENERS_HOME_USE));
  const canPrepareExternal = useBridgePlaybackControls()?.canPrepare === true;

  const recent = useMemo(() => Object.entries(history).sort((a, b) => b[1] - a[1]).slice(0, 12)
    .flatMap(([id]) => {
      const song = catalog.songByNativeId.get(id);
      return song?.provenance.origin === 'server' && song.contentKind === 'song' ? [song] : [];
    }), [catalog, history]);
  const seedScope = JSON.stringify([serverId, getDayKey(), refreshKey]);
  const held = useRef<{ scope: string; song: Song }>(null);
  const previous = held.current?.scope === seedScope ? held.current.song : undefined;
  const current = previous ? catalog.songByNativeId.get(previous.nativeId) : undefined;
  const stableSeed = current && current.localId === previous?.localId ? current : recent[0];
  const seed = model.informed ? stableSeed : undefined;
  held.current = seed ? { scope: seedScope, song: seed } : null;
  const listenersEnabled = listenersHome && listenersLabs;
  const query = useQuery({
    queryKey: ['unified-discovery', serverId, refreshKey, seed?.localId, seed?.externalIds.mbid, online, serverOnline, acousticAvailable, listenersEnabled],
    enabled: enabled && Boolean(seed && online),
    staleTime: 15 * 60_000,
    gcTime: 20 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) => seed ? collectForSeed(seed, signal, listenersEnabled, seed) : Promise.resolve(EMPTY),
  });
  const personal = useCollaborativeRecommendations(refreshKey, enabled && online, collectCollaborative);

  const library = useMemo(() => {
    const songs: RecommendationEntry[] = [];
    const fromArtist = new Map<string, number>();
    for (const song of catalog.songs.values()) {
      if (song.contentKind !== 'song' || song.provenance.origin !== 'server') continue;
      if ((!online || !serverOnline) && !isTrackDownloaded(song.localId)) continue;
      const artist = normalizeName(song.artist.name);
      const count = fromArtist.get(artist) ?? 0;
      if (count >= 8) continue;
      fromArtist.set(artist, count + 1);
      songs.push(recommendationFromSong(song, 'server', songs.length));
      if (songs.length >= 48) break;
    }
    return songs;
    // Downloads can finish while offline. This store function itself is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, online, serverOnline, isTrackDownloaded, downloadedTrackCount]);
  const candidates = online ? query.data ?? EMPTY : EMPTY;
  const collaborative = personal.entries;
  const ranked = useMemo(() => {
    const policy = { exclude: recent.slice(0, 6), limit, diversify: true, artistLimit: Infinity };
    const relevant = rankRecommendations([...(model.informed ? candidates : EMPTY), ...collaborative].filter(({ song }) =>
      song.provenance.origin === 'server' ? serverOnline || isTrackDownloaded(song.localId) : canPrepareExternal
    ), { ...policy, model });
    const fallback = rankRecommendations(library, policy);
    if (relevant.songs.length) return { ...relevant, fallback: fallback.songs, personalized: true };
    return { ...fallback, fallback: fallback.songs, personalized: false };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- downloads may finish while the provider is unreachable
  }, [canPrepareExternal, candidates, collaborative, downloadedTrackCount, isTrackDownloaded, library, limit, model, recent, serverOnline]);

  return { ...ranked, pending: query.isFetching || personal.pending };
}
