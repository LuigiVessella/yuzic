import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from '@/components/Text';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/features/theme/useTheme';
import { usePlayingActions } from '@/features/playback/PlayingContext';
import { usePlayableSongResolver } from '@/features/song/usePlayableSongResolver';
import { useSongActionSheets } from '@/features/entity-actions/SongActionSheetContext';
import PickCard from '@/features/home/components/PickCard';
import { useWindowLayout } from '@/features/layout/useWindowLayout';
import { useTextScale } from '@/features/theme/textScale';
import {
  selectSongPlayCounts,
  selectSongLastPlayedAt,
} from '@/state/redux/selectors/statsSelectors';
import { useAlbumsById } from '@/features/album/useAlbumsById';
import { useSongsById } from '@/features/song/useSongsById';
import { seededShuffle } from '@/features/home/hooks/useDailyLayout';
import type { Song } from '@/domain/entities/Song';
import {
  QUICK_PICKS_CANDIDATE_POOL,
  QUICK_PICKS_DECAY_MS,
  SECTION_H_PADDING,
} from '@/features/home/constants';
import { spacing, typography } from '@/constants/design';
import { quickPickGrid } from '@/features/home/homeGrid';

export function useQuickPicks(refreshKey: number): Song[] {
  const songsById = useSongsById();
  const playCounts = useSelector(selectSongPlayCounts);
  const lastPlayedAt = useSelector(selectSongLastPlayedAt);

  return useMemo(() => {
    const now = Date.now();
    const scored: { song: Song; score: number }[] = [];

    // Only iterate songs that actually have stats — avoids scanning the full 9000-song
    // library on every play count change (O(played) instead of O(library)).
    const idsWithStats = new Set([...Object.keys(playCounts), ...Object.keys(lastPlayedAt)]);

    for (const id of idsWithStats) {
      const song = songsById.get(id);
      if (!song) continue;
      const count = playCounts[id] ?? 0;
      const ts = lastPlayedAt[id] ?? 0;
      const recency = ts > 0 ? Math.exp(-(now - ts) / QUICK_PICKS_DECAY_MS) : 0;
      const freq = count > 0 ? Math.min(1, Math.log(count + 1) / Math.log(50)) : 0;
      scored.push({ song, score: recency * 0.8 + freq * 0.2 });
    }

    scored.sort((a, b) => b.score - a.score);
    const pool = scored.slice(0, QUICK_PICKS_CANDIDATE_POOL).map(s => s.song);
    if (refreshKey === 0) return pool;
    return seededShuffle(pool, (Math.imul(refreshKey, 1664525) + 1013904223) | 0);
  }, [songsById, playCounts, lastPlayedAt, refreshKey]);
}

export default function QuickPicksSection({ picks }: { picks: Song[] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const albums = useAlbumsById();
  const { playRecording } = usePlayingActions();
  const { resolvePlayableSong } = usePlayableSongResolver();
  const { width: screenWidth, fontScale } = useWindowLayout();
  const textScale = useTextScale();
  const grid = quickPickGrid(screenWidth, fontScale * textScale);
  const { openSongOptions } = useSongActionSheets();

  const handlePress = (song: Song) => playRecording(song);

  const handleOptions = async (song: Song) => {
    const resolved = await resolvePlayableSong(song.nativeId, { allowNetwork: false });
    openSongOptions(resolved?.song ?? song);
  };

  // Hide the whole section until there's something to show, rather than leading
  // Home with an empty placeholder. It reappears once the user has play history.
  if (picks.length === 0) return null;

  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.secondary }]}>
        {t('explore.sections.quickPicks')}
      </Text>

      <View style={[styles.page, { width: grid.width }]}>
        {picks.map(song => (
          <PickCard key={song.localId} cover={song.cover}
            fallbackCover={albums.get(song.album.nativeId)?.cover ?? song.album.cover}
            title={song.title} subtitle={song.artist.name} width={grid.tile} artworkSize={grid.cover}
            onPress={() => { void handlePress(song); }}
            onOptions={() => { void handleOptions(song); }} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  title: {
    ...typography.sectionTitle,
    marginBottom: spacing.sm,
    paddingHorizontal: SECTION_H_PADDING,
  },
  page: {
    alignSelf: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingHorizontal: SECTION_H_PADDING,
  },
});
