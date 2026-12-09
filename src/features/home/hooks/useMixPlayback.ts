import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { notify } from '@/components/toast';
import type { Song } from '@/domain/entities/Song';
import { usePlayingActions } from '@/features/playback/PlayingContext';

export function useMixPlayback(songs: Song[]) {
  const { t } = useTranslation();
  const { playRecording, playSongs } = usePlayingActions();
  const librarySongs = useMemo(() => songs.filter(song => song.provenance.origin === 'server'), [songs]);

  const playLibrary = useCallback(async (options: { shuffle: boolean } | { startIndex: number }) => {
    if (!librarySongs.length) return;
    try {
      await playSongs(librarySongs, { ...options, contextId: 'local-mix' });
    } catch {
      notify.error(t('library.collection.playFailed'));
    }
  }, [librarySongs, playSongs, t]);

  const playFrom = useCallback((song: Song) => {
    if (song.provenance.origin !== 'server') return playRecording(song, 'discovery');
    return playLibrary({ startIndex: librarySongs.findIndex(item => item.localId === song.localId) });
  }, [librarySongs, playLibrary, playRecording]);

  return { librarySongs, playLibrary, playFrom };
}
