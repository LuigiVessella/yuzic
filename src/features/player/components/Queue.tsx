import React, { useState, useCallback, memo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { View, StyleSheet, Switch } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { Text } from '@/components/Text';
import ReorderableList, { reorderItems, useReorderableDrag } from 'react-native-reorderable-list';
import { GripVertical, ChevronLeft, Pause, Play, SkipForward, X } from 'lucide-react-native';
import { usePlayingState, usePlayingActions, usePlayingQueueVersion } from '@/features/playback/PlayingContext';
import { MediaImage } from '@/components/MediaImage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAlbumsById } from '@/features/album/useAlbumsById';
import { selectAutoplayEnabled, setAutoplayEnabled } from '@/features/settings/playback/state';
import type { Song } from '@/domain/entities/Song';
import Touchable from '@/components/Touchable';
import { iconSize, onDark, spacing, typography, veil } from '@/constants/design';
import { useRadius } from '@/features/theme/useRadius';
import SpinningLoaderCircle from '@/components/SpinningLoaderCircle';
import { useListDensity } from '@/features/theme/useListDensity';
import QueueStatus from './QueueStatus';

type QueueRow = { song: Song; occurrenceId?: string; recommended: boolean; pending?: boolean; unavailable?: boolean };

type QueueItemProps = {
  item: Song;
  index: number;
  isCurrent: boolean;
  recommended: boolean;
  pendingId?: string;
  unavailable?: boolean;
  onRemovePending: (occurrenceId: string) => void;
  onPress: (index: number, pendingId?: string) => void;
};

function queueItemPropsAreEqual(prev: QueueItemProps, next: QueueItemProps) {
  return (
    prev.item.localId === next.item.localId &&
    prev.item.title === next.item.title &&
    prev.item.artist.name === next.item.artist.name &&
    prev.index === next.index &&
    prev.isCurrent === next.isCurrent &&
    prev.recommended === next.recommended &&
    prev.pendingId === next.pendingId &&
    prev.unavailable === next.unavailable &&
    prev.onRemovePending === next.onRemovePending &&
    prev.onPress === next.onPress
  );
}

const QueueItem = memo(
  ({ item, index, isCurrent, recommended, pendingId, unavailable, onRemovePending, onPress }: QueueItemProps) => {
    const { t } = useTranslation();
    const rad = useRadius();
    const density = useListDensity();
    // The drag handle comes from the list rather than being threaded down as a
    // prop, so it stays out of the memo comparison above.
    const drag = useReorderableDrag();
    return (
    <View style={styles.queueRow}>
    <Touchable
      onPress={() => onPress(index, pendingId)}
      onLongPress={drag}
      accessibilityRole="button"
      accessibilityState={{ selected: isCurrent }}
      style={[
        styles.queueItem,
        { borderRadius: rad.md, paddingVertical: density.trackRowPadding },
        isCurrent && styles.activeQueueItem,
      ]}
    >
      <MediaImage
        cover={item.cover}
        fallbackCover={item.album.cover}
        size="thumb"
        style={[styles.artwork, { borderRadius: rad.md }]}
      />

      <View style={styles.metadata}>
        <Text
          style={[styles.title, isCurrent && styles.titleActive]}
          numberOfLines={1}
        >
          {item.title}
        </Text>
        <Text style={styles.artist} numberOfLines={1}>
          {recommended ? t('playing.queue.recommendedByAutoplay', { artist: item.artist.name }) : item.artist.name}
        </Text>
        {unavailable && <Text style={styles.artist} accessibilityLiveRegion="polite">{t('playing.queue.trackUnavailable')}</Text>}
      </View>

      <GripVertical color={onDark.mutedText} />
    </Touchable>
    {pendingId && (
      <Touchable accessibilityRole="button" accessibilityLabel={t('playing.queue.removeRecommendation')}
        style={styles.removeRecommendation} onPress={() => onRemovePending(pendingId)}>
        <X size={iconSize.control} color={onDark.mutedText} />
      </Touchable>
    )}
    </View>
    );
  },
  queueItemPropsAreEqual
);

QueueItem.displayName = 'QueueItem';

const Queue: React.FC<{ onBack: () => void; width: number }> = ({
  onBack,
  width,
}) => {
  const { t } = useTranslation();
  const rad = useRadius();
  const { currentSong, currentIndex, isPlaying, isBuffering, discoveryStatus, continuationStatus } = usePlayingState();
  const dispatch = useDispatch();
  const autoplay = useSelector(selectAutoplayEnabled);
  const { getQueue, getQueueReferences, getPendingQueue, removePending, skipTo, moveTrack, pauseSong, resumeSong,
    skipToNext, playPending, cancelContinuation } = usePlayingActions();
  const queueVersion = usePlayingQueueVersion();

  const albumsById = useAlbumsById();
  const insets = useSafeAreaInsets();

  const [queue, setQueue] = useState<QueueRow[]>([]);

  useEffect(() => {
    const references = getQueueReferences();
    const ready = getQueue().map((song, index) => ({
      song,
      occurrenceId: references[index]?.occurrenceId,
      recommended: references[index]?.context === 'autoplay',
    }));
    const pending = getPendingQueue().map(({ song, reference }) => ({
      song, occurrenceId: reference.occurrenceId, recommended: true, pending: true,
      unavailable: reference.state === 'unavailable',
    }));
    setQueue([...ready, ...pending]);
  }, [getQueue, getQueueReferences, getPendingQueue, queueVersion]);

  const currentAlbum = currentSong?.album.nativeId ? albumsById.get(currentSong.album.nativeId) : undefined;
  const firstRecommended = queue.findIndex((item, index) => index > currentIndex && item.recommended);
  const atTail = currentIndex >= 0 && currentIndex === queue.length - 1;

  const handleSongClick = useCallback(
    (index: number, pendingId?: string) => {
      if (pendingId) playPending(pendingId);
      else void skipTo(index);
    },
    [playPending, skipTo]
  );

  const handleReorder = useCallback(
    ({ from, to }: { from: number; to: number }) => {
      if (Boolean(queue[from]?.pending) !== Boolean(queue[to]?.pending)) return;
      setQueue(current => reorderItems(current, from, to));
      moveTrack(from, to);
    },
    [moveTrack, queue]
  );

  const renderItem = useCallback(
    ({ item, index }: { item: QueueRow; index: number }) => (
      <View>
        {index === firstRecommended && <Text style={styles.subLabel}>{t('playing.queue.recommendedNext')}</Text>}
        {index === currentIndex + 1 && !item.recommended && <Text style={styles.subLabel}>{t('playing.queue.yourQueue')}</Text>}
        <QueueItem
          item={item.song}
          recommended={item.recommended}
          pendingId={item.pending ? item.occurrenceId : undefined}
          unavailable={item.unavailable && continuationStatus?.occurrenceId !== item.occurrenceId}
          onRemovePending={removePending}
          index={index}
          isCurrent={index === currentIndex}
          onPress={handleSongClick}
        />
      </View>
    ),
    [continuationStatus?.occurrenceId, currentIndex, firstRecommended, handleSongClick, removePending, t]
  );

  return (
    <View testID="playing-queue" style={[styles.container, { width }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Touchable
          testID="queue-back-button"
          accessibilityRole="button"
          accessibilityLabel={t('a11y.queueBackToPlayer')}
          onPress={onBack}
          style={styles.backButton}
        >
          <ChevronLeft size={iconSize.large} color={onDark.text} />
        </Touchable>

        {currentSong && (
          <MediaImage
            cover={currentSong.cover}
            fallbackCover={currentSong.album.cover}
            size="thumb"
            style={[styles.headerImage, { borderRadius: rad.md }]}
          />
        )}

        <View style={styles.headerTextContainer}>
          {currentSong && <Text style={styles.nowPlayingArtist}>{t('playing.queue.nowPlaying')}</Text>}
          <Text style={styles.nowPlayingTitle} numberOfLines={1}>
            {currentSong?.title}
          </Text>
          <Text style={styles.nowPlayingArtist} numberOfLines={1}>
            {currentSong?.artist.name}
          </Text>
        </View>

        <View style={styles.playControls}>
          <Touchable
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? t('a11y.player.pause') : t('a11y.player.play')}
            onPress={isPlaying ? pauseSong : resumeSong}
            style={[styles.controlButton, { borderRadius: rad.md }]}
          >
            {isBuffering
              ? <SpinningLoaderCircle size={iconSize.control} color={onDark.text} />
              : isPlaying
              ? <Pause size={iconSize.control} color={onDark.text} fill={onDark.text} />
              : <Play size={iconSize.control} color={onDark.text} fill={onDark.text} />
            }
          </Touchable>

          <Touchable
            accessibilityRole="button"
            accessibilityLabel={t('a11y.player.next')}
            onPress={skipToNext}
            style={[styles.controlButton, { borderRadius: rad.md }]}
          >
            <SkipForward size={iconSize.control} color={onDark.text} fill={onDark.text} />
          </Touchable>
        </View>
      </View>

      <View style={styles.queueHeading}>
        <Text style={styles.sectionLabel}>{t('playing.queue.title')}</Text>
        <View style={styles.autoplayControl}>
          <Text style={styles.artist}>{t('settings.player.autoplay')}</Text>
          <Switch accessibilityLabel={t('settings.player.autoplay')} value={autoplay}
            onValueChange={enabled => { dispatch(setAutoplayEnabled(enabled)); }} />
        </View>
      </View>
      <Text style={styles.subLabel}>
        {currentAlbum
          ? t('playing.queue.playingFromAlbum', { album: currentAlbum.title })
          : t('playing.queue.playingFromQueue')}
      </Text>
      <QueueStatus discovery={atTail && !autoplay ? 'autoplay-disabled' : atTail ? discoveryStatus : undefined}
        continuation={continuationStatus} onCancel={cancelContinuation} />

      {/* List */}
      <ReorderableList
        data={queue}
        keyExtractor={(item, index) => item.occurrenceId ?? `${item.song.localId}:${index}`}
        onReorder={handleReorder}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: insets.bottom + spacing.scrollClearance,
        }}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={7}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxl
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xl,
  },

  backButton: {
    padding: spacing.sm,
    marginRight: spacing.sm,
    marginLeft: -8,
  },

  playControls: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: spacing.md,
  },

  controlButton: {
    padding: spacing.tight,
    marginLeft: spacing.tight,
    backgroundColor: veil.rowSelected,
  },

  headerImage: {
    width: 60,
    height: 60,
    marginRight: spacing.md,
  },

  headerTextContainer: {
    flex: 1,
  },

  nowPlayingTitle: {
    ...typography.navigationTitle,
    fontWeight: '500',
    color: onDark.text,
  },

  nowPlayingArtist: {
    ...typography.rowSubtitle,
    color: onDark.subtext,
  },

  queueHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },

  autoplayControl: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
  },

  sectionLabel: {
    ...typography.navigationTitle,
    color: onDark.text,
    marginBottom: spacing.xxs,
  },

  subLabel: {
    ...typography.caption,
    color: onDark.mutedText,
    marginBottom: spacing.md,
  },

  // Vertical padding comes from the density setting at render, not from here:
  // the queue is a whole record's worth of track rows and was the one primary
  // list in the app that held still when the setting changed.
  queueItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
  },

  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  removeRecommendation: {
    padding: spacing.sm,
  },

  activeQueueItem: {
    backgroundColor: veil.row,
  },

  artwork: {
    width: 50,
    height: 50,
    marginRight: spacing.md,
  },

  metadata: {
    flex: 1,
  },

  title: {
    ...typography.body,
    color: onDark.text,
  },

  titleActive: {
    fontWeight: '500',
  },

  artist: {
    ...typography.rowSubtitle,
    color: onDark.subtext,
  },
});

export default Queue;
