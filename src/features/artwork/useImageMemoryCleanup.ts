import { useEffect } from 'react';
import { AppState } from 'react-native';

import { clearImageMemoryCache, runImageCacheMigration } from './imageCache';

/**
 * The image cache's app-lifecycle half: drop decoded covers when the app goes
 * to the background or the OS warns it is short, and reconcile the on-disk
 * namespaces once at startup.
 *
 * Extracted from `app/_layout.tsx`, which is a composition root at its
 * file-shape budget. A layout file that owns a cleanup policy is the reason it
 * stops fitting: the policy belongs next to the cache it governs.
 */
export function useImageMemoryCleanup() {
  useEffect(() => {
    runImageCacheMigration();
    const appStateSubscription = AppState.addEventListener('change', state => {
      if (state === 'background') {
        clearImageMemoryCache();
      }
    });
    const memoryWarningSubscription = AppState.addEventListener('memoryWarning', () => {
      clearImageMemoryCache();
    });

    return () => {
      appStateSubscription.remove();
      memoryWarningSubscription.remove();
    };
  }, []);
}
