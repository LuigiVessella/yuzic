import React, { useCallback, useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/components/Text';
import { FlashList } from '@shopify/flash-list';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';

import type { Song } from '@/domain/entities/Song';
import type { LocalId } from '@/domain/identity/LocalId';
import { resourceFromBookmarkSnapshot } from '@/features/playback/bookmarkSnapshot';
import { usePlayingActions } from '@/features/playback/PlayingContext';
import { useTheme } from '@/features/theme/useTheme';
import { useRadius } from '@/features/theme/useRadius';
import { useCatalogStore } from '@/features/library/useCatalogStore';
import { selectPersistedPlaybackBookmarks } from '@/state/redux/selectors/playbackSelectors';
import {
  SECTION_H_PADDING as H_PADDING,
  SECTION_GRID_GAP,
} from '@/features/home/constants';
import { getSectionItemWidth } from './sectionStyles';
import OptionsTile from './OptionsTile';
import Touchable from '@/components/Touchable';
import { MediaImage } from '@/components/MediaImage';
import { spacing, typography } from '@/constants/design';

type Entry = { song: Song; positionMs: number };

/**
 * Home shelf that surfaces long-form tracks with a saved resume position —
 * the local bookmark map now feeds every provider (Navidrome via server
 * bookmarks, Jellyfin/Emby via PlaybackPositionTicks), so this row is a
 * genuine "pick back up" surface regardless of what backs the app.
 *
 * Ordered by most-recently-paused; tapping a tile plays the track (auto-
 * resume is already wired into PlayingContext, so it lands at the saved
 * position without this component having to seek explicitly).
 */
const MAX_ENTRIES = 8;

export default function ContinuePlayingSection() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const rad = useRadius();
  const { width: screenWidth } = useWindowDimensions();
  const { playRecording, playSong } = usePlayingActions();
  // Already keyed by `localId`, which is what the bookmark join below needs:
  // the store builds that index once for the app rather than once per
  // component.
  const { songs } = useCatalogStore();
  const bookmarks = useSelector(selectPersistedPlaybackBookmarks);

  const itemSize = useMemo(
    () => getSectionItemWidth(screenWidth),
    [screenWidth]
  );

  // Bookmarks map is keyed by `song.localId` (see useBookmarkManager) and
  // ordered by most-recent updatedAt.
  //
  // Two sources, because there are two kinds of entry. A library track is
  // joined against the synced library, which stays authoritative for
  // re-tagging and artwork — and a bookmark for a track no longer there is
  // dropped, since a row with no title is worse than a shorter shelf.
  //
  // A podcast episode is never in that library: its `localId` cannot collide
  // with a real track's, so the join can never match and every podcast
  // bookmark falls through to the snapshot branch. Those carry a snapshot
  // written beside the position, which is what draws them here —
  // `resourceFromBookmarkSnapshot` rebuilds the domain Song from it (the
  // stream URL is irrelevant here since `playSong` resolves a fresh one
  // itself, so this passes an empty placeholder).
  const entries = useMemo<Entry[]>(() => {
    return Object.entries(bookmarks)
      .map(([songId, entry]) => {
        const song = songs.get(songId as LocalId);
        if (song) return { song, positionMs: entry.positionMs, updatedAt: entry.updatedAt };
        if (!entry.snapshot) return null;
        const resource = resourceFromBookmarkSnapshot(songId as LocalId, entry.snapshot, '');
        if (!resource) return null;
        return { song: resource.song, positionMs: entry.positionMs, updatedAt: entry.updatedAt };
      })
      .filter((e): e is Entry & { updatedAt: number } => e !== null)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_ENTRIES);
  }, [bookmarks, songs]);

  const handlePress = useCallback((entry: Entry) => {
    // Player auto-resumes to the saved position when it loads (see
    // useBookmarkManager wiring in PlayingContext) and resolves a fresh
    // stream URL from the song's own provenance/streamId internally — no
    // credentialled URL needs building here.
    if (entry.song.contentKind === 'song') void playRecording(entry.song);
    else void playSong(entry.song);
  }, [playRecording, playSong]);

  const renderEntry = useCallback(({ item }: { item: Entry }) => (
    <OptionsTile
      entity={{ kind: 'song', song: item.song }}
      cover={item.song.cover}
      title={item.song.title}
      subtitle={item.song.artist.name}
      size={itemSize}
      radius={rad.card}
      onPress={() => handlePress(item)}
    />
  ), [handlePress, itemSize, rad.card]);

  if (entries.length === 0) return null;

  // The most-recently-paused track leads as a featured "pick back up" card —
  // the personal listening is the protagonist of Home, not one tile among ten.
  // The thin bar is the saved resume position over the track's own length, read
  // from the local bookmark map; it informs, it does not control playback.
  const [featured, ...rest] = entries;
  const featuredDurationMs = featured.song.durationSeconds * 1000;
  const resumePct = featuredDurationMs > 0
    ? Math.min(100, Math.max(0, (featured.positionMs / featuredDurationMs) * 100))
    : 0;

  return (
    <View style={styles.container}>
      <Text style={[styles.title, { color: colors.secondary }]}>
        {t('explore.sections.continuePlaying')}
      </Text>
      <Touchable
        accessibilityRole="button"
        accessibilityLabel={t('a11y.rows.titleAndSubtitle', { title: featured.song.title, subtitle: featured.song.artist.name })}
        onPress={() => handlePress(featured)}
        style={[styles.hero, { backgroundColor: colors.card, borderRadius: rad.card }]}
      >
        <MediaImage cover={featured.song.cover} size="thumb" style={[styles.heroArt, { borderRadius: rad.thumb }]} />
        <View style={styles.heroBody}>
          <Text numberOfLines={2} style={[styles.heroTitle, { color: colors.secondary }]}>{featured.song.title}</Text>
          <Text numberOfLines={1} style={[styles.heroSubtitle, { color: colors.subtext }]}>{featured.song.artist.name}</Text>
          <View style={[styles.track, { backgroundColor: colors.muted, borderRadius: rad.pill }]}>
            <View style={[styles.fill, { backgroundColor: colors.themeColor, borderRadius: rad.pill, width: `${resumePct}%` }]} />
          </View>
        </View>
      </Touchable>
      {rest.length > 0 && (
        <FlashList
          horizontal
          data={rest}
          keyExtractor={(e) => e.song.localId}
          overrideItemLayout={(layout) => { (layout as { size?: number }).size = itemSize; }}
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          contentContainerStyle={{ paddingHorizontal: H_PADDING }}
          ItemSeparatorComponent={() => <View style={{ width: SECTION_GRID_GAP }} />}
          renderItem={renderEntry}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingTop: spacing.md, paddingBottom: spacing.sm },
  title: { ...typography.sectionTitle, marginBottom: spacing.md, marginLeft: H_PADDING },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: H_PADDING,
    marginBottom: spacing.md,
    padding: spacing.md,
  },
  heroArt: { width: 88, height: 88 },
  heroBody: { flex: 1, minWidth: 0, gap: spacing.xxs },
  heroTitle: { ...typography.rowTitle, fontWeight: '600' },
  heroSubtitle: { ...typography.caption },
  track: { height: 3, marginTop: spacing.xs, overflow: 'hidden' },
  fill: { height: 3 },
});
