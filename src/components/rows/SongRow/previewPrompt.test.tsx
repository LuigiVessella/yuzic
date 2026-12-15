import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('../../../i18n', () => ({
  default: { t: (key: string) => key, use: () => {}, init: () => {} },
}));
jest.mock('@/components/haptics', () => ({ selection: () => {} }));
// The heart stays real (rendered, labelled, pressable); only its writer is
// stubbed, since the favourite mutation belongs to `useSongFavorite`'s suite.
jest.mock('@/features/favorites/useSongFavorite', () => ({
  useSongFavorite: () => ({ isFavorite: false, isBusy: false, isServerFavorite: false, toggle: jest.fn() }),
}));

import SongRow from './index';
import type { Song } from '@/domain/entities/Song';
import { makeLocalId } from '@/domain/identity/LocalId';
import { integrationProvenance } from '@/domain/identity/Provenance';

jest.mock('@/features/library/useLocalFirst', () => ({
  useLocalFirst: () => ({
    index: {
      songs: { size: 0, find: () => null },
      albums: { size: 0, find: () => null },
      artists: { size: 0, find: () => null },
    },
    localSong: () => null,
    localAlbum: () => null,
    localArtist: () => null,
    preferLocalSong: (song: unknown) => song,
  }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('@/features/theme/useTheme', () => ({
  useTheme: () => ({ colors: { secondary: '#000', subtext: '#666' } }),
}));
jest.mock('@/features/theme/useListDensity', () => ({
  useListDensity: () => ({ rowPadding: 8, trackRowPadding: 8 }),
}));
jest.mock('@/features/playback/PlayingContext', () => ({
  usePlayingActions: () => ({ playSongInCollection: jest.fn(), playRecording: mockPlayRecording }),
}));
jest.mock('@/features/entity-actions/SongActionSheetContext', () => ({
  useSongActionSheets: () => ({ openSongOptions: jest.fn() }),
}));
jest.mock('@/features/offline/DownloadContext', () => ({
  useDownloadState: () => ({ isTrackDownloaded: () => false }),
}));
jest.mock('@/components/options/SongOptions', () => 'SongOptions');
jest.mock('@/components/useSheetRef', () => ({
  useSheetRef: () => ({ current: null }),
}));
jest.mock('@/components/MediaListRow', () => {
  const { Text } = require('react-native');
  return function MockMediaListRow({ title, onPress }: { title: string; onPress: () => void }) {
    return <Text onPress={onPress}>{title}</Text>;
  };
});
jest.mock('react-native-reanimated', () => {
  const RN = require('react-native');
  return {
    __esModule: true,
    default: { View: RN.View, Text: RN.Text },
    useSharedValue: (v: unknown) => ({ value: v }),
    useAnimatedStyle: (fn: () => unknown) => fn(),
    withTiming: (v: unknown) => v,
  };
});

/* eslint-disable no-var -- hoisted for the jest.mock factories above */
var mockPlayRecording = jest.fn();
/* eslint-enable no-var */

const provenance = integrationProvenance('deezer');
const outsideSong: Song = {
  localId: makeLocalId('song', provenance, 'dz-1'),
  nativeId: 'dz-1',
  provenance,
  externalIds: {},
  title: 'Blunts',
  artist: { localId: makeLocalId('artist', provenance, 'dz-ar'), nativeId: 'dz-ar', externalIds: {}, name: 'Artist', cover: { kind: 'none' } },
  album: { localId: makeLocalId('album', provenance, 'dz-al'), nativeId: 'dz-al', externalIds: {}, title: 'Album', cover: { kind: 'none' } },
  cover: { kind: 'none' },
  durationSeconds: 30,
  contentKind: 'song',
  genres: [],
};

describe('tapping an outside track', () => {
  beforeEach(() => mockPlayRecording.mockClear());

  it('requests full playback even when a clip URL is present', async () => {
    const view = await render(<SongRow song={outsideSong} previewUrl="https://clip.example/audio" />);
    await fireEvent.press(view.getByText('Blunts'));
    expect(mockPlayRecording).toHaveBeenCalledTimes(1);
    expect(mockPlayRecording).toHaveBeenCalledWith(outsideSong);
  });

  it('does not autoplay when a clip becomes available after rendering', async () => {
    const view = await render(<SongRow song={outsideSong} />);
    await view.rerender(<SongRow song={outsideSong} previewUrl="https://clip.example/audio" />);
    expect(mockPlayRecording).not.toHaveBeenCalled();
  });
});
