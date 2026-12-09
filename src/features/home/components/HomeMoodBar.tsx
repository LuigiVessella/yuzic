import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import Touchable from '@/components/Touchable';
import { Text } from '@/components/Text';
import { controlSize, spacing, typography } from '@/constants/design';
import { useRadius } from '@/features/theme/useRadius';
import { useTheme } from '@/features/theme/useTheme';
import type { DiscoveryContext } from '@/providers/registry/contextDiscovery';

const contexts = ['all', 'energy', 'relax', 'focus', 'discovery'] as const;

export default function HomeMoodBar({
  value, onChange,
}: { value: 'all' | DiscoveryContext; onChange: (mood: 'all' | DiscoveryContext) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const rad = useRadius();
  return (
    <ScrollView horizontal style={styles.bar} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {contexts.map(context => {
        const selected = value === context;
        return (
          <Touchable
            key={context}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(context)}
            style={[styles.chip, { borderRadius: rad.pillFor(controlSize.minimumTarget),
              backgroundColor: selected ? colors.themeColor : colors.card, borderColor: colors.border }]}
          >
            <Text style={[typography.label, { color: selected ? colors.onThemeColor : colors.secondary }]}>
              {t(`explore.mood.${context}`)}
            </Text>
          </Touchable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: { flexGrow: 0 },
  chips: { paddingHorizontal: spacing.page, gap: spacing.sm, alignItems: 'center', paddingBottom: spacing.sm },
  chip: { minHeight: controlSize.minimumTarget, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
});
