import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useScrollToTop } from '@react-navigation/native';
import { Ellipsis } from 'lucide-react-native';
import { Text } from '@/components/Text';
import Touchable from '@/components/Touchable';
import IconActionButton from '@/components/IconActionButton';
import MediaListRow from '@/components/MediaListRow';
import SkeletonListRow from '@/components/SkeletonListRow';
import { controlSize, spacing, typography } from '@/constants/design';
import { usePlayingActions } from '@/features/playback/PlayingContext';
import { useSongActionSheets } from '@/features/entity-actions/SongActionSheetContext';
import { useTheme } from '@/features/theme/useTheme';
import { useIconSize } from '@/features/theme/useIconSize';
import { useScrollClearance } from '@/features/theme/useScrollClearance';
import { useContextDiscovery } from '@/features/recommendations/useContextDiscovery';
import { COLLABORATIVE_SOURCE } from '@/providers/registry/collaborativeDiscovery';
import { CONTEXT_INDEX_SOURCE, CONTEXT_TAG_SOURCE, type DiscoveryContext } from '@/providers/registry/contextDiscovery';

function useRetryReady(retryAt?: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!retryAt) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, retryAt - Date.now()));
    return () => clearTimeout(timer);
  }, [retryAt]);
  return !retryAt || now >= retryAt;
}

export default function ContextDiscoveryFeed({ context, online }: {
  context: DiscoveryContext; online: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const icons = useIconSize();
  const clearance = useScrollClearance();
  const scroll = React.useRef<ScrollView>(null);
  useScrollToTop(scroll);
  const { playRecording } = usePlayingActions();
  const { openSongOptions } = useSongActionSheets();
  const feed = useContextDiscovery(context, online);
  const { pending, incomplete } = feed;
  const hasContent = feed.songs.length > 0;
  const retryReady = useRetryReady(feed.retryAt);
  const message = !online ? t('explore.mood.offline') : !feed.available ? t('explore.mood.noSources')
    : incomplete ? t(hasContent ? 'explore.mood.partial' : 'explore.mood.failed')
    : !hasContent && !pending ? t('explore.mood.empty') : null;

  return (
    <ScrollView ref={scroll} testID="home-context-feed" style={styles.page} contentContainerStyle={{ paddingBottom: clearance }}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.secondary }]}>{t(`explore.mood.${context}`)}</Text>
      {message && <Text accessibilityLiveRegion="polite" style={[styles.message, { color: colors.subtext }]}>{message}</Text>}
      {online && feed.incomplete && !feed.pending && (
        <Touchable accessibilityRole="button" disabled={!retryReady} accessibilityState={{ disabled: !retryReady }}
          onPress={feed.retry} style={styles.retry}>
          <Text style={[typography.label, { color: retryReady ? colors.themeColor : colors.subtext }]}>
            {retryReady ? t('common.retry') : t('explore.mood.retryLater')}
          </Text>
        </Touchable>
      )}
      {!hasContent && pending && online && (
        <View accessibilityLabel={t('explore.mood.loading')} accessibilityRole="progressbar">
          {[0, 1, 2].map(key => <SkeletonListRow key={key} />)}
        </View>
      )}
      {online && feed.songs.map(song => {
        const external = song.provenance.origin === 'integration';
        const sources = feed.sourcesBySong.get(song.localId);
        const annotation = [
          sources?.has(CONTEXT_TAG_SOURCE) && t('explore.mood.tagSource'),
          sources?.has(CONTEXT_INDEX_SOURCE) && t('explore.mood.indexSource'),
          sources?.has(COLLABORATIVE_SOURCE) && t('explore.sections.collaborativeAttribution'),
          external && t(feed.canPrepare ? 'explore.mood.verifyAudio' : 'explore.mood.noBridge'),
        ].filter(Boolean).join(' · ');
        return (
          <MediaListRow key={song.localId} title={song.title} subtitle={[song.artist.name, song.album.title].filter(Boolean).join(' · ')}
            annotation={annotation} cover={song.cover} fallbackCover={song.album.cover} variant="compact" neutralCover
            onPress={!external || feed.canPrepare ? () => { void playRecording(song, 'discovery'); } : undefined}
            trailing={<IconActionButton size="compact" icon={<Ellipsis size={icons.row} color={colors.secondary} />}
              onPress={() => openSongOptions(song)} accessibilityLabel={t('a11y.rows.options', { title: song.title })} />}
          />
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: StyleSheet.absoluteFillObject,
  heading: { ...typography.sectionTitle, paddingHorizontal: spacing.page, paddingTop: spacing.md, paddingBottom: spacing.sm },
  message: { ...typography.rowSubtitle, paddingHorizontal: spacing.page, marginBottom: spacing.md },
  retry: { alignSelf: 'flex-start', marginHorizontal: spacing.page, justifyContent: 'center', minHeight: controlSize.minimumTarget },
});
