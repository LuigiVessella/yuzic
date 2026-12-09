import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { useApi } from '@/providers/registry/useApi';
import { QueryKeys } from '@/state/query/queryKeys';
import { useServerReachable } from '@/features/connectivity/useServerReachable';
import { getDayKey, getDailySeed, seededShuffle } from '@/features/home/hooks/useDailyLayout';
import { selectSongPlayCounts } from '@/state/redux/selectors/statsSelectors';
import { selectActiveServerId } from '@/state/redux/selectors/serversSelectors';
import { useSongsById } from '@/features/song/useSongsById';
import type { Song } from '@/domain/entities/Song';
import { useBridgePlaybackControls } from '@/features/playback/PlayingContext';
import { useDownloadState } from '@/features/offline/DownloadContext';
import { useListenerModel } from '@/features/listening/useListenerModel';
import type { ListenerModel } from '@/features/listening/listenerModel';
import { useCollaborativeRecommendations } from '@/features/recommendations/useCollaborativeRecommendations';
import { useRecommendationCandidates } from '@/features/recommendations/useRecommendationCandidates';
import { rankRecommendations, recommendationFromSong, type RecommendationEntry } from '@/features/recommendations/rankRecommendations';

const SEED_POOL_SIZE = 20;
const SEED_COUNT = 2;
const LOCAL_MIX_MAX_TRACKS = 10;
const LOCAL_MIX_POOL_SIZE = 30;

type DailySeeds = { key: string; seeds: Song[] };
const seedsByClient = new WeakMap<QueryClient, Map<string, DailySeeds>>();
const MAX_SEED_SNAPSHOTS = 8;

/**
 * Keep the day's seeds until there is a reason to pick again.
 *
 * The seeds come from play counts, and a scrobble changes those at the end of
 * every song — which re-ranked the pool, reshuffled it, often picked different
 * seeds, and so changed the query key. Every track change then dropped the
 * shelf to a skeleton, fetched a new mix and wrote the whole query cache to
 * disk: measured as a second Home commit half a second after each song ended,
 * on top of the first. A "daily" mix should not change with every song.
 *
 * Picked again when the day or the manual refresh changes, when nothing had
 * been picked yet, or when a held seed has left the library (a server switch,
 * or a removal), since a mix seeded from a song the library no longer has is
 * not one the server can answer for.
 */
export function chooseDailySeeds(
  previous: DailySeeds | null,
  candidates: Song[],
  key: string,
  songsById: ReadonlyMap<string, Song>,
): DailySeeds {
  if (
    previous
    && previous.key === key
    && previous.seeds.length > 0
    && previous.seeds.every(seed => songsById.get(seed.nativeId)?.localId === seed.localId)
  ) {
    return previous;
  }
  if (previous && previous.key === key && previous.seeds === candidates) return previous;
  return { key, seeds: candidates };
}

export function rankLocalMix(
  batches: Song[][], seeds: Song[], collaborative: readonly RecommendationEntry[] = [], model?: ListenerModel,
  limit = LOCAL_MIX_MAX_TRACKS,
): Song[] {
  const entries = batches.flatMap(batch => batch.map((song, rank) => recommendationFromSong(song, 'server', rank)));
  const originals = new Map(batches.flat().map(song => [song.localId, song]));
  return rankRecommendations([...entries, ...collaborative], {
    exclude: seeds, limit, diversify: true, artistLimit: Infinity, model,
  }).songs.map(song => originals.get(song.localId) ?? song);
}

/**
 * The daily seed snapshot and query caches are shared by Home and its full
 * screen. Only server similarity results enter the persisted local mix query.
 */
