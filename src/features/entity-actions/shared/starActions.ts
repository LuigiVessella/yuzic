import { selection } from '@/components/haptics';
import { notify } from '@/components/toast';

/**
 * The one star/unstar implementation. Songs and albums each keep their own
 * `useStar*`/`useUnstar*` React Query hooks (different domain types, different
 * cache keys) but the orchestration around them — haptics, the mutate call,
 * the success/failure toast, closing the sheet — is identical and lives here
 * once.
 *
 * `offlineAware` preserves a real difference between the two callers: the
 * song sheet swaps in "…offline" toast copy while offline (queued sync),
 * the album sheet does not — see the entity-actions report for why that is
 * kept rather than unified.
 *
 * It answers what happened rather than swallowing the result: a caller that
 * keeps a second copy of the same favorite elsewhere (`features/favorites`) must
 * not retire that copy when the server refused the change, or the heart is
 * half-removed and a toast is the only clue.
 */
export async function toggleFavorite(opts: {
  isStarred: boolean;
  star: () => Promise<unknown>;
  unstar: () => Promise<unknown>;
  t: (key: string, opts?: Record<string, unknown>) => string;
  title: string;
  addedKey: string;
  removedKey: string;
  failedKey: string;
  offlineAware?: boolean;
  isOffline?: boolean;
  addedOfflineKey?: string;
  removedOfflineKey?: string;
  /** A row that changes state visibly needs no toast saying it changed; a
   *  failure still speaks. */
  quiet?: boolean;
  close: () => void;
}): Promise<'added' | 'removed' | 'failed'> {
  selection();
  try {
    if (opts.isStarred) {
      await opts.unstar();
      const key = opts.offlineAware && opts.isOffline && opts.removedOfflineKey
        ? opts.removedOfflineKey
        : opts.removedKey;
      if (!opts.quiet) notify.success(opts.t(key, { title: opts.title }));
      return 'removed';
    } else {
      await opts.star();
      const key = opts.offlineAware && opts.isOffline && opts.addedOfflineKey
        ? opts.addedOfflineKey
        : opts.addedKey;
      if (!opts.quiet) notify.success(opts.t(key, { title: opts.title }));
      return 'added';
    }
  } catch {
    notify.error(opts.t(opts.failedKey));
    return 'failed';
  } finally {
    opts.close();
  }
}
