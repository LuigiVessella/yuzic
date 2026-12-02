import React from 'react';
import { fireEvent, render, within } from '@testing-library/react-native';
import type { RecordingReference } from '@/features/playback/recordingReference';

const mockSkip = jest.fn();
const mockPlayPending = jest.fn();
const mockSong = { localId: 'same-song', title: 'Repeated song', artist: { name: 'Artist' }, album: {}, cover: { kind: 'none' } };
const mockQueue = [mockSong, mockSong];
let mockDiscoveryStatus: 'no-candidates' | undefined;
const mockPending: { song: typeof mockSong; reference: { occurrenceId: string; state?: RecordingReference['state'] } }[] = [];
const mockDispatch = jest.fn();
const mockActions = { getQueue: () => mockQueue, getPendingQueue: () => mockPending, removePending: jest.fn(),
  getQueueReferences: () => [undefined, { occurrenceId: 'auto-2', context: 'autoplay' }], skipTo: mockSkip, moveTrack: jest.fn(),
  playPending: mockPlayPending };
const mockKeys: string[] = [];

jest.mock('@/features/playback/PlayingContext', () => ({
  usePlayingState: () => ({ currentSong: mockSong, currentIndex: 1, isPlaying: false, discoveryStatus: mockDiscoveryStatus }),
  usePlayingActions: () => mockActions,
  usePlayingQueueVersion: () => 0,
}));
jest.mock('react-native-reorderable-list', () => ({
  __esModule: true,
  default: ({ data, renderItem, keyExtractor }: {
    data: unknown[]; renderItem: (entry: { item: unknown; index: number }) => React.ReactNode;
    keyExtractor: (item: unknown, index: number) => string;
  }) => {
    const { View } = require('react-native');
    return data.map((item, index) => {
      const key = keyExtractor(item, index);
      mockKeys.push(key);
      return <View key={key}>{renderItem({ item, index })}</View>;
    });
  },
  useReorderableDrag: () => jest.fn(),
}));
jest.mock('react-redux', () => ({ useSelector: () => true, useDispatch: () => mockDispatch }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/features/album/useAlbumsById', () => ({ useAlbumsById: () => new Map() }));
jest.mock('@/features/theme/useRadius', () => ({ useRadius: () => ({ md: 8 }) }));
jest.mock('@/features/theme/useListDensity', () => ({ useListDensity: () => ({ trackRowPadding: 4 }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('@/components/Touchable', () => require('react-native').Pressable);
jest.mock('@/components/Text', () => ({ Text: require('react-native').Text }));
jest.mock('@/components/MediaImage', () => ({ MediaImage: require('react-native').View }));

import Queue from './Queue';

it('highlights only the playing occurrence and selects duplicate songs by queue position', async () => {
  const screen = await render(<Queue onBack={jest.fn()} width={390} />);
  expect(screen.getAllByRole('button', { selected: true })).toHaveLength(1);
  const occurrences = screen.getAllByText('Repeated song');
  // Header first, followed by both independent queue entries.
  await fireEvent.press(occurrences[1]);
  expect(mockSkip).toHaveBeenLastCalledWith(0);
  await fireEvent.press(occurrences[2]);
  expect(mockSkip).toHaveBeenLastCalledWith(1);
  expect(new Set(mockKeys).size).toBe(2);
  expect(screen.getByText('playing.queue.recommendedByAutoplay')).toBeTruthy();
  await fireEvent(screen.getByRole('switch'), 'valueChange', false);
  expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({ payload: false }));
});

it('shows an explanation when discovery finishes with no candidates', async () => {
  mockDiscoveryStatus = 'no-candidates';
  try {
    const screen = await render(<Queue onBack={jest.fn()} width={390} />);
    expect(screen.getByText('playing.queue.noSimilar')).toBeTruthy();
  } finally { mockDiscoveryStatus = undefined; }
});

it('shows unresolved recommendations ahead with their heading', async () => {
  mockPending.push({ song: { ...mockSong, title: 'Pending recommendation' }, reference: { occurrenceId: 'pending-1' } });
  try {
    const screen = await render(<Queue onBack={jest.fn()} width={390} />);
    expect(screen.getByText('playing.queue.recommendedNext')).toBeTruthy();
    expect(screen.getByText('Pending recommendation')).toBeTruthy();
    await fireEvent.press(screen.getByText('Pending recommendation'));
    expect(mockPlayPending).toHaveBeenCalledWith('pending-1');
  } finally { mockPending.length = 0; }
});

it('labels only the failed occurrence of a song that also appears in the native queue', async () => {
  mockPending.push({ song: mockSong, reference: { occurrenceId: 'rejected', state: 'unavailable' } });
  try {
    const screen = await render(<Queue onBack={jest.fn()} width={390} />);
    const failed = screen.getByRole('button', { name: /playing\.queue\.trackUnavailable/ });
    expect(within(failed).getByText('Repeated song')).toBeTruthy();
    expect(within(screen.getByRole('button', { selected: true })).queryByText('playing.queue.trackUnavailable')).toBeNull();
    expect(screen.getAllByText('playing.queue.trackUnavailable')).toHaveLength(1);
    await fireEvent.press(failed);
    expect(mockPlayPending).toHaveBeenLastCalledWith('rejected');
  } finally { mockPending.length = 0; }
});
