import React, { useState } from 'react';
import { resultKey } from '../searchRanking';
import { View, StyleSheet } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { Text } from '@/components/Text';
import { useTranslation } from 'react-i18next';

import { controlSize, iconSize, motion, spacing, typography } from '@/constants/design';
import { useTheme } from '@/features/theme/useTheme';
import { useReducedMotion } from '@/features/theme/useReducedMotion';
import SkeletonListRow from '@/components/SkeletonListRow';
import SpinningLoaderCircle from '@/components/SpinningLoaderCircle';
import Touchable from '@/components/Touchable';
import type { useSearchScreenModel } from '@/features/search/useSearchScreenModel';
import RecentSearches from './RecentSearches';
import SearchBrowse from '../browse/SearchBrowse';
import ResultRow from './results/ResultRow';

type Model = ReturnType<typeof useSearchScreenModel>;

/** The search feed groups recordings and other entities by type. */
export default function SearchResultsBody({ m }: { m: Model }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [expanded, setExpanded] = useState<string | null>(null);

  /**
   * Browse, recents, skeleton and results are four different bodies in one
   * scroll view, and the tab used to cut between them with nothing in
   * between — the screen simply became a different screen. They fade through
   * each other instead, rising a few points as they arrive, so moving
   * between the two states reads as one screen changing rather than two
   * screens swapping.
   *
   * `key` is what makes this work: Reanimated runs the exit animation only
   * when the element leaving and the element arriving are different nodes,
   * and without a key React reconciles them into one and animates nothing.
   */
  const branch = (key: string, children: React.ReactNode) => (
    <Animated.View
      key={key}
      entering={reduced ? undefined : BODY_ENTERING}
      exiting={reduced ? undefined : BODY_EXITING}
    >
      {children}
    </Animated.View>
  );

  /**
   * Nothing typed: browse, unless the tab is in its search state and there is
   * history to offer.
   *
   * Which of the two states the tab is in is `m.isSearching`, not the field's
   * focus — see `useSearchScreenModel`. Keying this on focus meant the body
   * changed out from under the reader every time the keyboard went away.
   *
   * Searching with no history yet keeps the browse tiles rather than
   * replacing them with a blank screen, which is what the old idle state did
   * to anyone who had not searched before.
   */
  if (m.query.trim() === '') {
    const hasHistory = m.recentQueries.length > 0 || m.recentEntities.length > 0;

    if (m.isSearching && hasHistory) {
      return branch('recents', (
        <RecentSearches
          queries={m.recentQueries}
          entities={m.recentEntities}
          onQueryPress={m.onRecentQueryPress}
          onEntityPress={m.onRecentEntityPress}
          onSongOptions={m.onRecentSongOptions}
          onRemove={m.onRemoveRecent}
          onClear={m.onClearRecent}
        />
      ));
    }

    return branch('browse', <SearchBrowse />);
  }

  if (m.isLoading && m.results.length === 0) {
    return branch('loading', <>{[...Array(8)].map((_, i) => <SkeletonListRow key={i} />)}</>);
  }

  const row = (result: Parameters<typeof ResultRow>[0]['result']) => (
    <ResultRow
      result={result}
      activeServerId={m.activeServerId}
      navigation={m.navigation}
      navigateToAlbum={m.navigateToAlbum}
      navigateToArtist={m.navigateToArtist}
      onSelect={m.selectResult}
      onSongPress={m.onSongPress}
      onSongOptions={m.onSongOptions}
      bridgePlay={m.bridgePlayFor(result)}
    />
  );

  const heading = (key: string) => (
    <Text key={key} accessibilityRole="header" style={[styles.heading, { color: colors.secondary }]}>{t(key)}</Text>
  );
  const contents: React.ReactNode[] = [];
  if (m.topResult) {
    contents.push(heading('search.topResult'), <View key={resultKey(m.topResult)}>{row(m.topResult)}</View>);
  }
  for (const type of ['song', 'album', 'artist', 'playlist'] as const) {
    const results = m.results.filter(result => result.type === type && result !== m.topResult);
    if (!results.length) continue;
    const section = `${m.query}:${type}`;
    const limited = m.resultType === 'all' && expanded !== section;
    contents.push(heading(`search.resultTypes.${type}`));
    for (const result of limited ? results.slice(0, 8) : results) {
      contents.push(<View key={resultKey(result)}>{row(result)}</View>);
    }
    if (limited && results.length > 8) {
      contents.push(
        <Touchable key={`expand:${type}`} accessibilityRole="button" onPress={() => setExpanded(section)} style={styles.retry}>
          <Text style={[typography.label, { color: colors.secondary }]}>{t('library.seeAll')}</Text>
        </Touchable>
      );
    }
  }
  return branch('results', (
    <>
      {contents}
      {(m.failedSources.length > 0 || m.hasError || m.degraded) && (
        <View style={styles.pending}>
          {m.failedSources.length > 0 && (
            <Text accessibilityLiveRegion="polite" style={[typography.caption, { color: colors.subtext }]}>{t('search.searchError')}</Text>
          )}
          <Touchable accessibilityRole="button" style={styles.retry} onPress={m.retry}>
            <Text style={[typography.label, { color: colors.secondary }]}>{t('search.retry')}</Text>
          </Touchable>
        </View>
      )}
      {m.noResultsForScope && (
        <Text testID="search-no-results" style={[styles.noResults, { color: colors.subtext }]}>{t('search.noResults')}</Text>
      )}
      {m.isLoading && <View style={styles.pending}><SpinningLoaderCircle size={iconSize.loader} color={colors.subtext} /></View>}
    </>
  ));
}

/** How far a body rises as it fades in — enough to read as arrival, not as travel. */
const BRANCH_RISE = 8;
const BODY_ENTERING = FadeIn.duration(motion.contentFade).withInitialValues({ transform: [{ translateY: BRANCH_RISE }] });
const BODY_EXITING = FadeOut.duration(motion.quick);

const styles = StyleSheet.create({
  pending: { alignItems: 'center', paddingVertical: spacing.md },
  heading: { ...typography.label, paddingHorizontal: spacing.page, paddingTop: spacing.lg, paddingBottom: spacing.xs },
  retry: { minHeight: controlSize.minimumTarget, justifyContent: 'center', paddingHorizontal: spacing.page },
  noResults: {
    ...typography.body,
    textAlign: 'center',
    marginTop: spacing.xl,
  },
});
