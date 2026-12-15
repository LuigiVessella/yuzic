import React, { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { CloudDownload, Heart, Play } from 'lucide-react-native';

import { DetailActionRow, DetailCircleAction, DetailPlayAction } from '@/components/DetailHeader';
import { Text } from '@/components/Text';
import GetReviewSheet from '@/components/options/GetReviewSheet';
import { useSheetRef } from '@/components/useSheetRef';
import { iconSize, onDark, onDarkAlpha, statusColor, typography } from '@/constants/design';
import type { Playlist } from '@/domain/entities/Playlist';
import type { Song } from '@/domain/entities/Song';
import { makeLocalId } from '@/domain/identity/LocalId';
import type { AlbumScreenModel } from '@/features/album/useAlbumScreenModel';
import { promptConnectDownloader } from '@/features/downloaders/connectDownloaderPrompt';
import { useAnyAlbumDownloaderConnected } from '@/features/downloaders/registry';
import { useFavoriteExternalToggle } from '@/features/entity-actions/shared/favoriteExternalActions';
import { playableSongs } from '@/features/album/trackPlayability';
import { usePlayingActions } from '@/features/playback/PlayingContext';
import { useTheme } from '@/features/theme/useTheme';
import { useIconSize } from '@/features/theme/useIconSize';
import { useIsFavoriteAlbum } from '@/features/favorites/useIsFavorite';

/**
 * Get, play-a-preview and Want for an album nobody's server has.
 *
 * Split out of the header when it crossed the file-shape gate, which is the
 * same place the artist header already keeps its two rows. Nothing here
 * changed in the move except the Want beside the Get.
 */
export default function ExternalActionRow({ model }: { model: AlbumScreenModel }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const icons = useIconSize();
  const canDownload = useAnyAlbumDownloaderConnected();
  const { playSongInCollection, playSongs } = usePlayingActions();
  const { album, songs, playability, externalStatus: albumStatus } = model;
  const downloadSheetRef = useSheetRef();

  const previewSongs = useMemo(() => playableSongs(songs, playability).filter(song => song.contentKind === 'preview'), [songs, playability]);
  const librarySongs = useMemo(() => songs.filter(song => song.provenance.origin === 'server'), [songs]);

  // There is no real playlist behind "play the previews we could resolve" —
  // it's a transient queue seed, not a server object — so this builds a
  // minimal-but-valid domain `Playlist` wrapper, namespaced under the
  // external album's own provenance since that's the only origin these
  // preview tracks have. Mirrors the equivalent build in
  // `components/options/ArtistOptions`.
  const previewCollection = useMemo<{ playlist: Playlist; songs: Song[] } | null>(() => {
    if (!album) return null;
    const provenance = album.provenance;
    const playlist: Playlist = {
      localId: makeLocalId('playlist', provenance, `preview-${album.nativeId}`),
      nativeId: album.nativeId,
      provenance,
      externalIds: {},
      title: album.title,
      cover: album.cover,
      isOwned: false,
      songIds: previewSongs.map((song: Song) => song.localId),
    };
    return { playlist, songs: previewSongs };
  }, [album, previewSongs]);

  const handlePlay = useCallback(() => {
    if (!previewSongs.length || !previewCollection) return;
    playSongInCollection(previewSongs[0], previewCollection);
  }, [previewSongs, previewCollection, playSongInCollection]);

  const handleDownload = useCallback(() => {
    if (albumStatus.kind !== 'none') return;
    // Nothing connected to send it to: say so and offer to connect one, rather
    // than a greyed-out button that swallows the tap.
    if (!canDownload) {
      promptConnectDownloader('album');
      return;
    }
    downloadSheetRef.current?.present();
  }, [canDownload, albumStatus.kind, downloadSheetRef]);

  const isFavoriteExternal = useIsFavoriteAlbum(album);
  const { toggle: toggleFavoriteExternal } = useFavoriteExternalToggle(album?.localId, 'album');

  if (!album) return null;

  return (
    <>
      <DetailActionRow>
        {librarySongs.length > 0 ? (
          <>
            <DetailPlayAction
              onPress={() => { void playSongs(librarySongs, { contextId: album.localId }); }}
              accessibilityLabel={t('album.playLibraryTracks')}
            >
              <Text style={[typography.label, { color: onDark.text }]}>{t('album.playLibraryTracks')}</Text>
            </DetailPlayAction>
            <DetailCircleAction onPress={handleDownload} accessibilityLabel={t('a11y.detail.downloadToServer')}>
              <CloudDownload size={icons.row} color={colors.secondary} />
            </DetailCircleAction>
          </>
        ) : (
          <DetailPlayAction
            onPress={handleDownload}
            disabled={albumStatus.kind !== 'none'}
            accessibilityLabel={t('a11y.detail.downloadToServer')}
          >
            <CloudDownload
              size={iconSize.control}
              color={!canDownload || albumStatus.kind !== 'none' ? onDarkAlpha.disabled : onDark.text}
            />
          </DetailPlayAction>
        )}

        {previewSongs.length > 0 && (
          <DetailCircleAction onPress={handlePlay} accessibilityLabel={t('a11y.detail.playPreview')}>
            <Play size={icons.row} color={colors.secondary} fill={colors.secondary} />
          </DetailCircleAction>
        )}

        {/* Preferito beside Get, rather than only inside the `⋯`. The heart
            controls membership in the Favorites collection; Get is a separate
            acquisition and never starts from the heart. */}
        <DetailCircleAction
          onPress={() => toggleFavoriteExternal({
            externalIds: album.externalIds,
            title: album.title,
            artist: album.artist.name,
            cover: album.cover,
          })}
          accessibilityLabel={t(isFavoriteExternal ? 'a11y.detail.removeFromFavorites' : 'a11y.detail.addToFavorites')}
        >
          <Heart
            size={icons.row}
            color={isFavoriteExternal ? statusColor.favorite : colors.secondary}
            fill={isFavoriteExternal ? statusColor.favorite : 'none'}
          />
        </DetailCircleAction>
      </DetailActionRow>

      <GetReviewSheet album={album} wantOrigin="album-page" sheetRef={downloadSheetRef} />
    </>
  );
}
