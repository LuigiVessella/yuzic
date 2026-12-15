import { fontScaleCap, hitSlopFor, motion, spacing, stateLayer, statusColor, typography } from '@/constants/design';
import React, { memo, useCallback, useEffect } from 'react';
import { useListDensity } from '@/features/theme/useListDensity';
import { View, StyleSheet } from 'react-native';
import { Text } from '@/components/Text';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
} from 'react-native-reanimated';
import { Heart, ArrowDownCircle, Ellipsis } from 'lucide-react-native';

import type { Song } from '@/domain/entities/Song';
import type { PlayableCollection } from '@/features/playback/playingTypes';
import { usePlayingActions } from '@/features/playback/PlayingContext';
import { useSongActionSheets } from '@/features/entity-actions/SongActionSheetContext';
import MediaListRow from '@/components/MediaListRow';
import { useTheme } from '@/features/theme/useTheme';
import { useIconSize } from '@/features/theme/useIconSize';
import { useTranslation } from 'react-i18next';
import { useDownloadState } from '@/features/offline/DownloadContext';
import { formatDuration } from '@/components/formatDuration';
import Touchable from '@/components/Touchable';
import SongOptions from '@/components/options/SongOptions';
import { useSheetRef } from '@/components/useSheetRef';
import { useLocalFirst } from '@/features/library/useLocalFirst';
import { useSongFavorite } from '@/features/favorites/useSongFavorite';

type SongRowSong = Song;

/**
 * True when `song` came from an external catalog (Deezer/etc) rather than
 * the user's library — read off `provenance`, the one place that
 * distinction lives now that there is a single `Song` type. Mirrors
 * `isExternalSongOrigin` in `components/options/SongOptions`.
 */
export function isExternalSong(song: SongRowSong): boolean {
  return song.provenance.origin === 'integration';
}

type Props = {
  song: SongRowSong;
  collection?: PlayableCollection;
  onPress?: () => void;
  variant?: 'default' | 'albumCompact';
  showDownloadedDot?: boolean;
  isFavorite?: boolean;
  /** External-song-only: album context for its options sheet. */
  albumTitle?: string;
  /** External-song-only: album context for its options sheet. */
  albumArtist?: string;
  /** External-song-only: resolved clip for the explicit preview option. */
  previewUrl?: string;
};

/**
 * The track's position on the record, drawn in the gutter before the title.
 *
 * Shared by both row kinds because an album screen mixes them: a discovered
 * album whose tracks the library already holds renders local rows beside
 * external ones, and two gutters on one list reads as a broken table.
 */
const TrackIndex: React.FC<{ number: number; color: string }> = ({ number, color }) => (
  <Text
    style={[styles.trackNumber, { color }]}
    numberOfLines={1}
    maxFontSizeMultiplier={fontScaleCap.glyph}
  >
    {number}
  </Text>
);

const ExternalSongRowView: React.FC<{
  song: Song;
  albumTitle: string;
  albumArtist: string;
  previewUrl?: string;
  onPress?: () => void;
  /** The album screen's running order; null everywhere else. */
  trackNumber?: number | null;
}> = ({ song, albumTitle, albumArtist, previewUrl, onPress, trackNumber = null }) => {
  const { colors } = useTheme();
  const icons = useIconSize();
  const { t } = useTranslation();
  const density = useListDensity();
  const optionsSheetRef = useSheetRef();

  const { playRecording } = usePlayingActions();
  const handlePress = onPress ?? (() => { void playRecording(song); });
  // The row's heart is the same control the player's is: it reads the one
  // reconciled favourite state and writes to whoever holds it, so a track that
  // is both starred and saved does not answer to two different hearts.
  const { isFavorite, toggle: toggleFavorite } = useSongFavorite(song);

  return (
    <>
      <MediaListRow
        title={song.title}
        subtitle={`${song.artist.name || albumArtist}${song.durationSeconds > 0 ? ` • ${formatDuration(song.durationSeconds)}` : ''}`}
        cover={song.cover}
        fallbackCover={song.album.cover}
        onPress={handlePress}
        showCover={false}
        variant="compact"
        rowStyle={{ paddingVertical: density.trackRowPadding }}
        leading={trackNumber !== null ? <TrackIndex number={trackNumber} color={colors.subtext} /> : undefined}
        trailing={
          <View style={styles.rowRight}>
            <Touchable
              accessibilityRole="button"
              accessibilityLabel={t(isFavorite ? 'a11y.rows.removeFromFavorites' : 'a11y.rows.addToFavorites', { title: song.title })}
              onPress={() => toggleFavorite({
                t,
                quiet: true,
                favorite: {
                  title: song.title,
                  artist: song.artist.name || albumArtist,
                  cover: song.album.cover.kind === 'none' ? song.cover : song.album.cover,
                },
              })}
              hitSlop={hitSlopFor(18)}
              style={styles.favoriteBtn}
            >
              <Heart size={icons.inline} color={isFavorite ? statusColor.favorite : colors.secondary} fill={isFavorite ? statusColor.favorite : 'none'} />
            </Touchable>
            <Touchable
              accessibilityRole="button"
              accessibilityLabel={t('a11y.common.moreOptions')}
              onPress={() => optionsSheetRef.current?.present()}
              hitSlop={hitSlopFor(18)}
            >
              <Ellipsis size={icons.row} color={colors.secondary} />
            </Touchable>
          </View>
        }
      />

      <SongOptions
        ref={optionsSheetRef}
        selectedSong={song}
        albumTitle={albumTitle}
        albumArtist={albumArtist}
        previewUrl={previewUrl}
      />
    </>
  );
};

