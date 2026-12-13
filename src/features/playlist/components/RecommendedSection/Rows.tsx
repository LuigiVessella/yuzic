import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { CheckCircle, CirclePlus, CloudDownload, Ellipsis, Heart } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';
import { notify } from '@/components/toast';

import { useTheme } from '@/features/theme/useTheme';
import { useIconSize } from '@/features/theme/useIconSize';
import MediaListRow from '@/components/MediaListRow';
import { usePlayingActions } from '@/features/playback/PlayingContext';
import { useSongActionSheets } from '@/features/entity-actions/SongActionSheetContext';
import { useAddSongToPlaylist } from '@/features/playlist/useAddSongToPlaylist';
import { useLocalFirst } from '@/features/library/useLocalFirst';
import { useIsFavoriteReconciled } from '@/features/favorites/useIsFavoriteReconciled';
import { useFavoriteExternalToggle } from '@/features/entity-actions/shared/favoriteExternalActions';
import { selectIsWanted } from '@/state/redux/selectors/wantsSelectors';
import { useHubStatus } from '@/features/external-streaming/useHubStatus';
import { useAnyTrackDownloaderConnected } from '@/features/downloaders/registry';
import Touchable from '@/components/Touchable';
import { formatDuration } from '@/components/formatDuration';
import { hitSlopFor, spacing, statusColor } from '@/constants/design';
import type { Song } from '@/domain/entities/Song';

// ── Local song row ─────────────────────────────────────────────────────────────

type LocalRowProps = {
  song: Song;
  playlistId: string;
};

export const LocalRow: React.FC<LocalRowProps> = ({ song, playlistId }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const icons = useIconSize();
  const { playRecording } = usePlayingActions();
  const addToPlaylist = useAddSongToPlaylist();
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);

  const handlePress = () => playRecording(song);

  const handleAdd = useCallback(async () => {
    if (adding || added) return;
    setAdding(true);
    try {
      await addToPlaylist.mutateAsync({ playlistId, songId: song.nativeId });
      setAdded(true);
      notify.success(t('playlist.recommended.added'));
    } catch {
      notify.error(t('playlist.recommended.addFailed'));
    } finally {
      setAdding(false);
    }
  }, [adding, added, addToPlaylist, playlistId, song.nativeId, t]);

  return (
    <MediaListRow
      title={song.title}
      subtitle={`${song.artist.name}${song.durationSeconds ? ` · ${formatDuration(song.durationSeconds)}` : ''}`}
      cover={song.cover}
      onPress={() => void handlePress()}
      variant="compact"
      trailing={
        <Touchable
          accessibilityRole="button"
          accessibilityLabel={t(added ? 'a11y.playlist.songAdded' : 'a11y.playlist.addSong', { title: song.title })}
          accessibilityState={{ disabled: adding || added }}
          onPress={() => void handleAdd()}
          hitSlop={hitSlopFor(icons.row)}
          style={styles.actionBtn}
          disabled={adding || added}
        >
          {added
            ? <CheckCircle size={icons.secondary} color={colors.placeholder} />
            : <CirclePlus size={icons.secondary} color={(adding || added) ? colors.placeholder : colors.subtext} />
          }
        </Touchable>
      }
    />
  );
};

// ── External song row ──────────────────────────────────────────────────────────

type ExternalRowProps = {
  song: Song;
  hasDownloader: boolean;
  onDownload: (song: Song) => void;
};

export const ExternalRow: React.FC<ExternalRowProps> = ({ song: browsedSong, hasDownloader, onDownload }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const icons = useIconSize();
  const { playRecording } = usePlayingActions();
  const { openSongOptions } = useSongActionSheets();
  const { localSong } = useLocalFirst();
  // Local first: a recommendation the library already holds is played in full
  // from the library, not sampled — see features/library/localFirst.
  const owned = localSong(browsedSong);
  const song = owned ?? browsedSong;

  const isFavoriteExternal = useIsFavoriteReconciled(song);
  const { toggle: toggleFavoriteExternal } = useFavoriteExternalToggle(song.localId, 'track');
  const isWanted = useSelector(selectIsWanted(song.localId));
  const canDownload = useAnyTrackDownloaderConnected();
  const { status: hubStatus } = useHubStatus();
  const hubGet = hubStatus.access === 'enabled';
  // Il cloud appare solo quando il brano non è in libreria e può essere acquisito.
  // Un Want già salvato non nasconde il cloud: Want è intenzione, non possesso.
  const showCloud = !owned && (canDownload || hubGet);

  return (
    <MediaListRow
      title={song.title}
      subtitle={`${song.artist.name}${song.durationSeconds ? ` · ${formatDuration(song.durationSeconds)}` : ''}`}
      cover={song.cover}
      onPress={() => { void playRecording(browsedSong); }}
      variant="compact"
      trailing={
        <View style={styles.actions}>
          <Touchable
            accessibilityRole="button"
            accessibilityLabel={t(isFavoriteExternal ? 'a11y.rows.removeFromFavorites' : 'a11y.rows.addToFavorites', { title: song.title })}
            onPress={() => toggleFavoriteExternal({
              externalIds: song.externalIds,
              title: song.title,
              artist: song.artist.name,
              cover: song.album.cover.kind === 'none' ? song.cover : song.album.cover,
            })}
            hitSlop={hitSlopFor(icons.row)}
            style={styles.actionBtn}
          >
            <Heart size={icons.secondary} color={isFavoriteExternal ? statusColor.favorite : colors.secondary} fill={isFavoriteExternal ? statusColor.favorite : 'none'} />
          </Touchable>
          {showCloud && (
            <Touchable
              accessibilityRole="button"
              accessibilityLabel={t('a11y.playlist.downloadSong', { title: song.title })}
              accessibilityState={{ disabled: !hasDownloader }}
              onPress={() => hasDownloader && onDownload(song)}
              disabled={!hasDownloader}
              hitSlop={hitSlopFor(icons.row)}
              style={styles.actionBtn}
            >
              <CloudDownload
                size={icons.secondary}
                color={hasDownloader ? colors.subtext : colors.muted}
              />
            </Touchable>
          )}
          <Touchable
            accessibilityRole="button"
            accessibilityLabel={t('a11y.rows.options', { title: song.title })}
            onPress={() => openSongOptions(browsedSong)}
            hitSlop={hitSlopFor(icons.row)}
            style={styles.actionBtn}
          >
            <Ellipsis size={icons.secondary} color={colors.subtext} />
          </Touchable>
        </View>
      }
    />
  );
};

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  actionBtn: { padding: spacing.xs },
});
