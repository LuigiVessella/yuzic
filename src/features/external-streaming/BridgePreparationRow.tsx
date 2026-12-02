import { X } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import IconActionButton from '@/components/IconActionButton';
import SpinningLoaderCircle from '@/components/SpinningLoaderCircle';
import { Text } from '@/components/Text';
import { spacing, typography } from '@/constants/design';
import { useBridgePlaybackControls } from '@/features/playback/PlayingContext';
import { useIconSize } from '@/features/theme/useIconSize';
import { useTheme } from '@/features/theme/useTheme';

export default function BridgePreparationRow() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const icons = useIconSize();
  const bridge = useBridgePlaybackControls();
  if (!bridge?.pending) return null;
  const { title, progress } = bridge.pending;
  return (
    <View style={styles.row}>
      <SpinningLoaderCircle size={icons.row} color={colors.secondary} />
      <Text numberOfLines={1} style={[styles.title, { color: colors.secondary }]}>
        {title ? t('externalStreaming.preparing', { title }) : t('externalStreaming.title')}
      </Text>
      {progress !== null && <Text style={[typography.caption, { color: colors.secondary }]}>{Math.round(progress)}%</Text>}
      <IconActionButton
        icon={<X size={icons.row} color={colors.secondary} />}
        onPress={bridge.cancel}
        accessibilityLabel={t('common.cancel')}
        size="compact"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.page, gap: spacing.sm },
  title: { ...typography.caption, flex: 1 },
});
