import React, { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { usePrefetchCovers } from '@/features/library/usePrefetchCovers'
import { prefetchCovers } from '@/features/artwork/imageCache'
import { CATALOGUE_HOME_USE, fetchChartArtists } from '@/providers/registry/homeDiscovery'
import { QueryKeys } from '@/state/query/queryKeys'
import { getDayKey } from '@/features/home/hooks/useDailyLayout'
import { useSourceUse } from '@/features/settings/sources/useSourceUse'
import { useMatchedNavigation } from '@/features/sources/useMatchedNavigation'
import { STALE_DEEZER_CHARTS } from '@/features/home/constants'
import { ShelfCarousel } from './ShelfCarousel'
import OptionsTile from './OptionsTile'
import type { Artist } from '@/domain/entities/Artist'

const EMPTY: Artist[] = []
export function useHomeChartArtists(refreshKey: number, enabled: boolean) {
  const dayKey = getDayKey()
  const allowed = useSourceUse(CATALOGUE_HOME_USE)
  const isEnabled = allowed && enabled


  const query = useQuery<Artist[]>({
    queryKey: [QueryKeys.ExploreTopArtists, dayKey, refreshKey],
    queryFn: () => fetchChartArtists(10),
    enabled: isEnabled,
    staleTime: STALE_DEEZER_CHARTS,
    networkMode: 'online',
  })

  return { data: isEnabled ? query.data ?? EMPTY : EMPTY, isLoading: isEnabled && query.isLoading, isError: query.isError }
}

export default function TopArtistsSection({ data, isLoading, isError }: ReturnType<typeof useHomeChartArtists>) {
  const { t } = useTranslation()
  const { navigateToArtist } = useMatchedNavigation()
  const coversToPrefetch = useMemo(() => data.map(a => a.cover), [data])
  usePrefetchCovers(coversToPrefetch, 'grid')

  const renderArtist = useCallback(({ item, width }: { item: Artist; width: number }) => (
    <OptionsTile
      entity={{ kind: 'artist', artist: item }}
      cover={item.cover}
      title={item.name}
      subtitle={t('common.artist')}
      size={width}
      radius={width / 2}
      onPress={() => {
        prefetchCovers([item.cover], 'detail')
        navigateToArtist(item)
      }}
    />
  ), [navigateToArtist, t])

  return (
    <ShelfCarousel
      title={t('explore.sections.topArtists')}
      isLoading={isLoading}
      isError={isError}
      data={data}
      keyExtractor={item => item.localId}
      renderItem={renderArtist}
      skeletonVariant="artist"
    />
  )
}
