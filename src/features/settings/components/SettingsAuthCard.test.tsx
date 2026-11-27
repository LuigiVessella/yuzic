import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import SettingsAuthCard from './SettingsAuthCard';

jest.mock('@/components/Touchable', () => require('react-native').Pressable);
jest.mock('./SettingsCard', () => ({ __esModule: true, default: require('react-native').View }));
jest.mock('./SettingsDivider', () => ({ __esModule: true, default: require('react-native').View }));
jest.mock('./ConnectivityIndicator', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/Text', () => ({ Text: require('react-native').Text }));
jest.mock('@/features/theme/useTheme', () => ({ useTheme: () => ({ colors: {} }) }));

it('makes the connection label tappable and marks a verified connection selected', async () => {
  const onConnectivityPress = jest.fn();
  const card = (connected: boolean) => (
    <SettingsAuthCard fields={[]} isAuthenticated={connected} isLoading={false}
      connectivityLabel="Check and save connection" onConnectivityPress={onConnectivityPress} />
  );
  const view = await render(card(false));
  await fireEvent.press(view.getByText('Check and save connection'));
  expect(onConnectivityPress).toHaveBeenCalledTimes(1);
  await view.rerender(card(true));
  expect(view.getByRole('button', { name: 'Check and save connection', selected: true })).toBeTruthy();
});
