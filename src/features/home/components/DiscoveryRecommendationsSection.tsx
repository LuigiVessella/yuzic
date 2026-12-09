import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Ellipsis } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { spacing, typography } from '@/constants/design';
import { Text } from '@/components/Text';
import IconActionButton from '@/components/IconActionButton';
import MediaListRow from '@/components/MediaListRow';
import SkeletonListRow from '@/components/SkeletonListRow';
import { useSongActionSheets } from '@/features/entity-actions/SongActionSheetContext';
import { usePlayingActions, usePlayingState } from '@/features/playback/PlayingContext';
import Touchable from '@/components/Touchable';
import type { Song } from '@/domain/entities/Song';
import { useTheme } from '@/features/theme/useTheme';
import { useIconSize } from '@/features/theme/useIconSize';
import { COLLABORATIVE_SOURCE } from '@/providers/registry/collaborativeDiscovery';

type Props = {
  songs: Song[];
  pending?: boolean;
  personalized: boolean;
  sourcesBySong?: ReadonlyMap<Song['localId'], ReadonlySet<string>>;
};
const PREVIEW_SIZE = 6;

export default function DiscoveryRecommendationsSection({ songs, pending, personalized, sourcesBySong }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const icons = useIconSize();
  const { playRecording } = usePlayingActions();
  const { currentSong } = usePlayingState();
  const { openSongOptions } = useSongActionSheets();
  const [expanded, setExpanded] = useState(false);

  if (!songs.length && !pending) return null;

  return (
    <View testID="home-unified-recommendations">
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.secondary }]}>
        {t(personalized ? 'explore.sections.recommendedForYou' : 'explore.sections.libraryPicks')}
      </Text>
      {!songs.length && pending && <SkeletonListRow />}
      {(expanded ? songs : songs.slice(0, PREVIEW_SIZE)).map(song => (
        <MediaListRow
          key={song.localId}
          title={song.title}
          subtitle={[song.artist.name, song.album.title].filter(Boolean).join(' · ')}
          annotation={sourcesBySong?.get(song.localId)?.has(COLLABORATIVE_SOURCE)
            ? t('explore.sections.collaborativeAttribution') : undefined}
          selected={currentSong?.localId === song.localId}
          cover={song.cover}
          fallbackCover={song.album.cover}
          neutralCover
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
      {songs.length > PREVIEW_SIZE && (
        <Touchable accessibilityRole="button" accessibilityState={{ expanded }} style={styles.more} onPress={() => setExpanded(value => !value)}>
          <Text style={[typography.label, { color: colors.themeColor }]}>
            {expanded ? t('explore.sections.showFewer') : t('explore.sections.showMore')}
          </Text>
        </Touchable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { ...typography.sectionTitle, paddingHorizontal: spacing.page, paddingTop: spacing.section, paddingBottom: spacing.sm },
  more: { alignSelf: 'flex-start', marginHorizontal: spacing.page, paddingVertical: spacing.md },
});
