import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { selectCollaborativeUsername } from '@/providers/registry/collaborativeDiscovery';
import type { RootState } from '@/state/redux/store';
import type { RecommendationEntry } from './rankRecommendations';

const KEY = 'personal-collaborative-discovery';
type Store = { getState(): RootState; subscribe(listener: () => void): () => void };
type Result = { entries: RecommendationEntry[]; freshFor: number };

export function holdsCollaborativeRecommendations(key: readonly unknown[]) {
  return key[0] === KEY;
}

function accountOf(state: RootState) {
  return [state.servers.activeServerId, selectCollaborativeUsername(state)] as const;
}

export function watchCollaborativeAccount(store: Store, queryClient: QueryClient) {
  let [serverId, username] = accountOf(store.getState());
  return store.subscribe(() => {
    const [nextServerId, nextUsername] = accountOf(store.getState());
    if (serverId === nextServerId && username === nextUsername) return;
    serverId = nextServerId;
    username = nextUsername;
    queryClient.removeQueries({ queryKey: [KEY] });
  });
}

export function collaborativeQueryOptions(
  store: Pick<Store, 'getState'>, serverId: string | undefined | null, username: string, online: boolean,
  collect: (username: string, signal: AbortSignal) => Promise<Result>,
) {
  return queryOptions<Result>({
    queryKey: [KEY, serverId, username],
    enabled: Boolean(serverId && username && online),
    networkMode: 'online',
    gcTime: Infinity,
    staleTime: query => query.state.data?.freshFor ?? 0,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async ({ signal }): Promise<Result> => {
      const [activeServerId, authorizedUsername] = accountOf(store.getState());
      if (!online || !username || activeServerId !== serverId || authorizedUsername !== username || signal.aborted) {
        return { entries: [], freshFor: 0 };
      }
      return collect(username, signal);
    },
  });
}
