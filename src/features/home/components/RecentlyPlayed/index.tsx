import React, { memo, useCallback, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import MediaTile from '../MediaTile';
import SectionShelfHeader from '../SectionShelfHeader';
import { SHELF_INSET, shelfItemWidth } from '@/features/layout/shelf';
import { useTranslation } from 'react-i18next';
import { usePrefetchCovers } from '@/features/library/usePrefetchCovers';
import { playlistSongCount } from '@/domain/entities/Playlist';
import AlbumOptions from '@/components/options/AlbumOptions';
import PlaylistOptions from '@/components/options/PlaylistOptions';
import { useSheetRef } from '@/components/useSheetRef';
import { spacing } from '@/constants/design';
import { useRadius } from '@/features/theme/useRadius';
import { useWindowLayout } from '@/features/layout/useWindowLayout';
import type { RecentHomeItem } from '../../homeFeed';

// The shelf's own inset has to be the shared one: its heading comes from
// SectionShelfHeader, which is inset with every other shelf on the screen.
const H_PADDING = SHELF_INSET;
/** Tighter than the other shelves on purpose — this one draws three across. */
const GAP = spacing.controlGap;
const VISIBLE_ITEMS = 3.2;

/**
 * Its own density, the shared rule.
 *
 * Three and a bit tiles rather than two and a half, which is what makes this
 * shelf read as "what you were just listening to" rather than as another row
 * of covers — but the arithmetic over that number is the same arithmetic
 * every other shelf uses, and this one used to carry a fourth copy of it with
 * a gap count that was one out.
 */
const getItemWidth = (width: number) =>
  shelfItemWidth(width, { visible: VISIBLE_ITEMS, gap: GAP });

type TileProps = {
  item: RecentHomeItem;
  itemWidth: number;
};

/**
 * The same tile, for as long as it shows the same album or playlist.
 *
 * `ts` is not drawn, and it moves at the end of every song: the scrobble
 * stamps the album just played. Compared by default, every tile on the shelf
 * re-rendered at every track change for a number nobody sees.
 */
const sameTile = (prev: TileProps, next: TileProps) =>
  prev.itemWidth === next.itemWidth && sameRecentItem(prev.item, next.item);

const sameRecentItem = (a: RecentHomeItem, b: RecentHomeItem) => a.kind === b.kind && a.data === b.data;

const RecentTile = memo(function RecentTile({ item, itemWidth }: TileProps) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const sheetRef = useSheetRef();
  const [optionsMounted, setOptionsMounted] = useState(false);
  const rad = useRadius();

  const handlePress = useCallback(() => {
    // Server adapter identity — the album or playlist screen resolves it by id.
    if (item.kind === 'album') {
      navigation.navigate('albumView', { id: item.data.nativeId });
    } else {
      navigation.navigate('playlistView', { id: item.data.nativeId });
    }
  }, [item, navigation]);

  const handleLongPress = useCallback(() => {
    if (!optionsMounted) {
      setOptionsMounted(true);
      requestAnimationFrame(() => sheetRef.current?.present());
    } else {
      sheetRef.current?.present();
    }
  }, [optionsMounted, sheetRef]);

  // A shelf that mixes albums and playlists needs the type prefix on every
  // row — it's the only thing telling the two apart (see LibraryList's
  // `showTypeLabel`).
  const subtitle = item.kind === 'album'
    ? t('library.albumTypeLabel', { artist: item.data.artist.name })
    : t('playlist.subtext', { count: playlistSongCount(item.data) });

  return (
    <>
      <View style={[styles.item, { width: itemWidth }]}>
        <MediaTile
          cover={item.data.cover}
          title={item.data.title}
          subtitle={subtitle}
          size={itemWidth}
          radius={rad.card}
          onPress={handlePress}
          onLongPress={handleLongPress}
        />
      </View>
      {optionsMounted && (item.kind === 'album' ? (
        <AlbumOptions ref={sheetRef} album={item.data} hideGoToAlbum={false} />
      ) : (
        <PlaylistOptions ref={sheetRef} playlist={item.data} />
      ))}
    </>
  );
}, sameTile);

export default function RecentlyPlayed({ items }: { items: RecentHomeItem[] }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { width } = useWindowLayout();
  const itemWidth = getItemWidth(width);

  const coversToPrefetch = useMemo(() => items.map(i => i.data.cover), [items]);
  usePrefetchCovers(coversToPrefetch, 'grid');

  // The shelf stops at twelve. "Most recently played first" is a sort order
  // the library list already has, so the heading leads there rather than to a
  // screen built for this one shelf — the whole library in that order, not
  // just the dozen that fit. The list keeps its own name; the sort control is
  // what says how it is ordered.
  //
  // With `type: 'albums'`, which every other see-all on Home already carries.
  // Without it the heading opened the untyped list, whose rows include artists
  // and tracks — things this shelf never shows, and which the library index
  // offers as collections of their own. A recently-played playlist is not in
  // the destination, and doesn't claim to be: Playlists is a row of the
  // library index, sorted the same way.
  const openAll = useCallback(
    () => navigation.push('libraryCollectionView', {
      type: 'albums',
      sort: 'recent',
    }),
    [navigation]
  );

  // Hide the section entirely until there's play history to surface.
  if (!items.length) return null;

  return (
    <View style={styles.container}>
      <SectionShelfHeader
        testID="home-recently-played-see-all"
        title={t('explore.sections.recentlyPlayed')}
        seeAllLabel={t('library.seeAll')}
        onSeeAll={openAll}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        contentContainerStyle={styles.scrollContent}
      >
        {items.map(item => (
          <RecentTile key={`${item.kind}-${item.data.localId}`} item={item} itemWidth={itemWidth} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  scrollContent: {
    paddingHorizontal: H_PADDING,
    gap: GAP,
  },
  item: {
    minWidth: 0,
  },
});
