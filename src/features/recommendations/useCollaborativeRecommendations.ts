import { useEffect, useRef } from 'react';
import { useSelector, useStore } from 'react-redux';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { selectCollaborativeUsername } from '@/providers/registry/collaborativeDiscovery';
import { selectActiveServerId } from '@/state/redux/selectors/serversSelectors';
import type { RootState } from '@/state/redux/store';
import { collaborativeQueryOptions } from './collaborativeQuery';
import type { RecommendationEntry } from './rankRecommendations';

const EMPTY: RecommendationEntry[] = [];

export function useCollaborativeRecommendations(
  refreshKey: number, enabled: boolean, collect: Parameters<typeof collaborativeQueryOptions>[4],
) {
  const store = useStore<RootState>();
  const queryClient = useQueryClient();
  const serverId = useSelector(selectActiveServerId);
  const username = useSelector(selectCollaborativeUsername);
  const options = collaborativeQueryOptions(store, serverId, username, enabled, collect);
  const query = useQuery(options);
  const previousRefresh = useRef(refreshKey);
  useEffect(() => {
    if (previousRefresh.current === refreshKey) return;
    previousRefresh.current = refreshKey;
    if (options.enabled) void queryClient.fetchQuery(options).catch(() => {});
  }, [options, queryClient, refreshKey]);

  return {
    entries: enabled && username ? query.data?.entries ?? EMPTY : EMPTY,
    pending: Boolean(options.enabled) && query.isFetching,
  };
}
