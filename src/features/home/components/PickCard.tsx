import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ellipsis } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/Text';
import { MediaImage } from '@/components/MediaImage';
import Touchable from '@/components/Touchable';
import IconActionButton from '@/components/IconActionButton';
import { useTheme } from '@/features/theme/useTheme';
import { useIconSize } from '@/features/theme/useIconSize';
import { useRadius } from '@/features/theme/useRadius';
import { controlSize, spacing, typography } from '@/constants/design';
import type { CoverSource } from '@/domain/entities/Cover';

type Props = {
  cover: CoverSource;
  fallbackCover?: CoverSource;
  title: string;
  subtitle: string;
  /** Width provided by the shared Home grid. */
  width: number;
  artworkSize?: number;
  onPress: () => void;
  onOptions: () => void;
};

export default function PickCard({ cover, fallbackCover, title, subtitle, width, artworkSize = controlSize.compactMediaRowArt, onPress, onOptions }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const icons = useIconSize();
  const rad = useRadius();

  return (
    <View style={[styles.card, { width, backgroundColor: colors.card, borderRadius: rad.card, borderColor: colors.border }]}>
      <Touchable
        accessibilityRole="button"
        accessibilityLabel={t('a11y.rows.titleAndSubtitle', { title, subtitle })}
        onPress={onPress}
        style={styles.body}
      >
        <MediaImage cover={cover} fallbackCover={fallbackCover} size="thumb" neutralFallback
          style={{ borderRadius: rad.thumb, width: artworkSize, height: artworkSize }} />
        <View style={styles.copy}>
          <Text numberOfLines={2} style={[styles.title, { color: colors.secondary }]}>{title}</Text>
          <Text numberOfLines={1} style={[styles.subtitle, { color: colors.subtext }]}>{subtitle}</Text>
        </View>
      </Touchable>
      {/* Held in a column of its own beside the label, the menu cost 44pt of a
          160pt card and Home's titles and credits truncated on a 360pt phone.
          Beside the artwork there was always room for it, so it overlaps
          nothing and the label gets the width back. */}
      <View style={styles.options}>
        <IconActionButton
          icon={<Ellipsis size={icons.row} color={colors.secondary} />}
          onPress={onOptions}
          accessibilityLabel={t('a11y.rows.options', { title })}
          size="compact"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.sm, borderWidth: StyleSheet.hairlineWidth },
  body: { gap: spacing.xs, minWidth: 0 },
  copy: { gap: spacing.xxs, minWidth: 0 },
  title: { ...typography.compactRowTitle, fontWeight: '600' },
  subtitle: { ...typography.caption },
  options: { position: 'absolute', top: spacing.xxs, right: spacing.xxs },
});
