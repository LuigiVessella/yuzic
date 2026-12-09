import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { setCollaborativeEnabled, setMetadataLookupEnabled } from '@/state/redux/slices/listenbrainzSlice';

import ListenBrainzView from './';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/toast', () => ({ notify: { error: jest.fn(), success: jest.fn(), info: jest.fn(), loading: jest.fn(), dismiss: jest.fn() } }));
jest.mock('@/features/theme/useTheme', () => ({ useTheme: () => ({ colors: { secondary: '#fff', subtext: '#aaa', themeColor: '#f00' } }) }));
let mockUsername = '';
let mockMetadataLookup = false;
jest.mock('react-redux', () => ({ useSelector: (selector: string) => ({
  username: selector === 'username' ? mockUsername : undefined,
  authenticated: selector === 'authenticated' ? false : undefined,
  metadataLookup: mockMetadataLookup,
  activeServer: selector === 'activeServer' ? { id: 'server-1' } : undefined,
}[selector]), useDispatch: () => jest.fn() }));
jest.mock('@/state/redux/selectors/listenbrainzSelectors', () => ({
  selectListenBrainzUsername: 'username',
  selectListenBrainzAuthenticated: 'authenticated',
  selectListenBrainzMetadataLookupEnabled: 'metadataLookup',
  // A real hook (not a plain selector string like the others above) since the
  // token now comes from credentialCache, not a `RootState` selector.
  useListenBrainzToken: () => '',
  listenBrainzCredentialScope: (serverId: string) => ({ kind: 'integration', providerId: `listenbrainz:${serverId}` }),
}));
jest.mock('@/state/redux/selectors/serversSelectors', () => ({ selectActiveServer: 'activeServer' }));
jest.mock('@/state/redux/slices/listenbrainzSlice', () => ({
  setUsername: jest.fn(), setAuthenticated: jest.fn(), disconnect: jest.fn(),
  setCollaborativeEnabled: jest.fn(), setMetadataLookupEnabled: jest.fn(),
}));
jest.mock('@/providers/integration/listenbrainz', () => ({ testConnection: jest.fn() }));
jest.mock('@/state/credentialCache', () => ({ setCredential: jest.fn(), forgetCredentials: jest.fn() }));
jest.mock('../../components/SettingsScreen', () => {
  const SettingsScreen = ({ children }: any) => <>{children}</>;
  return SettingsScreen;
});
jest.mock('../../components/SettingsAuthCard', () => {
  const { TextInput } = require('react-native');
  return function MockSettingsAuthCard({ fields }: { fields: { onChangeText: (value: string) => void }[] }) {
    return <TextInput testID="test-token-input" onChangeText={fields[1].onChangeText} />;
  };
});
jest.mock('../../components/SettingsDisconnectButton', () => () => null);

describe('ListenBrainzView', () => {
  it('keeps account setup free of the Home discovery toggle', async () => {
    const view = await render(<ListenBrainzView />);

    expect(view.queryByText('settings.listenBrainz.discovery')).toBeNull();
    expect(view.queryByText('settings.listenBrainz.discoveryDescription')).toBeNull();
  });

  it('lets the configured account opt in without requesting a token', async () => {
    mockUsername = 'listener';
    try {
      const view = await render(<ListenBrainzView />);
      const toggle = view.getByLabelText('settings.listenBrainz.collaborative');
      expect(toggle.props.value).toBe(false);
      await fireEvent(toggle, 'valueChange', true);
      expect(setCollaborativeEnabled).toHaveBeenCalledWith({ serverId: 'server-1', value: true });
    } finally { mockUsername = ''; }
  });

  it('lets an account with an expired connection revoke metadata sharing independently', async () => {
    mockUsername = 'listener';
    mockMetadataLookup = true;
    try {
      const view = await render(<ListenBrainzView />);
      const toggle = view.getByRole('switch', { name: 'settings.listenBrainz.metadataLookup', checked: true });
      expect(toggle.props.accessibilityHint).toBe('settings.listenBrainz.metadataLookupDescription');
      await fireEvent(toggle, 'valueChange', false);
      expect(setMetadataLookupEnabled).toHaveBeenCalledWith({ serverId: 'server-1', value: false });
    } finally { mockUsername = ''; mockMetadataLookup = false; }
  });

  it('requires a new metadata opt-in when the account token is replaced', async () => {
    mockUsername = 'listener';
    mockMetadataLookup = true;
    try {
      const view = await render(<ListenBrainzView />);
      await fireEvent.changeText(view.getByTestId('test-token-input'), 'replacement-token');
      expect(setMetadataLookupEnabled).toHaveBeenCalledWith({ serverId: 'server-1', value: false });
    } finally { mockUsername = ''; mockMetadataLookup = false; }
  });
});
