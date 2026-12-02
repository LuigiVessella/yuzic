import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/Text';
import Touchable from '@/components/Touchable';
import SpinningLoaderCircle from '@/components/SpinningLoaderCircle';
import { controlSize, iconSize, onDark, spacing, typography } from '@/constants/design';
import type { PlayingStateType } from '@/features/playback/playingTypes';

export default function QueueStatus({ discovery, continuation, onCancel }: {
  discovery?: PlayingStateType['discoveryStatus'] | 'autoplay-disabled';
  continuation?: PlayingStateType['continuationStatus'];
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  if (!discovery && !continuation) return null;
  const status = continuation?.state;
  const waiting = status === 'preparing' || status === 'waiting';
  const message = status === 'preparing' ? t('playing.queue.preparingNext')
    : status === 'waiting' ? t('playing.queue.waitingNext')
    : status === 'unavailable' ? t('playing.queue.nextUnavailable')
    : status === 'retryable' ? t('playing.queue.preparationRetryable')
    : status === 'intervention-required' ? t('playing.queue.preparationIntervention')
    : discovery === 'loading' ? t('playing.queue.findingSimilar')
      : discovery === 'temporarily-unavailable' ? t('playing.queue.discoveryTemporarilyUnavailable')
        : discovery === 'identity-unresolved' ? t('playing.queue.identityUnresolved')
          : discovery === 'autoplay-disabled' ? t('playing.queue.autoplayDisabled')
          : discovery === 'external-disabled' ? t('playing.queue.externalAutoplayDisabled')
          : discovery === 'source-disabled' ? t('playing.queue.discoverySourceDisabled')
          : discovery === 'audio-unavailable' ? t('playing.queue.discoveryAudioUnavailable')
          : discovery === 'exhausted' ? t('playing.queue.discoveryExhausted')
          : t('playing.queue.noSimilar');
  return (
    <View style={styles.row} accessibilityLiveRegion="polite">
      {(waiting || !status && discovery === 'loading') && <SpinningLoaderCircle size={iconSize.control} color={onDark.subtext} />}
      <Text style={styles.text}>{message}</Text>
      {waiting && <Touchable onPress={onCancel} accessibilityRole="button" style={styles.cancel}>
        <Text style={styles.text}>{t('common.cancel')}</Text>
      </Touchable>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  text: { ...typography.rowSubtitle, color: onDark.subtext },
  cancel: { paddingHorizontal: spacing.sm, minHeight: controlSize.minimumTarget, justifyContent: 'center' },
});
