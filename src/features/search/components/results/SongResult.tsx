import React from 'react';
import { Ellipsis, Play, X } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { SearchResult } from '@/features/search/SearchContext';
import MediaListRow from '@/components/MediaListRow';
import IconActionButton from '@/components/IconActionButton';
import { useTheme } from '@/features/theme/useTheme';
import { useIconSize } from '@/features/theme/useIconSize';
import { iconSize, onDark, spacing, typography } from '@/constants/design';
import { Text } from '@/components/Text';

export type BridgePlay = {
  pending: { progress: number | null } | null;
  play: () => void;
  cancel: () => void;
};

type Props = {
  result: SearchResult;
  onPress: (result: SearchResult) => void;
  onOptions: (result: SearchResult) => void;
  bridgePlay?: BridgePlay;
};

/** Local songs play; external songs open their acquisition actions. */
export default function SongResult({ result, onPress, onOptions, bridgePlay }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const icons = useIconSize();
  return (
    <MediaListRow
      title={result.title}
      testID="search-result-song"
      subtitle={result.subtext}
      cover={result.cover}
      onPress={() => onPress(result)}
      trailing={
        <View style={styles.actions}>
          {bridgePlay && (
            <>
              {bridgePlay.pending?.progress != null && (
                <Text style={[typography.caption, { color: colors.subtext }]}>{Math.round(bridgePlay.pending.progress)}%</Text>
              )}
              <IconActionButton
                icon={<Play size={icons.badge} color={onDark.text} fill={onDark.text} />}
                onPress={bridgePlay.play}
                accessibilityLabel={t(bridgePlay.pending ? 'externalStreaming.preparing' : 'externalStreaming.play', { title: result.title })}
                size="compact"
                style={styles.play}
                loading={!!bridgePlay.pending}
              />
              {bridgePlay.pending && (
                <IconActionButton
                  icon={<X size={icons.badge} color={colors.secondary} />}
                  onPress={bridgePlay.cancel}
                  accessibilityLabel={t('common.cancel')}
                  size="compact"
                />
              )}
            </>
          )}
          <IconActionButton
            icon={<Ellipsis size={iconSize.header} color={colors.secondary} />}
            onPress={() => onOptions(result)}
            accessibilityLabel={t('a11y.rows.options', { title: result.title })}
            size="compact"
          />
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  play: { backgroundColor: onDark.surface },
});
