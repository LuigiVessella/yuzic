import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { Song } from '@/domain/entities/Song';
import type { Album } from '@/domain/entities/Album';
import type { Artist } from '@/domain/entities/Artist';
import { useCatalogStore } from '@/features/library/useCatalogStore';
import { useDownloadState } from '@/features/offline/DownloadContext';
import { useServerReachable } from '@/features/connectivity/useServerReachable';
import { selectHomeShelfItemCount } from '@/features/settings/home/state';
import { useDiscoveryRecommendations } from '@/features/recommendations/useDiscoveryRecommendations';
import { useQuickPicks } from '../components/QuickPicksSection';
import { useHomeChartAlbums } from '../components/ChartsSection';
import { useHomeChartArtists } from '../components/TopArtistsSection';
import { useSimilarHomeArtists } from '../components/LBSimilarForYouSection';
import { useHomeRandomSongs } from '../components/ServerRandomSection';
import { allocateHomeFeed, homeCredits } from '../homeFeed';
import type { SectionConfig } from '../homeLayout';
import { useLocalMix } from './useLocalMix';
import { useHomeLibraryCandidates } from './useHomeLibraryCandidates';
import { useStableList } from './useStableList';

const NO_SONGS: Song[] = [];
const NO_ALBUMS: Album[] = [];
const NO_ARTISTS: Artist[] = [];
const NO_NAMES: string[] = [];
const EMPTY_LIBRARY = { recentlyAdded: NO_ALBUMS, mostPlayed: NO_ALBUMS, setAside: NO_ALBUMS };
const RECOMMENDATION_POOL = 48;

type Settings = {
  refreshKey: number;
  online: boolean;
  resume: SectionConfig[];
  library: SectionConfig[];
  discoveries: SectionConfig[];
  recommended: boolean;
  mix: boolean;
};

export function useHomeFeed(settings: Settings) {
  const { refreshKey, online, resume, library: visibleLibrary, discoveries } = settings;
  const catalog = useCatalogStore();
  const reachable = useServerReachable();
  const downloads = useDownloadState();
  const count = useSelector(selectHomeShelfItemCount);
  const quick = useQuickPicks(refreshKey);
  const { recent, library } = useHomeLibraryCandidates();
  const recommended = useDiscoveryRecommendations(refreshKey, RECOMMENDATION_POOL, online, settings.recommended);
  const mix = useLocalMix(refreshKey, settings.mix);
  const related = discoveries.find(s => s.type === 'lbSimilarArtistsForYou');
  const similar = useSimilarHomeArtists(related?.artistNames ?? NO_NAMES, refreshKey, Boolean(related));
  const chartArtists = useHomeChartArtists(refreshKey, discoveries.some(s => s.type === 'topArtists'));
  const charts = useHomeChartAlbums(refreshKey, discoveries.some(s => s.type === 'charts'));
  const random = useHomeRandomSongs(refreshKey, discoveries.some(s => s.type === 'serverRandom'));
  const credit = useMemo(() => homeCredits(catalog.artists.values()), [catalog.artists]);
  const { isTrackDownloaded, downloadedTrackCount } = downloads;

  // Keep the higher-priority decision settled before showing dependent
  // shelves during a refresh. Consent-gated candidates are never retained here.
  const recommendationsPending = settings.recommended && recommended.pending;
  const mixPending = settings.mix && (recommendationsPending || mix.pending || mix.isLoading);
  const artistQuery = related ? similar : chartArtists;
  const discoveryPending = recommendationsPending || mixPending;
  const libraryPending = discoveryPending || [artistQuery, charts, random].some(query => query.isLoading);
  const activeLibrary = !libraryPending;
  const feed = useMemo(() => {
    const credited = <T extends Song | Album>(rows: T[]) => rows.map(item => credit(item) ?? item);
    const readyRecommendations = settings.recommended && !recommendationsPending;
    const readyMix = settings.mix && !mixPending;
    const pool = {
      quick: resume.some(s => s.type === 'quickPicks')
        ? quick.filter(song => reachable || isTrackDownloaded(song.localId)) : NO_SONGS,
      recent: resume.some(s => s.type === 'recentlyPlayed') ? recent : [],
      recommended: readyRecommendations ? credited(recommended.songs) : NO_SONGS,
      mix: readyMix ? credited(mix.candidates) : NO_SONGS,
      artists: !discoveryPending ? artistQuery.data : NO_ARTISTS,
      discoveryAlbums: !discoveryPending ? credited(charts.data) : NO_ALBUMS,
      discoverySongs: !discoveryPending ? credited(random.data) : NO_SONGS,
      library: { ...EMPTY_LIBRARY },
    };
    if (activeLibrary) {
      for (const section of visibleLibrary) {
        const key = section.type as keyof typeof library;
        if (key in library) pool.library[key] = credited(library[key]);
      }
    }
    const limit = Math.max(6, Math.min(14, count));
    const result = allocateHomeFeed(pool, limit);
    if (!readyRecommendations || !recommended.personalized || result.recommended.length) {
      return { ...result, personalized: recommended.personalized };
    }
    const fallback = allocateHomeFeed({ ...pool, recommended: credited(recommended.fallback) }, limit);
    return { ...fallback, personalized: false };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- downloads may finish while the provider is unreachable
  }, [activeLibrary, artistQuery.data, charts.data, count, credit, discoveryPending, downloadedTrackCount,
    isTrackDownloaded, library, mix.candidates, mixPending, quick, random.data, reachable, recent, recommendationsPending,
    recommended.fallback, recommended.personalized, recommended.songs, resume, settings.mix, settings.recommended, visibleLibrary]);
  return {
    recommendationsPending, mixPending,
    quick: useStableList(feed.quick),
    recent: useStableList(feed.recent, (a, b) => a.kind === b.kind && a.data === b.data),
    recommended: useStableList(feed.recommended),
    mix: useStableList(feed.mix),
    library: feed.library,
    personalized: feed.personalized,
    sourcesBySong: feed.personalized ? recommended.sourcesBySong : undefined,
    similar: { ...similar, data: feed.artists },
    chartArtists: { ...chartArtists, data: feed.artists },
    charts: { ...charts, data: feed.discoveryAlbums },
    random: { ...random, data: feed.discoverySongs },
  };
}
