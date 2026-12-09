import { useCallback, useEffect, useRef, useState } from 'react';
import { dedupeAndSort, type SearchResult } from './searchRanking';
import { searchExternalLeg, type SearchEntityType } from './searchPolicy';
import { mayCacheSearchMetadata } from '@/providers/registry/keyless';

type SourceStatus = 'pending' | 'failed' | 'ready';
type ExternalSearch = {
  controller: AbortController;
  query: string;
  entityTypes: SearchEntityType[];
  statuses: Record<string, SourceStatus>;
};
const CACHE_TTL_MS = 2 * 60_000;
const CACHE_LIMIT = 32;

export function useExternalSearch(
  canReachExternal: boolean,
  setSearchResults: React.Dispatch<React.SetStateAction<SearchResult[]>>,
) {
  const [sourceStatuses, setSourceStatuses] = useState<ExternalSearch['statuses']>({});
  const externalSearch = useRef<ExternalSearch | null>(null);
  const cache = useRef(new Map<string, { expires: number; results: SearchResult[] }>());
  useEffect(() => () => externalSearch.current?.controller.abort(), []);

  const clearExternal = useCallback(() => {
    externalSearch.current?.controller.abort();
    externalSearch.current = null;
    setSourceStatuses({});
  }, []);

  const runExternal = useCallback(async (request: ExternalSearch, ids: string[]) => {
    const cacheKey = (id: string) => JSON.stringify([id, request.query.trim().toLowerCase(), request.entityTypes]);
    const settled = new Set<string>();
    const complete = (id: string, results: SearchResult[] | null, incomplete = false) => {
      settled.add(id);
      if (externalSearch.current !== request || request.controller.signal.aborted) return;
      request.statuses[id] = results && !incomplete ? 'ready' : 'failed';
      setSourceStatuses({ ...request.statuses });
      if (results?.length) {
        setSearchResults(previous => dedupeAndSort([...previous, ...results], request.query.toLowerCase()));
      }
    };
    const misses = ids.filter(id => {
      const record = cache.current.get(cacheKey(id));
      if (!record || record.expires <= Date.now()) return true;
      complete(id, record.results);
      return false;
    });
    try {
      await searchExternalLeg(misses, request.query, request.entityTypes, request.controller.signal, (id, results, incomplete) => {
        if (results && !incomplete && !request.controller.signal.aborted && mayCacheSearchMetadata(id)) {
          if (cache.current.size >= CACHE_LIMIT) cache.current.delete(cache.current.keys().next().value!);
          const safe = results.map(result => result.song
            ? { ...result, song: { ...result.song, streamId: undefined } }
            : result);
          cache.current.set(cacheKey(id), { expires: Date.now() + CACHE_TTL_MS, results: safe });
        }
        complete(id, results, incomplete);
      });
    } catch {
      // Each attempted provider has already reported its own failure.
    }
    for (const id of ids) {
      if (!settled.has(id)) complete(id, []);
    }
  }, [setSearchResults]);

  const startExternal = useCallback((query: string, entityTypes: SearchEntityType[], ids: string[]) => {
    const request: ExternalSearch = {
      controller: new AbortController(),
      query,
      entityTypes,
      statuses: Object.fromEntries(ids.map(id => [id, 'pending'])),
    };
    externalSearch.current = request;
    setSourceStatuses({ ...request.statuses });
    return runExternal(request, ids);
  }, [runExternal]);

  const retrySource = useCallback((sourceId: string) => {
    const request = externalSearch.current;
    if (!canReachExternal || request?.statuses[sourceId] !== 'failed') return;
    request.statuses[sourceId] = 'pending';
    setSourceStatuses({ ...request.statuses });
    void runExternal(request, [sourceId]);
  }, [canReachExternal, runExternal]);

  return { sourceStatuses, startExternal, clearExternal, retrySource };
}