const SongRow: React.FC<Props> = ({
  song: browsedSong,
  collection,
  onPress,
  variant = 'default',
  showDownloadedDot = false,
  isFavorite = false,
  albumTitle,
  albumArtist,
  previewUrl,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const icons = useIconSize();
  // Local first: a browsed track the library already holds is *this* library's
  // track from here down — the full recording rather than a thirty-second
  // sample, with the library's own row, options and favourite state. See
  // features/library/localFirst for the one rule this asks.
  const { preferLocalSong } = useLocalFirst();
  const song = preferLocalSong(browsedSong);
  const { playRecording, playSongInCollection } = usePlayingActions();
  const { openSongOptions } = useSongActionSheets();
  const { isTrackDownloaded } = useDownloadState();
  const density = useListDensity();
  const isAlbumCompact = variant === 'albumCompact';

  // Hooks must run unconditionally in the same order on every render, so the
  // library-only bits (download state, favorite animation) still run for an
  // external song — same as they were simply absent for it before the merge,
  // just now computed and discarded rather than never mounted.
  const downloaded = !isExternalSong(song) && isTrackDownloaded(song.localId);

  /**
   * The track's position on the record.
   *
   * Only on the album variant, which is the only place the running order is
   * the point — in a playlist or a search result the number would be the
   * song's position on some other record entirely, which is worse than no
   * number at all. Null when the server didn't tag one, rather than a
   * guessed index: a gap in the numbering is information, and a made-up "7"
   * beside a track the server calls untracked is not.
   */
  const trackNumber = isAlbumCompact && typeof song.trackNumber === 'number' && song.trackNumber > 0
    ? song.trackNumber
    : null;

  const heartOpacity = useSharedValue(isFavorite ? 1 : 0);
  useEffect(() => {
    heartOpacity.value = withTiming(isFavorite ? 1 : 0, { duration: motion.favorite });
  }, [isFavorite, heartOpacity]);
  const heartStyle = useAnimatedStyle(() => ({ opacity: heartOpacity.value }));

  const handlePress = useCallback(() => {
    if (onPress) {
      onPress();
      return;
    }
    if (collection && !isExternalSong(song)) {
      void playSongInCollection(song, collection, false);
    } else {
      void playRecording(browsedSong);
    }
  }, [onPress, collection, song, browsedSong, playRecording, playSongInCollection]);

  const openOptions = useCallback(() => {
    if (!isExternalSong(song)) openSongOptions(song);
  }, [openSongOptions, song]);

  if (isExternalSong(song)) {
    return (
      <ExternalSongRowView
        song={song}
        albumTitle={albumTitle ?? ''}
        albumArtist={albumArtist ?? ''}
        previewUrl={previewUrl}
        onPress={onPress}
        trackNumber={trackNumber}
      />
    );
  }

  return (
    <>
      <MediaListRow
        title={song.title}
        testID="song-row"
        subtitle={`${song.artist.name || t('songOptions.unknownArtist')}${song.durationSeconds > 0 ? ` • ${formatDuration(song.durationSeconds)}` : ''}`}
        cover={song.cover}
        fallbackCover={song.album.cover}
        onPress={handlePress}
        showCover={!isAlbumCompact}
        variant="compact"
        rowStyle={isAlbumCompact ? { paddingVertical: density.trackRowPadding } : undefined}
        leading={trackNumber !== null ? <TrackIndex number={trackNumber} color={colors.subtext} /> : undefined}
        trailing={
          <View style={styles.rowRight}>
            <Animated.View style={heartStyle}>
              <Heart size={icons.inline} color={statusColor.favorite} fill={statusColor.favorite} />
            </Animated.View>
            {downloaded && (isAlbumCompact || showDownloadedDot) && (
              <ArrowDownCircle size={icons.inline} color={colors.subtext} />
            )}
            <Touchable
              onPress={openOptions}
              hitSlop={hitSlopFor(18)}
              accessibilityRole="button"
              accessibilityLabel={t('a11y.rows.options', { title: song.title })}
            >
              <Ellipsis size={icons.row} color={colors.secondary} />
            </Touchable>
          </View>
        }
      />
    </>
  );
};

const styles = StyleSheet.create({
  trackNumber: {
    // Smaller and quieter than the artist line beside it. At subtitle size and
    // full subtext weight the numbers read as a column of their own competing
    // with the titles, which is the opposite of what an index is for — it
    // should be findable when looked for and invisible when not.
    ...typography.caption,
    opacity: stateLayer.pressedOpacity,
    // Fixed width and right-aligned so the titles form a straight edge whether
    // the record has nine tracks or nineteen. Tabular figures keep "11" the
    // same width as "17", which proportional digits do not.
    width: 20,
    marginRight: spacing.md,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.inlineGap,
  },
  favoriteBtn: {
    padding: spacing.xs,
  },
});

export default memo(SongRow);
