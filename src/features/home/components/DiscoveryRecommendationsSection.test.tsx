import { fireEvent, render } from '@testing-library/react-native';
import type { Song } from '@/domain/entities/Song';
import DiscoveryRecommendationsSection from './DiscoveryRecommendationsSection';

const mockPlay = jest.fn();
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/features/theme/useTheme', () => ({ useTheme: () => ({ colors: { secondary: '#fff' } }) }));
jest.mock('@/features/theme/useIconSize', () => ({ useIconSize: () => ({ row: 18 }) }));
jest.mock('@/features/playback/PlayingContext', () => ({
  usePlayingActions: () => ({ playRecording: mockPlay }), usePlayingState: () => ({ currentSong: null }),
}));
jest.mock('@/features/entity-actions/SongActionSheetContext', () => ({ useSongActionSheets: () => ({ openSongOptions: jest.fn() }) }));
jest.mock('@/components/IconActionButton', () => () => null);
jest.mock('@/components/SkeletonListRow', () => () => null);
jest.mock('@/components/MediaListRow', () => {
  const { Pressable, Text } = require('react-native');
  return function MockMediaListRow({ title, subtitle, annotation, onPress }: { title: string; subtitle: string; annotation?: string; onPress: () => void }) {
    return <Pressable onPress={onPress}><Text>{title}</Text><Text>{subtitle}</Text>{annotation && <Text>{annotation}</Text>}</Pressable>;
  };
});

it('attributes only the CF-backed row and hands a selection to normal playback', async () => {
  const song = (title: string, mbid: string) => ({
    title, localId: mbid, externalIds: { mbid }, artist: { name: 'Artist' }, album: { title: 'Album' },
  } as Song);
  const catalogue = song('Outside suggestion', 'outside');
  const local = song('From history', 'library');
  const model = {
    songs: [catalogue, local], personalized: true,
    sourcesBySong: new Map([[catalogue.localId, new Set(['listenbrainz-collaborative'])]]),
  };
  const view = await render(<DiscoveryRecommendationsSection {...model} />);
  expect(view.getAllByText(/collaborativeAttribution/)).toHaveLength(1);
  expect(view.getByText('explore.sections.recommendedForYou')).toBeTruthy();
  await fireEvent.press(view.getByText('Outside suggestion'));
  expect(mockPlay).toHaveBeenCalledWith(catalogue, 'discovery');
});

it('uses the library fallback label for ordinary picks', async () => {
  const model = {
    songs: [{ localId: 'local', title: 'Local song', artist: { name: 'Artist' }, album: { title: 'Album' } } as Song],
    sourcesBySong: new Map(),
    personalized: false,
  };
  const view = await render(<DiscoveryRecommendationsSection {...model} />);
  expect(view.getByText('explore.sections.libraryPicks')).toBeTruthy();
  expect(view.queryByText(/collaborativeAttribution/)).toBeNull();
});

it('reveals only the additional allocated recordings when expanding', async () => {
  const songs = Array.from({ length: 8 }, (_, index) => ({
    localId: String(index), title: `Recording ${index}`, artist: { name: 'Artist' }, album: { title: '' },
  } as Song));
  const view = await render(<DiscoveryRecommendationsSection songs={songs} personalized />);
  expect(view.queryByText('Recording 6')).toBeNull();
  await fireEvent.press(view.getByText('explore.sections.showMore'));
  expect(view.getByText('Recording 7')).toBeTruthy();
  await fireEvent.press(view.getByText('explore.sections.showFewer'));
  expect(view.queryByText('Recording 7')).toBeNull();
});
