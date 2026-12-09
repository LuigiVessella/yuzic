import React, { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';

import { useApi } from '@/providers/registry/useApi';
import { useRadius } from '@/features/theme/useRadius';
import { usePlayingActions } from '@/features/playback/PlayingContext';
import { QueryKeys } from '@/state/query/queryKeys';
import { useServerReachable } from '@/features/connectivity/useServerReachable';
import { getDayKey, getDailySeed, seededShuffle } from '@/features/home/hooks/useDailyLayout';
import { presentableGenres } from '@/features/home/genres';
import { onePerAlbum } from '@/features/home/randomDraw';
import { useGenres } from '@/features/genre/useGenres';
import { ShelfCarousel } from './ShelfCarousel';
import OptionsTile from './OptionsTile';
import { useSourceSectionPresence } from './SourceGroup';
import type { Song } from '@/domain/entities/Song';

const EMPTY: Song[] = [];

/**
 * How many the shelf shows once one-per-album has thinned the draw, and how
 * many to ask for so that thinning still leaves enough. A themed draw over a
 * narrow genre often comes back as one album's tracklist, so the request has
 * to be several times the target to survive it.
 */
const TARGET_ITEMS = 12;
const REQUEST_SIZE = 40;
/** Below this the shelf isn't a draw, it's a leftover — better to show nothing. */
const MIN_ITEMS = 4;

/** The rail, plus whether the genre theme survived to describe it. */
type Draw = { songs: Song[]; themed: boolean };

/**
 * Server-random draw shelf — cheap discovery that changes on every daily
 * seed. Only useful for library-heavy users where "surprise me" beats
 * looking through their own shelves.
 */
export function useHomeRandomSongs(refreshKey: number, enabled: boolean) {
  const api = useApi();
  // The shelf is server-backed, so it needs the server to be reachable, not
  // merely supported. Offline (or with the server unreachable) it hides
  // instead of holding a skeleton over a request that cannot land.
  const serverReachable = useServerReachable();
  const discoveryAvailable = enabled && Boolean(api.discovery) && serverReachable;
  const { genres } = useGenres();
  const dayKey = getDayKey();

  // Genre-of-the-day rotation: pick one library genre from the daily
  // shuffled order and use it as the seed for the random draw. Turns a
  // pure-dice shelf into a themed one that reads differently each day
  // ("today's Ambient", "today's Post-punk") without any user config.
  // Placeholder tags are filtered out first — the untagged bucket is the
  // biggest genre in most libraries, and "Today's Unknown" is not a theme.
  const themeGenre = useMemo(() => {
    const usable = presentableGenres(genres ?? []);
    if (usable.length === 0) return null;
    const seed = getDailySeed(`${dayKey}:${refreshKey}`);
    return seededShuffle(usable, seed)[0] ?? null;
  }, [dayKey, refreshKey, genres]);


  const query = useQuery<Draw>({
    queryKey: [QueryKeys.ServerRandom, dayKey, refreshKey, themeGenre ?? ''],
    queryFn: async () => {
      const draw = async (genre?: string) => {
        const songs = (await api.discovery?.getRandomSongs({
          size: REQUEST_SIZE,
          ...(genre ? { genre } : {}),
        })) ?? [];
        return onePerAlbum(songs).slice(0, TARGET_ITEMS);
      };

      if (themeGenre) {
        const themed = await draw(themeGenre);
        if (themed.length >= MIN_ITEMS) return { songs: themed, themed: true };
      }
      // A narrow genre can hold two albums, and one per album then leaves a
      // rail too thin to be a draw. Falling back to the whole library keeps
      // the shelf — an untinted "Surprise me" beats no shelf at all, and the
      // heading drops the genre so it still describes what is under it.
      return { songs: await draw(), themed: false };
    },
    enabled: discoveryAvailable,
    staleTime: 1000 * 60 * 60 * 4,
  });

  const data = discoveryAvailable ? query.data?.songs ?? EMPTY : EMPTY;
  const isThemed = Boolean(themeGenre) && (query.data?.themed ?? false);
  return { data, isLoading: discoveryAvailable && query.isLoading, isError: query.isError, isThemed, themeGenre };
}

export default function ServerRandomSection({
  sectionKey, data, isLoading, isError, isThemed, themeGenre,
}: ReturnType<typeof useHomeRandomSongs> & { sectionKey: string }) {
  const { t } = useTranslation();
  const rad = useRadius();
  const { playSongs } = usePlayingActions();
  useSourceSectionPresence(sectionKey, isLoading || data.length > 0);

  const handlePlay = useCallback((index: number) => {
    if (data.length === 0) return;
    void playSongs(data, { startIndex: index });
  }, [data, playSongs]);

  const renderSong = useCallback(({ item, index, width }: { item: Song; index: number; width: number }) => (
    <OptionsTile
      entity={{ kind: 'song', song: item }}
      cover={item.cover}
      title={item.title}
      subtitle={item.artist.name}
      size={width}
      radius={rad.card}
      onPress={() => handlePlay(index)}
    />
  ), [handlePlay, rad.card]);

  if (!isLoading && !data.length) return null;

  return (
    <ShelfCarousel
      title={isThemed
        ? t('explore.sections.serverRandomThemed', { genre: themeGenre })
        : t('explore.sections.serverRandom')}
      isLoading={isLoading}
      isError={isError}
      data={data}
      keyExtractor={(item) => item.localId}
      renderItem={renderSong}
    />
  );
}