export function useLocalMix(refreshKey = 0, visible = true) {
  const api = useApi();
  const songsById = useSongsById();
  const playCounts = useSelector(selectSongPlayCounts);
  const serverId = useSelector(selectActiveServerId);
  const queryClient = useQueryClient();
  const serverReachable = useServerReachable();
  const downloads = useDownloadState();
  const model = useListenerModel('active-server');
  const canPrepareExternal = useBridgePlaybackControls()?.canPrepare === true;
  const { collectCollaborative } = useRecommendationCandidates();
  const personal = useCollaborativeRecommendations(refreshKey, visible && canPrepareExternal, collectCollaborative);
  const dayKey = getDayKey();

  const candidateSeeds = useMemo<Song[]>(() => {
    const played = Object.entries(playCounts)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, SEED_POOL_SIZE)
      .map(([id]) => songsById.get(id))
      .filter((song): song is Song => Boolean(song));

    return seededShuffle(played, getDailySeed(`${dayKey}:localMix:${refreshKey}`)).slice(0, SEED_COUNT);
  }, [dayKey, playCounts, refreshKey, songsById]);

  const seedKey = JSON.stringify([serverId, dayKey, refreshKey]);
  const snapshots = seedsByClient.get(queryClient) ?? new Map<string, DailySeeds>();
  const previous = snapshots.get(seedKey) ?? null;
  const chosen = chooseDailySeeds(previous, candidateSeeds, seedKey, songsById);
  if (chosen !== previous) {
    snapshots.set(seedKey, chosen);
    if (snapshots.size > MAX_SEED_SNAPSHOTS) snapshots.delete(snapshots.keys().next().value!);
    seedsByClient.set(queryClient, snapshots);
  }
  const seeds = chosen.seeds;

  const hasSimilarity = typeof api.similar?.getSimilarSongs === 'function';
  const enabled = visible && hasSimilarity && serverReachable && seeds.length > 0;

  const query = useQuery<Song[]>({
    // The cache key is identity: the same seed reached from two servers is
    // two different mixes.
    queryKey: [QueryKeys.LocalMix, dayKey, refreshKey, seeds.map(song => song.localId).join(','), LOCAL_MIX_POOL_SIZE],
    queryFn: async () => {
      // Seeds are excluded from their own mix by identity, but asked for by
      // the id the server knows them under.
      const batches = await Promise.all(
        seeds.map(seed => api.similar.getSimilarSongs(seed.nativeId).catch(() => []))
      );
      return rankLocalMix(batches, seeds, [], undefined, LOCAL_MIX_POOL_SIZE);
    },
    enabled,
    staleTime: 1000 * 60 * 60 * 6,
  });

  const { isTrackDownloaded, downloadedTrackCount } = downloads;
  const candidates = useMemo(() => {
    const local = query.data ?? [];
    const canPlayLibrarySong = (song: Song) => serverReachable || isTrackDownloaded(song.localId);
    const playable = local.filter(canPlayLibrarySong);
    const collaborative = personal.entries.filter(({ song }) =>
      song.provenance.origin === 'server' ? canPlayLibrarySong(song) : canPrepareExternal
    );
    if (!playable.length && !collaborative.length) return playable;
    const discovered = collaborative.length ? rankLocalMix([playable], seeds, collaborative, model, LOCAL_MIX_POOL_SIZE) : playable;
    // Recent daily favourites anchor this listening mix. Recommended uses
    // those songs as expansion seeds and excludes them from its own results.
    return [...seeds.filter(canPlayLibrarySong), ...discovered].slice(0, LOCAL_MIX_POOL_SIZE);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- downloads may finish while the provider is unreachable
  }, [canPrepareExternal, downloadedTrackCount, isTrackDownloaded, model, personal.entries, query.data, seeds, serverReachable]);
  const songs = useMemo(() => candidates.slice(0, LOCAL_MIX_MAX_TRACKS), [candidates]);
  const pending = (enabled && query.isFetching) || personal.pending;
  const isLoading = !songs.length && ((enabled && query.isLoading) || personal.pending);
  return {
    songs, candidates, pending,
    isLoading,
    hasContent: isLoading || songs.length > 0,
  };
}
