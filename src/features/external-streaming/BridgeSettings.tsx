import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleAlert } from 'lucide-react-native';
import { notify } from '@/components/toast';
import StatusBanner from '@/components/StatusBanner';
import { useTheme } from '@/features/theme/useTheme';
import { useIconSize } from '@/features/theme/useIconSize';
import { log } from '@/features/diagnostics/log';
import SettingsScreen from '@/features/settings/components/SettingsScreen';
import SettingsAuthCard from '@/features/settings/components/SettingsAuthCard';
import SettingsCardHeader from '@/features/settings/components/SettingsCardHeader';
import SettingsDisconnectButton from '@/features/settings/components/SettingsDisconnectButton';
import { BridgeError, bridgeConnection, checkBridge } from '@/providers/integration/externalStreaming/client';
import { saveBridgeConnection, useBridgeConnection } from './useBridgeConnection';

export default function BridgeSettings() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const icons = useIconSize();
  const saved = useBridgeConnection();
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    setUrl(saved?.url ?? '');
    setToken(saved?.token ?? '');
  }, [saved]);

  const reportFailure = (reason: string) => {
    setFailure(reason);
    log.integration.warn('external bridge connection check failed', { reason });
  };
  const failureMessage = failure === 'INVALID_URL' ? t('externalStreaming.invalidUrl')
    : failure === 'INVALID_TOKEN' ? t('externalStreaming.invalidToken')
      : failure === 'UNAUTHORIZED' ? t('externalStreaming.tokenRejected')
        : failure === 'INVALID_RESPONSE' ? t('externalStreaming.unexpectedResponse')
          : failure === 'STORAGE' ? t('externalStreaming.saveFailed')
            : t('externalStreaming.connectionFailed');

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    let verified = false;
    try {
      const connection = bridgeConnection(url, token);
      await checkBridge(connection);
      verified = true;
      await saveBridgeConnection(connection);
      notify.success(t('settings.connections.status.connected'));
    } catch (error) {
      reportFailure(verified ? 'STORAGE' : error instanceof BridgeError ? error.code : 'NETWORK');
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await saveBridgeConnection(null);
    } catch {
      reportFailure('STORAGE');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsScreen title={t('externalStreaming.title')} keyboardShouldPersistTaps="handled">
      <SettingsCardHeader subtle title={t('externalStreaming.setup')} />
      <SettingsAuthCard
        fields={[
          { label: t('settings.downloaders.serverUrl'), value: url, onChangeText: value => { setUrl(value); setFailure(null); } },
          { label: t('externalStreaming.token'), value: token, onChangeText: value => { setToken(value); setFailure(null); }, secureTextEntry: true },
        ]}
        isAuthenticated={!failure && !!saved && url === saved.url && token === saved.token}
        isLoading={busy}
        connectivityLabel={t('externalStreaming.verifyAndSave')}
        onConnectivityPress={() => { void save(); }}
      />
      {failure && <StatusBanner icon={<CircleAlert size={icons.badge} color={colors.destructive} />} text={failureMessage} />}
      {saved && <SettingsDisconnectButton label={t('settings.downloaders.disconnect')} onPress={() => { void disconnect(); }} />}
    </SettingsScreen>
  );
}
