import React from 'react';
import { render } from '@testing-library/react-native';

import Explore from './Explore';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@react-navigation/native', () => ({ useScrollToTop: () => undefined }));
jest.mock('@/features/theme/useTheme', () => ({ useTheme: () => ({ colors: { background: '#000', secondary: '#fff', subtext: '#aaa', themeColor: '#f00' } }) }));
jest.mock('@/features/theme/useRadius', () => ({ useRadius: () => ({ thumb: 4 }) }));
jest.mock('@/features/theme/useIconSize', () => ({ useIconSize: () => ({ badge: 16 }) }));
jest.mock('@/features/theme/useScrollClearance', () => ({ useScrollClearance: () => 24 }));
jest.mock('@/features/connectivity/useIsOffline', () => ({ useIsOffline: () => false }));
jest.mock('@/features/connectivity/useServerReachable', () => ({ useServerReachable: () => true }));
jest.mock('@/providers/registry/useApi', () => ({ useApi: () => ({ discovery: false }) }));
jest.mock('react-redux', () => ({
  useSelector: (selector: { name: string }) =>
    ({
      selectSourceUses: {},
      selectHomeServerSectionsEnabled: true,
      selectHomeShelfVisibilityMap: {},
      selectHomeShelfOrders: undefined,
    } as Record<string, unknown>)[selector.name] ?? null,
}));

jest.mock('@/features/home/hooks/useDailyLayout', () => ({
  useDailyLayout: jest.fn(() => ({
    resume: [],
    library: [{ key: 'recentlyAdded', type: 'recentlyAdded' }],
    server: [],
    sources: {},
  })),
}));

// The shelves decide for themselves whether they render; here only the group
// framing is under test, so each section is a stub.
jest.mock('./components/QuickPicksSection', () => () => null);
jest.mock('./components/RecentlyPlayed', () => () => null);
jest.mock('./components/LibraryAlbumShelf', () => () => null);
jest.mock('./components/HomeMoodBar', () => () => null);
jest.mock('./components/ContextDiscoveryFeed', () => () => null);
jest.mock('./hooks/useHomeFeed', () => ({
  useHomeFeed: ({ library }: { library: { type: string }[] }) => ({
    selectedMood: 'all', charts: { data: [] }, chartArtists: { data: [] },
    library: Object.fromEntries(library.map(section => [section.type, [{}]])),
  }),
}));
jest.mock('./components/BecauseYouListenedSection', () => () => null);
jest.mock('./components/TopArtistsSection', () => () => null);
jest.mock('./components/ChartsSection', () => () => null);
jest.mock('./components/GenreSection', () => () => null);
jest.mock('./components/ServerRandomSection', () => () => null);
jest.mock('./components/ServerNowPlayingSection', () => () => null);
jest.mock('./components/LocalMixSection', () => () => null);
jest.mock('./components/LBSimilarForYouSection', () => () => null);
jest.mock('./components/LBCreatedForSection', () => () => null);
jest.mock('./components/ContinuePlayingSection', () => () => null);
jest.mock('./components/DiscoveryRecommendationsSection', () => () => null);
jest.mock('./components/ResumeQueueBanner', () => ({ ResumeQueueBanner: () => null }));
jest.mock('./components/DownloadsInProgressBanner', () => ({ DownloadsInProgressBanner: () => null }));
jest.mock('./components/RefreshSettler', () => ({ RefreshSettler: () => null }));

describe('Explore group framing', () => {
  it('frames the library tier with the same headline role as the discovery groups', async () => {
    const view = await render(<Explore />);
    const heading = view.getByText('explore.sections.fromYourLibrary');
    expect(heading.props.accessibilityRole).toBe('header');
  });

  it('drops the library headline when the tier has nothing to show', async () => {
    const useDailyLayout = require('@/features/home/hooks/useDailyLayout').useDailyLayout as jest.Mock;
    useDailyLayout.mockReturnValueOnce({ resume: [], library: [], server: [], sources: {} });
    const view = await render(<Explore />);
    expect(view.queryByText('explore.sections.fromYourLibrary')).toBeNull();
  });
});
