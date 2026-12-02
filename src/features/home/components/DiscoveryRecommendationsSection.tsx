import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Ellipsis } from 'lucide-react-native';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { spacing, typography } from '@/constants/design';
import { Text } from '@/components/Text';
import IconActionButton from '@/components/IconActionButton';
import MediaListRow from '@/components/MediaListRow';
import SkeletonListRow from '@/components/SkeletonListRow';
import { useSongActionSheets } from '@/features/entity-actions/SongActionSheetContext';
import { usePlayingActions } from '@/features/playback/PlayingContext';
import { useDiscoveryRecommendations } from '@/features/recommendations/useDiscoveryRecommendations';
import { selectHomeShelfItemCount } from '@/features/settings/home/state';
import { useTheme } from '@/features/theme/useTheme';
import { useIconSize } from '@/features/theme/useIconSize';

export default function DiscoveryRecommendationsSection({ refreshKey, online }: { refreshKey: number; online: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const icons = useIconSize();
  const count = useSelector(selectHomeShelfItemCount);
  const { songs, pending, personalized } = useDiscoveryRecommendations(refreshKey, count, online);
  const { playRecording } = usePlayingActions();
  const { openSongOptions } = useSongActionSheets();

  if (!songs.length && !pending) return null;

  return (
    <View testID="home-unified-recommendations">
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.secondary }]}>
        {t(personalized ? 'explore.sections.recommendedForYou' : 'explore.sections.libraryPicks')}
      </Text>
      {!songs.length && pending && <SkeletonListRow />}
      {songs.map(song => (
        <MediaListRow
          key={song.localId}
          title={song.title}
          subtitle={[song.artist.name, song.album.title].filter(Boolean).join(' · ')}
          cover={song.cover}
          fallbackCover={song.album.cover}
          onPress={() => { void playRecording(song, 'discovery'); }}
          variant="compact"
          trailing={
            <IconActionButton
              size="compact"
              icon={<Ellipsis size={icons.row} color={colors.secondary} />}
              onPress={() => openSongOptions(song)}
              accessibilityLabel={t('a11y.rows.options', { title: song.title })}
            />
          }
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { ...typography.navigationTitle, paddingHorizontal: spacing.page, paddingVertical: spacing.md },
});
