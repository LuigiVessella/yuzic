import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

import PickCard from './PickCard';
import { quickPickGrid } from '../homeGrid';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/features/theme/useTheme', () => ({ useTheme: () => ({ colors: { card: '#111', secondary: '#fff', subtext: '#aaa' } }) }));
jest.mock('@/features/theme/useIconSize', () => ({ useIconSize: () => ({ row: 20 }) }));
jest.mock('@/features/theme/useRadius', () => ({ useRadius: () => ({ card: 12, thumb: 8, pill: 999 }) }));
jest.mock('@/components/MediaImage', () => ({ MediaImage: () => null }));
jest.mock('@/components/Text', () => {
  const { Text } = require('react-native');
  return { Text };
});
jest.mock('@/components/Touchable', () => {
  const { View } = require('react-native');
  return function MockTouchable({ children, ...rest }: any) {
    return <View {...rest}>{children}</View>;
  };
});
jest.mock('@/components/IconActionButton', () => {
  const { View } = require('react-native');
  return function MockIconActionButton({ onPress, accessibilityLabel }: any) {
    return <View accessibilityLabel={accessibilityLabel} onPress={onPress} />;
  };
});

const cover = { kind: 'none' } as any;

it('plays on card press and opens options from the cover menu, with accessible labels', async () => {
  const onPress = jest.fn();
  const onOptions = jest.fn();
  const view = await render(
    <PickCard cover={cover} title="Song" subtitle="Artist" width={160} onPress={onPress} onOptions={onOptions} />,
  );
  fireEvent.press(view.getByLabelText('a11y.rows.titleAndSubtitle'));
  expect(onPress).toHaveBeenCalledTimes(1);
  fireEvent.press(view.getByLabelText('a11y.rows.options'));
  expect(onOptions).toHaveBeenCalledTimes(1);
});

it.each([[360, 160], [390, 175], [412, 186], [900, 340]])('fits two Quick Picks at %idp with sufficient space for labels', (width, tile) => {
  const grid = quickPickGrid(width);
  expect(grid.columns).toBe(2);
  expect(grid.tile).toBe(tile);
  // The label spans the card. It used to share its row with a 44pt menu column,
  // which left 60pt of a 160pt card for a title and credit to live in.
  expect(grid.tile - 16).toBeGreaterThanOrEqual(140);
  expect(grid.cover + 36).toBeLessThanOrEqual(grid.tile - 16);
});

it('gives scaled labels an entire Quick Picks row on a narrow phone', () => {
  expect(quickPickGrid(390, 1.5)).toMatchObject({ columns: 1, tile: 358 });
});
