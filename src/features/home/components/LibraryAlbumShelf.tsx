import React, { memo, useMemo } from 'react';
import { View, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { prefetchCovers } from '@/features/artwork/imageCache';
import { useRadius } from '@/features/theme/useRadius';
import { usePrefetchCovers } from '@/features/library/usePrefetchCovers';
import { useWindowLayout } from '@/features/layout/useWindowLayout';
import type { Album } from '@/domain/entities/Album';
import type { SortOrder } from '@/features/library/librarySort';
import type { LibraryHomeShelf } from '../homeFeed';
import SectionShelfHeader from './SectionShelfHeader';
import OptionsTile from './OptionsTile';
import { sectionStyles, getSectionItemWidth } from './sectionStyles';

// Typed against `SortOrder` rather than inferred: `setAside` carried
// 'userlastplayed' — a name that exists in no ORDERS table — so the shelf's
// "see all" opened the albums list unsorted with an empty sort chip, and
// nothing in the compiler or a test could see it.
const presentation: Record<LibraryHomeShelf, { sort: SortOrder; testID: string }> = {
  recentlyAdded: { sort: 'recentlyAdded', testID: 'home-recently-added-see-all' },
  mostPlayed: { sort: 'userplays', testID: 'home-most-played-see-all' },
  setAside: { sort: 'recent', testID: 'home-set-aside-see-all' },
};

export default memo(function LibraryAlbumShelf({ kind, albums }: { kind: LibraryHomeShelf; albums: Album[] }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const rad = useRadius();
  const { width } = useWindowLayout();
  const gridWidth = getSectionItemWidth(width);
  const covers = useMemo(() => albums.map(album => album.cover), [albums]);
  usePrefetchCovers(covers, 'grid');
  if (!albums.length) return null;
  const { sort, testID } = presentation[kind];
  return (
    <View style={sectionStyles.container}>
      <SectionShelfHeader
        testID={testID}
        title={t(`explore.sections.${kind}`)}
        seeAllLabel={t('library.seeAll')}
        onSeeAll={() => navigation.push('libraryCollectionView', { type: 'albums', sort })}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sectionStyles.scrollContent}>
        {albums.map(album => (
          <View key={album.localId} style={[sectionStyles.item, { width: gridWidth }]}>
            <OptionsTile entity={{ kind: 'album', album }} title={album.title} subtitle={album.artist.name}
              cover={album.cover} size={gridWidth} radius={rad.card} onPress={() => {
                prefetchCovers([album.cover], 'detail');
                navigation.navigate('albumView', { id: album.nativeId });
              }} />
          </View>
        ))}
      </ScrollView>
    </View>
  );
});
