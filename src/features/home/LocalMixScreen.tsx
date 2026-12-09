import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useScrollClearance } from '@/features/theme/useScrollClearance';
import { ListMusic } from 'lucide-react-native';

import { DetailHeaderBar } from '@/components/DetailHeader';
import EmptyState from '@/components/EmptyState';
import SongRow from '@/components/rows/SongRow';
import LoadingSongRow from '@/components/rows/SongRow/Loading';
import { Text } from '@/components/Text';
import { useTheme } from '@/features/theme/useTheme';
import { contentWidth, iconSize, spacing, typography } from '@/constants/design';
import CollectionActions from '@/features/library/CollectionActions';
import { useLocalMix } from './hooks/useLocalMix';
import { useMixPlayback } from './hooks/useMixPlayback';
import { useHomeMixSelection } from './hooks/useHomeMixSelection';

/** Complete, playable view of Home's daily local-first mix. */
export default function LocalMixScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  // The list ended in a flat `spacing.xl`, which is a guess at the room the
  // playing bar needs and not one this screen can make: the bar's height moves
  // with the safe-area inset and with whether anything is playing, and under
  // the translucent dock the tabs take no layout space at all. The last track
  // sat behind both. This reads the real heights, as every other list does.
  const scrollClearance = useScrollClearance();
  const { refreshKey: rawRefreshKey, selection } = useLocalSearchParams<{ refreshKey?: string; selection?: string }>();
  const refreshKey = Number.parseInt(rawRefreshKey ?? '0', 10) || 0;
  const { songs: fullMix, candidates, isLoading } = useLocalMix(refreshKey);
  const songs = useHomeMixSelection(selection, candidates, fullMix);

  const { librarySongs, playLibrary, playFrom } = useMixPlayback(songs);

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <DetailHeaderBar
        title={t('explore.sections.localMix')}
        subtitle={songs.length ? t('library.count.items', { count: songs.length }) : undefined}
      />
      {isLoading ? (
        <View style={styles.list}>
          {Array.from({ length: 6 }).map((_, index) => <LoadingSongRow key={index} />)}
        </View>
      ) : songs.length ? (
        <ScrollView contentContainerStyle={[styles.list, { paddingBottom: scrollClearance }]}>
          {librarySongs.length > 0 && (
            <View style={styles.actions}>
              <CollectionActions
                onPlay={() => { void playLibrary({ shuffle: false }); }}
                onShuffle={() => { void playLibrary({ shuffle: true }); }}
              />
              {librarySongs.length !== songs.length && (
                <Text style={[styles.actionsHint, { color: colors.subtext }]}>
                  {t('explore.sections.localMixLibraryActions')}
                </Text>
              )}
            </View>
          )}
          {songs.map(song => (
            <SongRow
              key={song.localId}
              song={song}
              onPress={() => { void playFrom(song); }}
            />
          ))}
        </ScrollView>
      ) : (
        <EmptyState
          icon={<ListMusic size={iconSize.emptyState} color={colors.subtext} />}
          message={t('library.collection.empty')}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: {
    width: '100%',
    maxWidth: contentWidth.readable,
    alignSelf: 'center',
  },
  actions: { paddingHorizontal: spacing.page, paddingTop: spacing.sm, paddingBottom: spacing.md },
  actionsHint: { ...typography.rowSubtitle, marginTop: spacing.sm },
});
