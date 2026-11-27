import React from 'react';

import SettingsCard from './SettingsCard';
import SettingsDivider from './SettingsDivider';
import SettingsInputField from './SettingsInputField';
import SettingsInfoRow from './SettingsInfoRow';
import ConnectivityIndicator from './ConnectivityIndicator';
import Touchable from '@/components/Touchable';
import { controlSize, spacing } from '@/constants/design';

type AuthField = {
  label: string;
  value: string | undefined;
  onChangeText: (v: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
};

type Props = {
  fields: AuthField[];
  isAuthenticated: boolean;
  isLoading: boolean;
  connectivityLabel: string;
  onConnectivityPress?: () => void;
};

const SettingsAuthCard: React.FC<Props> = ({
  fields,
  isAuthenticated,
  isLoading,
  connectivityLabel,
  onConnectivityPress,
}) => {
  const connectivity = (
    <SettingsInfoRow
      label={connectivityLabel}
      right={<ConnectivityIndicator isLoading={isLoading} isConnected={isAuthenticated} />}
    />
  );

  return (
    <SettingsCard>
      {fields.map((field, index) => (
        <SettingsInputField key={index} {...field} />
      ))}
      <SettingsDivider style={{ marginTop: spacing.sm }} />
      {onConnectivityPress ? (
        <Touchable
          accessibilityRole="button"
          accessibilityLabel={connectivityLabel}
          accessibilityState={{ busy: isLoading, disabled: isLoading, selected: isAuthenticated }}
          disabled={isLoading}
          onPress={onConnectivityPress}
          style={{ minHeight: controlSize.minimumTarget, justifyContent: 'center' }}
        >
          {connectivity}
        </Touchable>
      ) : connectivity}
    </SettingsCard>
  );
};

export default SettingsAuthCard;
