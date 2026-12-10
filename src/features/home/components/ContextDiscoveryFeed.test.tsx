import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import type { Song } from '@/domain/entities/Song';
import { integrationProvenance, serverProvenance } from '@/domain/identity/Provenance';
import ContextDiscoveryFeed from './ContextDiscoveryFeed';
import HomeMoodBar from './HomeMoodBar';

const mockPlay = jest.fn();
const mockFeed = jest.fn();
jest.mock('@react-navigation/native', () => ({ useScrollToTop: () => undefined }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/features/recommendations/useContextDiscovery', () => ({ useContextDiscovery: () => mockFeed() }));
jest.mock('@/features/playback/PlayingContext', () => ({ usePlayingActions: () => ({ playRecording: mockPlay }) }));
jest.mock('@/features/entity-actions/SongActionSheetContext', () => ({ useSongActionSheets: () => ({ openSongOptions: jest.fn() }) }));
jest.mock('@/features/theme/useTheme', () => ({ useTheme: () => ({ colors: {} }) }));
jest.mock('@/features/theme/useRadius', () => ({ useRadius: () => ({ pillFor: () => 12 }) }));
jest.mock('@/features/theme/useIconSize', () => ({ useIconSize: () => ({ row: 18 }) }));
jest.mock('@/features/theme/useScrollClearance', () => ({ useScrollClearance: () => 24 }));
// Only *Tutti* can be answered here, so the four intents render dimmed. They
// still have to move the selection: the feed they open states the reason, and
// an inert chip would leave the user guessing at it.
jest.mock('@/features/recommendations/useContextAvailability', () => ({
  useContextAvailability: () => ({ tags: false, index: false, permission: false, availableFor: (context: string) => context === 'all' }),
}));
jest.mock('@/components/IconActionButton', () => () => null);
jest.mock('@/components/SkeletonListRow', () => () => null);
jest.mock('@/providers/registry/contextDiscovery', () => ({
  CONTEXT_TAG_SOURCE: 'listenbrainz-tag-radio', CONTEXT_INDEX_SOURCE: 'musicbrainz',
}));
jest.mock('@/components/MediaListRow', () => {
  const { Pressable, Text } = require('react-native');
  return function MockRow({ title, annotation, onPress }: { title: string; annotation: string; onPress?: () => void }) {
    return <Pressable onPress={onPress}><Text>{title}</Text><Text>{annotation}</Text></Pressable>;
  };
});

it('lets the user select any of the four discovery intents without checking library tags', async () => {
  const onChange = jest.fn();
  const view = await render(<HomeMoodBar value="all" onChange={onChange} />);
  for (const context of ['energy', 'relax', 'focus', 'discovery']) {
    await fireEvent.press(view.getByText(`explore.mood.${context}`));
  }
  expect(onChange.mock.calls).toEqual([['energy'], ['relax'], ['focus'], ['discovery']]);
});

it('keeps metadata discoverable without a Bridge and calls the existing resolver when it is available', async () => {
  const local = { localId: 'local', title: 'Local copy', artist: { name: 'Artist' }, album: {},
    provenance: serverProvenance('server') } as Song;
  const outside = { ...local, localId: 'external' as Song['localId'], title: 'External recording',
    provenance: integrationProvenance('listenbrainz') };
  const base = { available: true, incomplete: true, pending: false, canPrepare: false, songs: [local, outside],
    sourcesBySong: new Map([[outside.localId, new Set(['listenbrainz-tag-radio'])]]) };
  mockFeed.mockReturnValue(base);
  const view = await render(<ContextDiscoveryFeed context="energy" online />);
  expect(view.getByText('explore.mood.partial')).toBeTruthy();
  expect(view.getByText(/explore.mood.noBridge/)).toBeTruthy();
  await fireEvent.press(view.getByText('External recording'));
  expect(mockPlay).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText('Local copy'));
  expect(mockPlay).toHaveBeenLastCalledWith(local, 'discovery');
  mockFeed.mockReturnValue({ ...base, canPrepare: true });
  await view.rerender(<ContextDiscoveryFeed context="energy" online />);
  expect(view.getByText(/explore.mood.verifyAudio/)).toBeTruthy();
  await fireEvent.press(view.getByText('External recording'));
  expect(mockPlay).toHaveBeenLastCalledWith(outside, 'discovery');
});
