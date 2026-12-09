import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import { ChevronRight, Play } from 'lucide-react-native';
import { Text } from '@/components/Text';
import Touchable from '@/components/Touchable';
import { MediaImage } from '@/components/MediaImage';
import MediaListRow from '@/components/MediaListRow';
import SkeletonListRow from '@/components/SkeletonListRow';
import { controlSize, spacing, typography } from '@/constants/design';
import { useTheme } from '@/features/theme/useTheme';
import { useRadius } from '@/features/theme/useRadius';
import { useIconSize } from '@/features/theme/useIconSize';
import type { Song } from '@/domain/entities/Song';
import { useMixPlayback } from '../hooks/useMixPlayback';
import { useRememberHomeMix } from '../hooks/useHomeMixSelection';
import { hasHomeArtwork } from '../homeFeed';

const PREVIEW_TRACKS = 3;
const COLLAGE_SIZE = controlSize.mediaRowArt + spacing.lg;

function artworkSongs(songs: Song[]) {
  const seen = new Set<string>();
  return songs.filter(song => {
    const key = song.album.nativeId ? song.album.localId : song.localId;
    if (seen.has(key) || !hasHomeArtwork(song.cover) && !hasHomeArtwork(song.album.cover)) return false;
    seen.add(key);
    return true;
  }).slice(0, 4);
}

type Props = { sectionKey: string; refreshKey: number; songs: Song[]; pending: boolean };

export default function LocalMixSection({ refreshKey, songs, pending }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const rad = useRadius();
  const icons = useIconSize();
  const router = useRouter();
  const remember = useRememberHomeMix();
  const { playFrom, playLibrary, librarySongs } = useMixPlayback(songs);
  if (!songs.length && !pending) return null;

  const covers = artworkSongs(songs);
  const artists = [...new Set(songs.map(song => song.artist.name))].slice(0, 3).join(' · ');
  const artSize = covers.length === 1 ? COLLAGE_SIZE : (COLLAGE_SIZE - spacing.xxs) / 2;
  const openMix = () => router.push({
    pathname: '/localMixView', params: { refreshKey: String(refreshKey), selection: remember(songs) },
  });
  const playMix = () => {
    if (librarySongs.length) void playLibrary({ shuffle: false });
    else if (songs[0]) void playFrom(songs[0]);
  };
  const mixed = librarySongs.length > 0 && librarySongs.length !== songs.length;
  return (
    <View testID="home-mix-hero" style={[styles.card, {
      backgroundColor: colors.card, borderColor: colors.border, borderRadius: rad.card,
    }]}>
      <View style={styles.hero}>
        {covers.length > 0 && (
          <View style={[styles.collage, { borderRadius: rad.thumb }]}>
            {covers.map(song => (
              <MediaImage key={song.localId} cover={song.cover} fallbackCover={song.album.cover}
                size="grid" neutralFallback style={{ width: artSize, height: artSize }} />
            ))}
          </View>
        )}
        <Touchable
          testID="home-local-mix-see-all"
          accessibilityRole="button"
          onPress={openMix}
          disabled={!songs.length}
          style={styles.titleTarget}
        >
          <View style={styles.titleLine}>
            <Text accessibilityRole="header" style={[typography.sectionTitle, { color: colors.secondary, flexShrink: 1 }]}>
              {t('explore.sections.localMix')}
            </Text>
            <ChevronRight size={icons.row} color={colors.subtext} />
          </View>
          {!!artists && <Text numberOfLines={2} style={[typography.caption, { color: colors.subtext }]}>{artists}</Text>}
        </Touchable>
        {songs.length > 0 && (
          <Touchable
            testID="home-mix-play"
            accessibilityRole="button"
            accessibilityLabel={t('explore.mix.play')}
            accessibilityHint={mixed ? t('explore.sections.localMixLibraryActions') : undefined}
            style={[styles.play, { borderRadius: rad.pillFor(controlSize.detailPrimaryHeight), backgroundColor: colors.themeColor }]}
            onPress={playMix}
          >
            <Play size={icons.row} color={colors.onThemeColor} fill={colors.onThemeColor} />
          </Touchable>
        )}
      </View>
      {songs.length === 0 && pending ? <SkeletonListRow /> : (
        <View style={[styles.tracks, { borderTopColor: colors.border }]}>
          {songs.slice(0, PREVIEW_TRACKS).map(song => (
            <MediaListRow key={song.localId} testID={`home-mix-${song.localId}`} title={song.title} subtitle={song.artist.name}
              cover={song.cover} fallbackCover={song.album.cover} variant="compact" neutralCover
              onPress={() => { void playFrom(song); }} />
          ))}
          {mixed && <Text style={[styles.playHint, { color: colors.subtext }]}>{t('explore.mix.libraryHint')}</Text>}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: spacing.page, marginTop: spacing.section, marginBottom: spacing.sm, borderWidth: StyleSheet.hairlineWidth },
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  collage: { width: COLLAGE_SIZE, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xxs, overflow: 'hidden', alignSelf: 'center' },
  titleTarget: { flex: 1, minHeight: controlSize.minimumTarget, minWidth: 0, justifyContent: 'center', gap: spacing.xs },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  play: { width: controlSize.detailPrimaryHeight, height: controlSize.detailPrimaryHeight, alignItems: 'center', justifyContent: 'center' },
  tracks: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.xs },
  playHint: { ...typography.caption, marginHorizontal: spacing.page, marginVertical: spacing.xs },
});
