import React from 'react';
import { render } from '@testing-library/react-native';

import LibraryEntryRows from './LibraryEntryRows';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ push: jest.fn() }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/features/theme/useTheme', () => ({ useTheme: () => ({ colors: { secondary: '#fff', subtext: '#aaa', themeColor: '#f00', border: '#333', card: '#111', muted: '#222' } }) }));
jest.mock('@/features/theme/useIconSize', () => ({ useIconSize: () => ({ row: 20 }) }));
jest.mock('@/features/theme/useListDensity', () => ({ useListDensity: () => ({ libraryRowPadding: 12 }) }));
jest.mock('@/features/theme/useRadius', () => ({ useRadius: () => ({ card: 12, md: 8 }) }));
jest.mock('@/features/layout/useWindowLayout', () => ({ useWindowLayout: () => ({ width: 390 }) }));
jest.mock('@/providers/registry/useApi', () => ({ useApi: () => ({ radio: false }) }));
jest.mock('./useServerSurface', () => ({ useServerSurface: () => false }));
jest.mock('./CoverMosaic', () => () => null);
jest.mock('@/components/Touchable', () => {
  const { View } = require('react-native');
  return function MockTouchable({ children, testID }: any) {
    return <View testID={testID}>{children}</View>;
  };
});
jest.mock('./useLibrarySummary', () => ({
  useLibrarySummary: () => ({
    playlists: { count: 1, covers: [] },
    albums: { count: 29, covers: [] },
    artists: { count: 57, covers: [] },
    tracks: { count: 251, covers: [] },
    genres: { count: 0, covers: [] },
    downloaded: { count: 0, covers: [] },
    downloads: { count: undefined, covers: [] },
    wants: { count: undefined, covers: [] },
  }),
}));

describe('Library entry rows', () => {
  it('keeps Collection and Browse as two distinct groups with their dedicated entries', async () => {
    const view = await render(<LibraryEntryRows />);
    expect(view.getByText('library.sections.collection')).toBeTruthy();
    expect(view.getByText('library.sections.browse')).toBeTruthy();
    for (const key of ['playlists', 'albums', 'artists', 'tracks', 'genres', 'downloaded', 'downloads', 'wants']) {
      expect(view.getByTestId(`library-entry-${key}`)).toBeTruthy();
    }
  });

  it('omits provider-only surfaces the server cannot back', async () => {
    const view = await render(<LibraryEntryRows />);
    expect(view.queryByTestId('library-entry-radio')).toBeNull();
    expect(view.queryByTestId('library-entry-podcasts')).toBeNull();
    expect(view.queryByTestId('library-entry-shares')).toBeNull();
  });
});
