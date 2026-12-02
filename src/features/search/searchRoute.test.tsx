import { act, render } from '@testing-library/react-native';
import { Linking } from 'react-native';
import type { PropsWithChildren } from 'react';
import SearchRoute from '@/app/(home)/(tabs)/(search)/search';

let mockServer: { isAuthenticated?: boolean; serverUrl?: string } | null;
const mockCollapse = jest.fn();
const mockRedirect = jest.fn();

jest.mock('react-redux', () => ({ useSelector: () => mockServer }));
jest.mock('expo-router', () => ({
  Redirect: (props: { href: string }) => { mockRedirect(props.href); return null; },
  useFocusEffect: jest.fn(),
}));
jest.mock('@/features/player/PlayerExpansion', () => ({ usePlayerExpansion: () => ({ collapse: mockCollapse }) }));
jest.mock('@/features/search/SearchContext', () => ({ SearchProvider: ({ children }: PropsWithChildren) => children }));
jest.mock('@/features/search/SearchScreen', () => {
  const { Text } = require('react-native');
  return function MockSearchScreen() { return <Text>Search tab</Text>; };
});

afterEach(() => {
  jest.restoreAllMocks();
  mockCollapse.mockClear();
  mockRedirect.mockClear();
});

it.each([null, { isAuthenticated: false }, { isAuthenticated: true }])('uses the entry guard without a valid server (%j)', async server => {
  mockServer = server;
  const screen = await render(<SearchRoute />);
  expect(mockRedirect).toHaveBeenCalledWith('/');
  expect(screen.queryByText('Search tab')).toBeNull();
});

it('keeps the existing Search leaf and collapses the overlay on a repeated Search link', async () => {
  mockServer = { isAuthenticated: true, serverUrl: 'https://example.test' };
  const subscribe = jest.spyOn(Linking, 'addEventListener');
  const screen = await render(<SearchRoute />);
  const [, handler] = subscribe.mock.calls[0];
  const remove = jest.spyOn(subscribe.mock.results[0].value, 'remove');
  expect(screen.getAllByText('Search tab')).toHaveLength(1);
  await act(() => handler({ url: 'yuzic-test:///unknown' }));
  expect(mockCollapse).not.toHaveBeenCalled();
  await act(() => handler({ url: 'yuzic-test:///search' }));
  await act(() => handler({ url: 'yuzic-test:///search' }));
  expect(mockCollapse).toHaveBeenCalledTimes(2);
  expect(screen.getAllByText('Search tab')).toHaveLength(1);
  await screen.unmount();
  expect(remove).toHaveBeenCalledTimes(1);
});
