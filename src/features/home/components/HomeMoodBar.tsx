import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import Touchable from '@/components/Touchable';
import { Text } from '@/components/Text';
import { controlSize, spacing, stateLayer, typography } from '@/constants/design';
import { useContextAvailability } from '@/features/recommendations/useContextAvailability';
import { useRadius } from '@/features/theme/useRadius';
import { useTheme } from '@/features/theme/useTheme';
import type { DiscoveryContext } from '@/providers/registry/contextDiscovery';

const contexts = ['all', 'energy', 'relax', 'focus', 'discovery'] as const;

/**
 * The row of intents above Home.
 *
 * Every chip stays pressable, including one the app can already tell will
 * answer with nothing. Making it inert is the thing that produced the 6
 * December complaint: an inert chip looks like every other chip, and the
 * reason — no tag or index source switched on, no ListenBrainz user to ask —
 * was only ever found by trying. So an intent that cannot be answered is
 * dimmed like a disabled control, says why to a screen reader, and is still
 * pressable because its feed explains it better than a dead button can.
 *
 * What is offered is `useContextAvailability`'s rule, the same one the feed
 * applies. What a source holds for an intent is not knowable from here and is
 * not pretended to be: an enabled source with nothing tagged is available and
 * answers empty.
 */
export default function HomeMoodBar({
  value, onChange,
}: { value: 'all' | DiscoveryContext; onChange: (mood: 'all' | DiscoveryContext) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const rad = useRadius();
  const { availableFor } = useContextAvailability();
  return (
    <ScrollView horizontal style={styles.bar} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {contexts.map(context => {
        const selected = value === context;
        const available = availableFor(context);
        return (
          <Touchable
            key={context}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityHint={available ? undefined : t('explore.mood.noSources')}
            onPress={() => onChange(context)}
            style={[styles.chip, { borderRadius: rad.pillFor(controlSize.minimumTarget),
              backgroundColor: selected ? colors.themeColor : colors.card, borderColor: colors.border,
              opacity: available || selected ? 1 : stateLayer.disabledOpacity }]}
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
