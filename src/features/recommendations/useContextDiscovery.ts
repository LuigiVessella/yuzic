import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useQuery } from '@tanstack/react-query';
import type { Song } from '@/domain/entities/Song';
import type { RecommendationCandidate } from '@/domain/playback/RecommendationCandidate';
import { useCatalogStore } from '@/features/library/useCatalogStore';
import { matchRecommendedSong } from '@/features/library/localFirst';
import { useDownloadState } from '@/features/offline/DownloadContext';
import { useBridgePlaybackControls } from '@/features/playback/PlayingContext';
import { useListenerModel } from '@/features/listening/useListenerModel';
import { relatedKey } from '@/features/listening/listenerKey';
import { homeCredits } from '@/features/home/homeFeed';
import { selectSourceUse } from '@/features/settings/sources/state';
import { selectSongLastPlayedAt, selectSongPlayCounts } from '@/state/redux/selectors/statsSelectors';
import { QueryKeys } from '@/state/query/queryKeys';
import { COLLABORATIVE_RECORDING_PROVIDER, COLLABORATIVE_SOURCE, selectCollaborativeUsername } from '@/providers/registry/collaborativeDiscovery';
import {
  CONTEXT_INDEX_USE, CONTEXT_TAG_CATALOGUE, CONTEXT_TAG_SOURCE, CONTEXT_TAG_USE,
  readContextDiscovery, selectContextIndexUrl, type DiscoveryContext,
} from '@/providers/registry/contextDiscovery';
import { useRecommendationCandidates } from './useRecommendationCandidates';
import { useCollaborativeRecommendations } from './useCollaborativeRecommendations';
import { candidateSong } from './recommendationSong';
import { rankContextDiscovery } from './contextRanking';

const EMPTY: RecommendationCandidate[] = [];

export function useContextDiscovery(context: DiscoveryContext, online: boolean) {
  const tags = useSelector(selectSourceUse(CONTEXT_TAG_USE));
  const index = useSelector(selectSourceUse(CONTEXT_INDEX_USE));
  const collaborator = useSelector(selectCollaborativeUsername);
  const indexUrl = useSelector(selectContextIndexUrl);
  const catalogue = useCatalogStore();
  const { collectCollaborative, serverOnline } = useRecommendationCandidates();
  const model = useListenerModel();
  const history = useSelector(selectSongLastPlayedAt);
  const playCounts = useSelector(selectSongPlayCounts);
  const { isTrackDownloaded, downloadedTrackCount } = useDownloadState();
  const canPrepare = useBridgePlaybackControls()?.canPrepare === true;
  const permission = tags || index;
  const personalEligible = context === 'discovery' || permission;
  const publicQuery = useQuery({
    queryKey: [QueryKeys.ContextDiscovery, context, tags, index, index ? indexUrl : undefined],
    queryFn: ({ signal }) => readContextDiscovery(context, { tags, index }, signal),
    enabled: online && permission,
    networkMode: 'online',
    staleTime: query => query.state.data?.freshFor ?? 0,
    gcTime: 45 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const personal = useCollaborativeRecommendations(0, online && personalEligible, collectCollaborative);
  const candidates = online && permission ? publicQuery.data?.candidates ?? EMPTY : EMPTY;
  const ranked = useMemo(() => {
    const repairCredit = homeCredits(catalogue.artists.values());
    const artists = new Map<string, string>();
    for (const artist of catalogue.artists.values()) {
      const mbid = artist.externalIds.mbid?.toLowerCase();
      const key = relatedKey(artist, artist.nativeId);
      if (mbid && key) artists.set(mbid, key);
    }
    const recent = Object.entries(history).sort((a, b) => b[1] - a[1]).slice(0, 12)
      .flatMap(([id]) => catalogue.songByNativeId.get(id) ?? []);
    const resolve = (candidate: RecommendationCandidate): Song | null => {
      if (!candidate.title.trim() || !candidate.artist.trim()) return null;
      const match = matchRecommendedSong(catalogue.match, candidate).song;
      if (match?.contentKind === 'song' && (serverOnline || isTrackDownloaded(match.localId))) {
        return repairCredit(match) ?? null;
      }
      const provider = candidate.provider === CONTEXT_TAG_SOURCE ? CONTEXT_TAG_CATALOGUE
        : candidate.provider === COLLABORATIVE_SOURCE ? COLLABORATIVE_RECORDING_PROVIDER : candidate.provider;
      const song = candidateSong(candidate, provider);
      return song ? repairCredit(song) : null;
    };
    return rankContextDiscovery(context, candidates, personal.entries, {
      model, exclude: recent, resolve, artistKeyOf: song => artists.get(song.artist.externalIds.mbid?.toLowerCase() ?? ''),
      played: song => song.provenance.origin === 'server' && (playCounts[song.nativeId] ?? 0) > 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- download membership can change while the provider is unreachable
  }, [candidates, catalogue, context, downloadedTrackCount, history, isTrackDownloaded, model, personal.entries, playCounts, serverOnline]);
  return {
    ...ranked,
    canPrepare,
    available: permission || (context === 'discovery' && Boolean(collaborator)),
    pending: publicQuery.isFetching || personal.pending,
    incomplete: permission && Boolean(publicQuery.data?.incomplete || publicQuery.isError),
    retryAt: publicQuery.data?.retryAt,
    retry: () => {
      if (online && permission && !publicQuery.isFetching && Date.now() >= (publicQuery.data?.retryAt ?? 0)) {
        void publicQuery.refetch();
      }
    },
  };
}
