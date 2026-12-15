import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import { FlashList } from '@shopify/flash-list';
import { useTranslation } from 'react-i18next';

import type { Playlist } from '@/domain/entities/Playlist';
import type { Album } from '@/domain/entities/Album';
import type { Artist } from '@/domain/entities/Artist';
import type { Song } from '@/domain/entities/Song';
import SongRow from '@/components/rows/SongRow';
import LoadingSongRow from '@/components/rows/SongRow/Loading';
import AlbumRow from '@/components/rows/AlbumRow';
import ArtistRow from '@/components/rows/ArtistRow';
import SectionEmptyState from '@/features/home/components/SectionEmptyState';
import { useStarredSongs } from '@/features/library/useStarredSongs';
import { useMatchedNavigation } from '@/features/sources/useMatchedNavigation';

import Header, { PlaylistHeaderBar } from '../Header';
import RecommendedSection from '../RecommendedSection';
import PlaylistEditList from '../EditList';
import PlaylistOptions from '@/components/options/PlaylistOptions';
import { DetailScreen } from '@/components/DetailHeader';
import { useScrollClearance } from '@/features/theme/useScrollClearance';
import { useContentInset } from '@/features/layout/useContentInset';
import { useSelector } from 'react-redux';
import { selectFavoritesExternalForActiveServer } from '@/state/redux/selectors/favoritesExternalSelectors';

type Props = {
  playlist: Playlist;
  songs: Song[];
  songsLoading?: boolean;
  /** Only the Favorites collection has any: a saved album or artist is not a
   *  playlist member, so it is drawn after the tracks it sits beside. */
  albums?: Album[];
  artists?: Artist[];
};

type SongItem = { type: 'song'; song: Song };
type AlbumItem = { type: 'album'; album: Album };
type ArtistItem = { type: 'artist'; artist: Artist };
type SkeletonItem = { type: 'skeleton'; id: string };
type ListItem = SongItem | AlbumItem | ArtistItem | SkeletonItem;

const PlaylistContent: React.FC<Props> = ({ playlist, songs, songsLoading, albums, artists }) => {
  const scrollClearance = useScrollClearance();
  const { listInset, fullBleed } = useContentInset();
  const { t } = useTranslation();
  const { songs: starredSongs } = useStarredSongs();
  const favoritesExternal = useSelector(selectFavoritesExternalForActiveServer);
  const { navigateToAlbum, navigateToArtist } = useMatchedNavigation();
  const optionsRef = useRef<BottomSheetModal>(null);
  const [editing, setEditing] = useState(false);
  const startEditing = useCallback(() => setEditing(true), []);
  const stopEditing = useCallback(() => setEditing(false), []);
  const starredSongIds = useMemo(
    () => new Set(starredSongs.map(song => song.localId)),
    [starredSongs]
  );
  const favoriteExternalIds = useMemo(
    () => new Set(favoritesExternal.map(favorite => favorite.localId)),
    [favoritesExternal]
  );
  const isFavorite = useCallback(
    (song: Song) => starredSongIds.has(song.localId) || favoriteExternalIds.has(song.localId),
    [starredSongIds, favoriteExternalIds]
  );
  const items = useMemo<ListItem[]>(() => {
    if (songsLoading) {
      return Array.from({ length: 8 }, (_, i) => ({ type: 'skeleton' as const, id: `sk-${i}` }));
    }

    const entries: ListItem[] = songs.map(song => ({ type: 'song', song }));
    if (!editing) {
      // Saved albums and artists are part of the collection a heart built, so
      // they belong in the same scroll — but never in the queue, which is why
      // they are excluded while the list is being reordered.
      albums?.forEach(album => entries.push({ type: 'album', album }));
      artists?.forEach(artist => entries.push({ type: 'artist', artist }));
    }
    return entries;
  }, [songs, songsLoading, albums, artists, editing]);

  // Hoisted for the reason given in the album screen: a literal here is a
  // guaranteed miss on `SongRow`'s memo.
  const collection = useMemo(() => ({ playlist, songs }), [playlist, songs]);

  const renderItem = useCallback(({ item }: { item: ListItem }) => {
    if (item.type === 'skeleton') {
      return <LoadingSongRow />;
    }
    if (item.type === 'album') {
      return <AlbumRow album={item.album} onPress={navigateToAlbum} />;
    }
    if (item.type === 'artist') {
      return <ArtistRow artist={item.artist} onPress={navigateToArtist} />;
    }

    return (
      <SongRow
        song={item.song}
        collection={collection}
        showDownloadedDot
        isFavorite={isFavorite(item.song)}
      />
    );
  }, [isFavorite, collection, navigateToAlbum, navigateToArtist]);

  if (editing && !songsLoading) {
    return <PlaylistEditList playlist={playlist} songs={songs} onDone={stopEditing} />;
  }

  return (
    <DetailScreen
      bar={<PlaylistHeaderBar playlist={playlist} onOptions={() => optionsRef.current?.present()} />}
    >
      {scroll => (
        <>
      <FlashList<ListItem>
        data={items}
        keyExtractor={item => item.type === 'skeleton'
          ? item.id
          : item.type === 'song' ? `song:${item.song.localId}`
            : item.type === 'album' ? `album:${item.album.localId}`
              : `artist:${item.artist.localId}`}
        renderItem={renderItem}
        ListHeaderComponent={
          <View style={fullBleed}>
            <Header playlist={playlist} songs={songs} showNavigation={false} onOptions={() => optionsRef.current?.present()} />
          </View>
        }
        ListFooterComponent={
          <View style={fullBleed}>
            <RecommendedSection playlist={playlist} songs={songs} />
          </View>
        }
        ListEmptyComponent={songsLoading ? null : <SectionEmptyState message={t('playlist.empty')} />}
        contentContainerStyle={{ paddingBottom: scrollClearance, ...listInset }}
        showsVerticalScrollIndicator={false}
        {...scroll}
      />
      <PlaylistOptions ref={optionsRef} playlist={playlist} hideGoToPlaylist onEditSongs={startEditing} />
        </>
      )}
    </DetailScreen>
  );
};

export default PlaylistContent;
