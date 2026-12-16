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
import { useSongFavorite } from '@/features/favorites/useSongFavorite';
import { useHubStatus } from '@/features/external-streaming/useHubStatus';
import { useWantRowStatus } from '@/features/wants/useWantRowStatus';
import { canGet } from '@/features/wants/jobStatus';
import WantStatusBadge from '@/features/wants/WantStatusBadge';
import { selectWantsForActiveServer } from '@/state/redux/selectors/wantsSelectors';
import { sharedIdentifier } from '@/domain/identity/matching';
import { FAVORITES_ID } from '@/constants/favorites';
import Touchable from '@/components/Touchable';
import { formatDuration } from '@/components/formatDuration';
import { hitSlopFor, spacing, statusColor } from '@/constants/design';
import type { Song } from '@/domain/entities/Song';
import type { Want } from '@/state/redux/slices/wantsSlice';

// ── Local song row ─────────────────────────────────────────────────────────────

type LocalRowProps = {
  song: Song;
  playlistId: string;
};

/**
 * A recommendation the library already holds.
 *
 * The heart is the favourite control, the same one every other row draws. It
 * used to be a `CirclePlus`, which on this screen means "add to the playlist" —
 * so the one affordance a listener had for keeping a track was the glyph for
 * putting it into a list, and the playlist-add next to it said the same thing
 * differently. Adding to the playlist stays, clearly labelled as itself.
 */
export const LocalRow: React.FC<LocalRowProps> = ({ song, playlistId }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const icons = useIconSize();
  const { playRecording } = usePlayingActions();
  const addToPlaylist = useAddSongToPlaylist();
  const { isFavorite, toggle: toggleFavorite } = useSongFavorite(song);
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
        <View style={styles.actions}>
          <Touchable
            accessibilityRole="button"
            accessibilityLabel={t(isFavorite ? 'a11y.rows.removeFromFavorites' : 'a11y.rows.addToFavorites', { title: song.title })}
            onPress={() => toggleFavorite({
              t,
              quiet: true,
              favorite: {
                title: song.title,
                artist: song.artist.name,
                cover: song.album.cover.kind === 'none' ? song.cover : song.album.cover,
              },
            })}
            hitSlop={hitSlopFor(icons.row)}
            style={styles.actionBtn}
          >
            <Heart size={icons.secondary} color={isFavorite ? statusColor.favorite : colors.subtext} fill={isFavorite ? statusColor.favorite : 'none'} />
          </Touchable>
          {playlistId !== FAVORITES_ID && (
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
                : <CirclePlus size={icons.secondary} color={(adding || added) ? colors.placeholder : colors.subtext} />}
            </Touchable>
          )}
        </View>
      }
    />
  );
};

// ── External song row ──────────────────────────────────────────────────────────

type ExternalRowProps = {
  song: Song;
  /** A downloader that fetches tracks. The hub counts on its own — see below. */
  hasDownloader: boolean;
  onDownload: (song: Song) => void;
};

/**
 * The want this row stands for, if there is one.
 *
 * Matched on identity as well as on the row's own id, because a track saved
 * from Deezer and browsed again from another provider is the same recording and
 * the same outstanding request. Only track wants qualify: an album want shares
 * its record ids with every track on it, and reading one as the other would
 * hang an album's progress under a song that was never asked for.
 */
function wantForSong(wants: readonly Want[], song: Song): Want | undefined {
  return wants.find(want => want.unit === 'track'
    && (want.localId === song.localId
      || Boolean(sharedIdentifier(want.externalIds ?? {}, song.externalIds ?? {}))));
}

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

  const { isFavorite, toggle: toggleFavorite } = useSongFavorite(song);
  // The hub is not a downloader, so a listener with only the Bridge connected
  // has no track downloader and still has one Get that works. Availability here
  // is the hub's own capability answer, never a guess from which endpoints it
  // happens to expose.
  const { status: hubStatus } = useHubStatus();
  const canAcquire = hasDownloader || hubStatus.access === 'enabled';
  const wants = useSelector(selectWantsForActiveServer);
  const statusOf = useWantRowStatus();
  const want = wantForSong(wants, song);
  const status = want ? statusOf(want) : null;
  // A Get already in flight is not a thing to do twice: the row reports what
  // the job is doing where the acquisition button would otherwise sit. `saved`
  // and `failed` both still offer the Get, which is `canGet`.
  const showBadge = status !== null && !canGet(status);
  // Il cloud appare solo quando il brano non è in libreria e può essere acquisito.
  const showCloud = !owned && canAcquire && !showBadge;

  return (
    <MediaListRow
      title={song.title}
      subtitle={`${song.artist.name}${song.durationSeconds ? ` · ${formatDuration(song.durationSeconds)}` : ''}`}
      subtitleTrailing={showBadge && status ? <WantStatusBadge status={status} /> : undefined}
      cover={song.cover}
      onPress={() => { void playRecording(browsedSong); }}
      variant="compact"
      trailing={
        <View style={styles.actions}>
          <Touchable
            accessibilityRole="button"
            accessibilityLabel={t(isFavorite ? 'a11y.rows.removeFromFavorites' : 'a11y.rows.addToFavorites', { title: song.title })}
            onPress={() => toggleFavorite({
              t,
              quiet: true,
              favorite: {
                title: song.title,
                artist: song.artist.name,
                cover: song.album.cover.kind === 'none' ? song.cover : song.album.cover,
              },
            })}
            hitSlop={hitSlopFor(icons.row)}
            style={styles.actionBtn}
          >
            <Heart size={icons.secondary} color={isFavorite ? statusColor.favorite : colors.secondary} fill={isFavorite ? statusColor.favorite : 'none'} />
          </Touchable>
          {showCloud && (
            <Touchable
              accessibilityRole="button"
              accessibilityLabel={t('a11y.playlist.downloadSong', { title: song.title })}
              onPress={() => onDownload(song)}
              hitSlop={hitSlopFor(icons.row)}
              style={styles.actionBtn}
            >
              <CloudDownload size={icons.secondary} color={colors.subtext} />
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
