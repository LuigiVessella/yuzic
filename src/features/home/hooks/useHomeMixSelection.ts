import { useMemo } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { Song } from '@/domain/entities/Song';

type Selection = { key: string; recordingIds: Song['localId'][] };
const latest = new WeakMap<QueryClient, Selection>();
let sequence = 0;

export function useRememberHomeMix() {
  const client = useQueryClient();
  return (songs: Song[]) => {
    const key = String(++sequence);
    latest.set(client, { key, recordingIds: songs.map(song => song.localId) });
    return key;
  };
}

export function useHomeMixSelection(key: string | undefined, candidates: Song[], unfiltered: Song[]) {
  const client = useQueryClient();
  return useMemo(() => {
    const selection = latest.get(client);
    if (!key) return unfiltered;
    if (selection?.key !== key) return [];
    // Reconcile against current candidates so a revoked consent, lost source
    // or server switch cannot make a former recommendation playable here.
    const byId = new Map(candidates.map(song => [song.localId, song]));
    return selection.recordingIds.flatMap(id => byId.get(id) ?? []);
  }, [candidates, client, key, unfiltered]);
}
