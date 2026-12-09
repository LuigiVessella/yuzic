import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

import Settings from './';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '0.0.0' } } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('react-redux', () => ({ useSelector: () => ({ type: 'navidrome', username: 'tester', serverUrl: 'https://example.test' }) }));
jest.mock('@/features/theme/useTheme', () => ({ useTheme: () => ({ colors: { background: '#000', muted: '#222', secondary: '#fff', subtext: '#aaa' } }) }));
jest.mock('@/features/theme/useRadius', () => ({ useRadius: () => ({ pill: 999 }) }));
jest.mock('@/features/theme/useScrollClearance', () => ({ useScrollClearance: () => 24 }));
jest.mock('../components/Header', () => () => null);
jest.mock('../components/SettingsCard', () => {
  const SettingsCard = ({ children }: any) => <>{children}</>;
  return SettingsCard;
});
jest.mock('../components/SettingsDivider', () => () => null);
jest.mock('../components/SettingsRow', () => {
  const { Text } = require('react-native');
  const SettingsRow = ({ label }: any) => <Text>{label}</Text>;
  return SettingsRow;
});
jest.mock('@/components/Touchable', () => {
  return require('react-native').Pressable;
});
jest.mock('@/components/UserAvatar', () => () => null);

describe('Settings home', () => {
  it('groups the root into presentation levels without dropping any control', async () => {
    const view = await render(<Settings />);

    // The four conceptual levels are presentation only; the rows, routes and
    // summaries they hold are the pre-existing ones.
    expect(view.getByText('settings.sections.normal')).toBeTruthy();
    expect(view.getByText('settings.sections.accountsAndSources')).toBeTruthy();
    expect(view.getByText('settings.sections.privacyPermissions')).toBeTruthy();
    expect(view.getByText('settings.sections.developerDiagnostics')).toBeTruthy();
    expect(view.getByText('settings.sections.about')).toBeTruthy();

    for (const key of [
      'settings.rows.library',
      'settings.rows.player',
      'settings.rows.appearance',
      'settings.metadata.title',
      'settings.home.title',
      'settings.pages.title',
      'settings.search.title',
      'settings.listening.title',
      'settings.scrobbling.title',
      'settings.sections.connections',
      'settings.diagnostics.title',
      'settings.rows.privacyPolicy',
      'settings.rows.termsOfUse',
      'settings.rows.changelog',
      'settings.rows.github',
    ]) {
      expect(view.getByText(key)).toBeTruthy();
    }
    expect(view.queryByText('settings.rows.server')).toBeNull();
    await fireEvent.press(view.getByHintText('settings.rows.server'));
    expect(mockPush).toHaveBeenCalledWith('/settings/serverView');
  });

  /**
   * Downloads is a way of browsing what you have, so it belongs on the
   * Library tab with the others. Settings had a second entry to the same
   * screen, under Connections — it configured nothing, and a settings screen
   * that is really a link is a second place to look for one thing.
   */
  it('does not offer a way into the Downloads screen, which lives in the library', async () => {
    const view = await render(<Settings />);

    expect(view.queryByText('downloads.title')).toBeNull();
  });

  /**
   * The screen says which version you are running; About is where it can also
   * say what that version brought, beside the policy links that already open
   * on the web. The site itself is not a row: the changelog, the source and
   * the policies are all on it, so it was a link to the front door of a house
   * whose every room was already listed.
   */
  it('offers the release notes next to the version, and no site row', async () => {
    const view = await render(<Settings />);

    expect(view.getByText('settings.rows.changelog')).toBeTruthy();
    expect(view.queryByText('settings.rows.website')).toBeNull();
  });

  it('organises outside sources by purpose, with no page per company and no separate Lyrics page', async () => {
    const view = await render(<Settings />);

    expect(view.queryByText('settings.sources.title')).toBeNull();
    expect(view.queryByText('settings.lyrics.title')).toBeNull();
  });
});
