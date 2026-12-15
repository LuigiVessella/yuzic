import { useCallback } from 'react';
import { useSelector } from 'react-redux';

import { notify } from '@/components/toast';
import type { CoverSource } from '@/domain/entities/Cover';
import type { Song } from '@/domain/entities/Song';
import { useIsOffline } from '@/features/connectivity/useIsOffline';
import { toggleFavorite } from '@/features/entity-actions/shared/starActions';
import {
  useFavoriteExternalRemover,
  useFavoriteExternalToggle,
} from '@/features/entity-actions/shared/favoriteExternalActions';
import { useStarSong } from '@/features/library/useStarSong';
import { useUnstarSong } from '@/features/library/useUnstarSong';
import { selectActiveServerId } from '@/state/redux/selectors/serversSelectors';
import { useFavoriteRecord } from './useFavoriteRecord';

/**
 * What a press costs to say out loud.
 *
 * The toasts belong to the sheet's copy because that is where the wording
 * already exists; a row that draws the heart without saying anything passes
 * `quiet` rather than inventing a second set of strings.
 */
type SongFavoriteOptions = {
  t: (key: string, opts?: Record<string, unknown>) => string;
  favorite: { title: string; artist: string; cover: CoverSource };
  close?: () => void;
  quiet?: boolean;
  addedKey?: string;
  removedKey?: string;
  failedKey?: string;
  addedOfflineKey?: string;
  removedOfflineKey?: string;
};

/**
 * The heart, as one control over one recording.
 *
 * A favorite of a track the library holds lives in Jellyfin's starred list; a
 * favorite of a track it does not hold lives in this device's saved records —
 * and a track that arrived by Get can briefly live in both. Every surface that
 * draws a heart therefore has to read one state and write to the owner of that
 * state, rather than each one deciding from the row it happens to be on.
 *
 * The read is `useFavoriteRecord`, so the label and the glyph cannot disagree
 * with the press: what a press *does* is chosen from the same answer. Removing
 * takes both halves — the server star first, and the saved records only once
 * that mutation was accepted, because a Jellyfin that refused the change must
 * not leave the heart half-removed and a toast the only clue. Adding writes the
 * one owner this record has and never the other.
 *
 * A saved external record that outlived its own import is not a duplicate to
 * clean up on the way in — it is the proof the favorite existed before the file
 * did, and the collection already shows the recording once because it merges by
 * identity. Neither direction touches Wants or a Get that was sent for the
 * recording: un-favoriting something is not a way to cancel a request for it.
 */
export function useSongFavorite(song: Song | null) {
  const offline = useIsOffline();
  const serverId = useSelector(selectActiveServerId);
  const star = useStarSong();
  const unstar = useUnstarSong();
  const removeExternalFavorites = useFavoriteExternalRemover();
  const { isFavorite, starredCopy } = useFavoriteRecord(song);
  const { toggle: toggleExternal } = useFavoriteExternalToggle(
    song?.localId,
    'track',
    song?.externalIds,
  );

  const toggle = useCallback((opts: SongFavoriteOptions) => {
    if (!song) return;
    const serverSong = song.provenance.origin === 'server' ? song : null;
    const say = (key: string | undefined) => {
      if (key && !opts.quiet) notify.success(opts.t(key, { title: song.title }));
    };

    if (isFavorite) {
      // The library's own star is the stronger claim, and it is also the one
      // that can refuse: sequence it, and retire the saved copies only on the
      // strength of an accepted un-star.
      if (starredCopy) {
        void toggleFavorite({
          isStarred: true,
          star: () => star.mutateAsync(starredCopy),
          unstar: () => unstar.mutateAsync(starredCopy.nativeId),
          t: opts.t,
          title: song.title,
          addedKey: opts.addedKey ?? '',
          removedKey: opts.removedKey ?? '',
          failedKey: opts.failedKey ?? '',
          addedOfflineKey: opts.addedOfflineKey,
          removedOfflineKey: opts.removedOfflineKey,
          offlineAware: true,
          quiet: opts.quiet,
          isOffline: offline,
          close: opts.close ?? (() => {}),
        }).then(outcome => {
          if (outcome === 'removed') {
            removeExternalFavorites(starredCopy.localId, starredCopy.externalIds, 'track');
          }
        });
        return;
      }
      removeExternalFavorites(song.localId, song.externalIds, 'track');
      say(opts.removedKey);
      opts.close?.();
      return;
    }

    if (serverSong) {
      void toggleFavorite({
        isStarred: false,
        star: () => star.mutateAsync(serverSong),
        unstar: () => unstar.mutateAsync(serverSong.nativeId),
        t: opts.t,
        title: song.title,
        addedKey: opts.addedKey ?? '',
        removedKey: opts.removedKey ?? '',
        failedKey: opts.failedKey ?? '',
        addedOfflineKey: opts.addedOfflineKey,
        removedOfflineKey: opts.removedOfflineKey,
        offlineAware: true,
        quiet: opts.quiet,
        isOffline: offline,
        close: opts.close ?? (() => {}),
      });
      return;
    }

    if (!serverId) return;
    toggleExternal({ ...opts.favorite, externalIds: song.externalIds });
    say(opts.addedKey);
    opts.close?.();
  }, [
    isFavorite,
    offline,
    removeExternalFavorites,
    serverId,
    song,
    star,
    starredCopy,
    toggleExternal,
    unstar,
  ]);

  return {
    isFavorite,
    isBusy: Boolean(starredCopy) && (star.isPending || unstar.isPending),
    /** Whether the library's own star is what the heart is currently reading. */
    isServerFavorite: Boolean(starredCopy),
    toggle,
  };
}
