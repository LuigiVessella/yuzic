import React from 'react';
import { render } from '@testing-library/react-native';

import Search from './SearchScreen';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@react-navigation/native', () => ({ useScrollToTop: () => undefined }));
jest.mock('@/features/theme/useTheme', () => ({ useTheme: () => ({ colors: { background: '#000', muted: '#222', secondary: '#fff', subtext: '#aaa', placeholder: '#888', themeColor: '#f00', border: '#333' } }) }));
jest.mock('@/features/theme/useIconSize', () => ({ useIconSize: () => ({ row: 20, badge: 16 }) }));
jest.mock('@/features/theme/useRadius', () => ({ useRadius: () => ({ md: 8, pillFor: () => 999 }) }));
jest.mock('@/features/theme/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('@/features/theme/useScrollClearance', () => ({ useScrollClearance: () => 24 }));
jest.mock('@/components/TabHeader', () => () => null);
jest.mock('@/components/StatusBanner', () => () => null);
jest.mock('./components/SearchFiltersSheet', () => () => null);
jest.mock('./components/SearchResultsBody', () => () => null);
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (v: number) => ({ value: v }),
    useAnimatedStyle: (fn: () => unknown) => fn(),
    withTiming: (v: number) => v,
  };
});

const mockModel = {
  isSearching: false,
  username: 'tester',
  openAccountSheet: jest.fn(),
  query: '',
  onSearchChange: jest.fn(),
  enterSearch: jest.fn(),
  exitSearch: jest.fn(),
  onSearchSubmit: jest.fn(),
  clearQuery: jest.fn(),
  searchInputRef: { current: null },
  resultScope: 'all',
  resultType: 'all',
  setResultType: jest.fn(),
  hasSearched: false,
  isLoading: false,
  hasError: false,
  degraded: false,
  enabledSearchSourceIds: [],
  selectedSourceIds: null,
  toggleFilterSource: jest.fn(),
  selectedEntityTypes: ['song', 'album', 'artist'],
  toggleFilterEntityType: jest.fn(),
};
jest.mock('@/features/search/useSearchScreenModel', () => ({
  useSearchScreenModel: () => mockModel,
}));

describe('Search field and browse/results framing', () => {
  it('keeps the placeholder on one line so a long localized hint is never clipped', async () => {
    const view = await render(<Search />);
    const input = view.getByTestId('search-input');
    expect(input.props.numberOfLines).toBe(1);
  });

  it('shows the type strip only once there is a query, keeping browse and results distinct', async () => {
    const view = await render(<Search />);
    expect(view.queryByText('search.resultTypes.song')).toBeNull();
    expect(view.getByTestId('search-filters-button')).toBeTruthy();

    mockModel.query = 'rkomi';
    mockModel.isSearching = true;
    const results = await render(<Search />);
    expect(results.getByText('search.resultTypes.song')).toBeTruthy();
    mockModel.query = '';
    mockModel.isSearching = false;
  });
});
