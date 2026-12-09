import { spacing, typography } from '@/constants/design';
import { useIconSize } from '@/features/theme/useIconSize';
import React, { useCallback, useMemo, useRef, useState } from 'react'
import { StyleSheet, ScrollView, View, RefreshControl } from 'react-native'
import { Text } from '@/components/Text'
import { CloudOff } from 'lucide-react-native'
import { useScrollToTop } from '@react-navigation/native'
import { useSelector } from 'react-redux'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@/features/theme/useTheme'
import { useRadius } from '@/features/theme/useRadius'
import { useDailyLayout } from '@/features/home/hooks/useDailyLayout'
import { customizeHomeSections } from '@/features/home/homeLayout'
import { useIsOffline } from '@/features/connectivity/useIsOffline'
import { useServerReachable } from '@/features/connectivity/useServerReachable'
import { connectivityBanner } from '@/features/connectivity/connectivityBanner'
import { selectSourceUses } from '@/features/settings/sources/state'
import { resolveHomeShelfOrder, selectHomeServerSectionsEnabled, selectHomeShelfOrders, selectHomeShelfVisibilityMap, type HomeShelfTier } from '@/features/settings/home/state';
import { HOME_SOURCE_TIERS, CATALOGUE_HOME_USE, refreshCatalogueDiscovery } from '@/providers/registry/homeDiscovery'

import QuickPicksSection from './components/QuickPicksSection'
import RecentlyPlayed from './components/RecentlyPlayed'
import LibraryAlbumShelf from './components/LibraryAlbumShelf'
import HomeMoodBar from './components/HomeMoodBar'
import ContextDiscoveryFeed from './components/ContextDiscoveryFeed'
import BecauseYouListenedSection from './components/BecauseYouListenedSection'
import TopArtistsSection from './components/TopArtistsSection'
import ChartsSection from './components/ChartsSection'
import GenreSection from './components/GenreSection'
import ServerRandomSection from './components/ServerRandomSection'
import ServerNowPlayingSection from './components/ServerNowPlayingSection'
import LocalMixSection from './components/LocalMixSection'
import LBSimilarForYouSection from './components/LBSimilarForYouSection'
import LBCreatedForSection from './components/LBCreatedForSection'
import ContinuePlayingSection from './components/ContinuePlayingSection'
import DiscoveryRecommendationsSection from './components/DiscoveryRecommendationsSection'
import SourceGroup from './components/SourceGroup'
import StatusBanner from '@/components/StatusBanner'
import { ResumeQueueBanner } from './components/ResumeQueueBanner'
import { DownloadsInProgressBanner } from './components/DownloadsInProgressBanner'
import { RefreshSettler } from './components/RefreshSettler'
import { useApi } from '@/providers/registry/useApi'
import type { SectionConfig } from '@/features/home/homeLayout'
import { useScrollClearance } from '@/features/theme/useScrollClearance'
import { useHomeFeed } from './hooks/useHomeFeed'
import type { DiscoveryContext } from '@/providers/registry/contextDiscovery'

function renderSection(config: SectionConfig, refreshKey: number, feed: ReturnType<typeof useHomeFeed>) {
  switch (config.type) {
    case 'quickPicks':
      return <QuickPicksSection key={config.key} picks={feed.quick} />
    case 'recentlyPlayed':
      return <RecentlyPlayed key={config.key} items={feed.recent} />
    case 'continuePlaying':
      return <ContinuePlayingSection key={config.key} />
    case 'recentlyAdded':
    case 'mostPlayed':
    case 'setAside':
      return <LibraryAlbumShelf key={config.key} kind={config.type} albums={feed.library[config.type]} />
    case 'charts':
      return <ChartsSection key={config.key} {...feed.charts} />
    case 'topArtists':
      return <TopArtistsSection key={config.key} {...feed.chartArtists} />
    case 'becauseYouListened':
      return <BecauseYouListenedSection key={config.key} artistName={config.artistName!} refreshKey={refreshKey} />
    case 'genre':
      return <GenreSection key={config.key} genre={config.genre!} refreshKey={refreshKey} />
    case 'serverRandom':
      return <ServerRandomSection key={config.key} sectionKey={config.key} {...feed.random} />
    case 'serverNowPlaying':
      return <ServerNowPlayingSection key={config.key} sectionKey={config.key} />
    case 'localMix':
      return <LocalMixSection key={config.key} sectionKey={config.key} refreshKey={refreshKey} songs={feed.mix} pending={feed.mixPending} />
    case 'lbSimilarArtistsForYou':
      return <LBSimilarForYouSection key={config.key} sectionKey={config.key} {...feed.similar} />
    case 'lbCreatedFor':
      return <LBCreatedForSection key={config.key} sectionKey={config.key} mixType={config.mixType!} refreshKey={refreshKey} />
    default:
      return null
  }
}

