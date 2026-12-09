import { useState, type PropsWithChildren } from 'react';
import { View, StyleSheet } from 'react-native';
import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { Text } from '@/components/Text';
import Touchable from '@/components/Touchable';
import { controlSize, spacing, typography } from '@/constants/design';
import { useTheme } from '@/features/theme/useTheme';
import { useIconSize } from '@/features/theme/useIconSize';
import SettingsCard from './SettingsCard';

export default function SettingsDisclosure({ label, children }: PropsWithChildren<{ label: string }>) {
  const [expanded, setExpanded] = useState(false);
  const { colors } = useTheme();
  const icons = useIconSize();
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <>
      <SettingsCard>
        <Touchable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}>
          <View style={styles.row}>
            <Text style={[typography.rowTitle, styles.label, { color: colors.secondary }]}>{label}</Text>
            <Chevron size={icons.row} color={colors.subtext} />
          </View>
        </Touchable>
      </SettingsCard>
      {expanded && children}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: spacing.sm, minHeight: controlSize.minimumTarget, paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
  },
  label: { flexShrink: 1 },
});