export default function Home() {
  const { t } = useTranslation()
  const icons = useIconSize();
  const scrollClearance = useScrollClearance()

  // Re-tapping the active tab returns to the top of the feed, the way every
  // iOS tab bar behaves. React Navigation drives this off the same `tabPress`
  // the custom tab bar already emits, so the two stay in step.
  const scrollRef = useRef<ScrollView>(null)
  useScrollToTop(scrollRef)

  const { colors } = useTheme()
  const rad = useRadius()
  const [refreshKey, setRefreshKey] = useState(0)
  const [mood, setMood] = useState<'all' | DiscoveryContext>('all')
  const { resume, library, server, sources } = useDailyLayout(refreshKey)
  const isOffline = useIsOffline()
  // The stronger signal, for the banner only: the shelves below are outside
  // sources, which need the internet rather than the music server.
  const serverReachable = useServerReachable()
  const banner = connectivityBanner({ isOffline, serverReachable })
  const sourceUses = useSelector(selectSourceUses)
  const homeServerEnabled = useSelector(selectHomeServerSectionsEnabled)
  const homeVisibility = useSelector(selectHomeShelfVisibilityMap)
  const shelfOrders = useSelector(selectHomeShelfOrders)
  // Memoised, down to the rendered elements. Home re-renders whenever
  // something it reads changes, and a section element built fresh on every
  // render re-renders that whole shelf even when nothing about it changed —
  // which on a track change was every shelf on the screen, measured as a
  // single 160–190ms commit. Handing React the same element lets it skip them.
  const visibleResume = useMemo(
    () => customizeHomeSections(resume, homeVisibility, resolveHomeShelfOrder(shelfOrders?.resume, resume.map(s => s.key))),
    [resume, homeVisibility, shelfOrders]
  )
  const visibleLibrary = useMemo(
    () => customizeHomeSections(library, homeVisibility, resolveHomeShelfOrder(shelfOrders?.library, library.map(s => s.key))),
    [library, homeVisibility, shelfOrders]
  )
  const visibleServer = useMemo(
    () => customizeHomeSections(server, homeVisibility, resolveHomeShelfOrder(shelfOrders?.server, server.map(s => s.key))),
    [server, homeVisibility, shelfOrders]
  )
  const visibleSources = useMemo(() => {
    const bySource: Partial<Record<HomeShelfTier, SectionConfig[]>> = {}
    for (const tier of HOME_SOURCE_TIERS) {
      const sections = sources[tier.source] ?? []
      bySource[tier.source] = customizeHomeSections(
        sections, homeVisibility, resolveHomeShelfOrder(shelfOrders?.[tier.source], sections.map(s => s.key))
      )
    }
    return bySource
  }, [sources, homeVisibility, shelfOrders])
  const api = useApi()
  const [isRefreshing, setIsRefreshing] = useState(false)

  // The spinner clears when the refresh's fetches complete — see
  // `RefreshSettler`, which is mounted only while one is in flight.
  const clearRefreshing = useCallback(() => setIsRefreshing(false), [])

  const onRefresh = useCallback(() => {
    if (!isOffline && sourceUses[CATALOGUE_HOME_USE]) refreshCatalogueDiscovery();
    setIsRefreshing(true)
    setRefreshKey(k => k + 1)
  }, [isOffline, sourceUses])

  const { mixes, discoveries, activity } = useMemo(() => {
    const byUse = HOME_SOURCE_TIERS.flatMap(tier =>
      !isOffline && sourceUses?.[`${tier.source}.homeShelves`] ? visibleSources[tier.source] ?? [] : []);
    const serverSections = api.discovery && homeServerEnabled ? visibleServer : [];
    const localMix = homeServerEnabled ? visibleServer.filter(config => config.type === 'localMix') : [];
    const mixes = [...localMix, ...byUse.filter(config => config.type === 'lbCreatedFor')];
    const artistShelf = byUse.find(config => config.type === 'lbSimilarArtistsForYou') ??
      byUse.find(config => config.type === 'topArtists');
    const albumShelf = byUse.find(config => config.type === 'charts') ?? serverSections.find(config => config.type === 'serverRandom');
    const discoveries = [artistShelf, albumShelf].flatMap(shelf => shelf ? [shelf] : []);
    return { mixes, discoveries, activity: serverSections.filter(config => config.type === 'serverNowPlaying') };
  }, [api.discovery, homeServerEnabled, isOffline, sourceUses, visibleServer, visibleSources]);
  const feed = useHomeFeed({
    refreshKey, online: !isOffline, resume: visibleResume, library: visibleLibrary, discoveries,
    recommended: homeVisibility.unifiedRecommendations !== false,
    mix: mixes.some(config => config.type === 'localMix'),
  })
  const visibleDiscoveries = discoveries.filter(config => {
    if (config.type === 'charts') return feed.charts.isLoading || feed.charts.data.length > 0;
    if (config.type === 'topArtists') return feed.chartArtists.isLoading || feed.chartArtists.data.length > 0;
    return true;
  })

  const sectionGroup = (configs: SectionConfig[], title: string) => configs.length > 0 && (
    <SourceGroup
      sectionKeys={configs.map(config => config.key)}
      header={<Text accessibilityRole="header" style={[styles.groupHeading, { color: colors.subtext }]}>{t(title)}</Text>}
    >
      {configs.map(config => renderSection(config, refreshKey, feed))}
    </SourceGroup>
  );

  const generalFeed = (
    <ScrollView
      ref={scrollRef}
      // Transparent over the theme's background image, which HomeScreen draws behind it.
      style={[styles.container, { backgroundColor: colors.background }, mood !== 'all' && styles.inactive]}
      pointerEvents={mood === 'all' ? 'auto' : 'none'}
      accessibilityElementsHidden={mood !== 'all'}
      importantForAccessibility={mood === 'all' ? 'auto' : 'no-hide-descendants'}
      contentContainerStyle={[styles.content, { paddingBottom: scrollClearance }]}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={onRefresh}
          tintColor={colors.secondary}
        />
      }
    >
      {isRefreshing && <RefreshSettler onSettled={clearRefreshing} />}
      {/* Library and Search both say when the server is out of reach; Home was
          the one tab that changed silently, and it is the tab where the change
          is largest — every discovery shelf goes, because each is a request.
          It said it on `isOffline` alone, which is the case NetInfo already
          makes obvious; the one worth announcing is the device being online
          while the server is not, and that is the one it stayed quiet for.
          Two states, two sentences: "offline" is a lie when the phone has
          signal and the server is simply out of reach. */}
      {banner && (
        <StatusBanner
          icon={<CloudOff size={icons.badge} color={colors.subtext} />}
          text={t(banner === 'offline' ? 'explore.offlineBanner' : 'common.serverUnreachableBanner')}
          style={styles.offlineBanner}
          testID="home-offline-banner"
        />
      )}
      <ResumeQueueBanner />
      <DownloadsInProgressBanner />

      {visibleResume.map(config => renderSection(config, refreshKey, feed))}
      {homeVisibility.unifiedRecommendations !== false && (
        <DiscoveryRecommendationsSection songs={feed.recommended} pending={feed.recommendationsPending}
          personalized={feed.personalized} sourcesBySong={feed.sourcesBySong} />
      )}
      {mixes.filter(config => config.type === 'localMix').map(config => renderSection(config, refreshKey, feed))}
      {sectionGroup(mixes.filter(config => config.type === 'lbCreatedFor'), 'explore.sections.createdForYou')}
      {sectionGroup(visibleDiscoveries, 'explore.sections.discoverMusic')}

      {Object.values(feed.library).some(items => items.length > 0) && (
        <>
          <View style={styles.libraryRow}>
            <View style={[styles.accentTick, { backgroundColor: colors.themeColor, borderRadius: rad.thumb }]} />
            <Text
              accessibilityRole="header"
              style={[styles.libraryText, { color: colors.subtext }]}
            >
              {t('explore.sections.fromYourLibrary')}
            </Text>
          </View>
          {visibleLibrary.map(config => renderSection(config, refreshKey, feed))}
        </>
      )}

      {activity.map(config => renderSection(config, refreshKey, feed))}
    </ScrollView>
  );
  return (
    <View style={styles.container}>
      <HomeMoodBar value={mood} onChange={setMood} />
      <View style={styles.container}>
        {generalFeed}
        {mood !== 'all' && <ContextDiscoveryFeed key={mood} context={mood} online={!isOffline} />}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  inactive: { opacity: 0 },
  content: {
    paddingTop: spacing.xs,
  },
  // The same inset Library's banner takes, so the two tabs put it in the
  // same place rather than each finding its own.
  offlineBanner: {
    marginHorizontal: spacing.page,
    marginBottom: spacing.sm,
  },
  // One quiet eyebrow for every group — the discovery tiers and "From your
  // library" alike — on the page inset, matching the Library tab's
  // "Collection"/"Browse" framing. The shelf titles stay the content headlines;
  // a bright group headline here competed with them and with the next group.
  groupHeading: {
    ...typography.label,
    paddingHorizontal: spacing.page,
    paddingTop: spacing.section,
    paddingBottom: spacing.xs,
  },
  // The personal tier carries the accent tick; discovery groups stay plain, so
  // "what is yours" and "what we suggest" read at different visual weights.
  libraryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.page,
    paddingTop: spacing.section,
    paddingBottom: spacing.xs,
  },
  accentTick: { width: 3, height: 14 },
  libraryText: { ...typography.label },
})
