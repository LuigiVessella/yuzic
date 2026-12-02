import { useCallback } from 'react';
import { usePlayingActions, usePlayingState } from '@/features/playback/PlayingContext';
import type { Song } from '@/domain/entities/Song';

export function usePreviewPlayer() {
  const { beginPlaybackIntent, playSong, pauseSong, resumeSong } = usePlayingActions();
  const { currentSong, isPlaying } = usePlayingState();

  /** Only an explicit preview action can pass a clip URL into this path. */
  const toggle = useCallback(async (song: Song, url: string) => {
    if (song.provenance.origin !== 'integration' || song.contentKind === 'externalStream') return;
    const intent = beginPlaybackIntent();
    if (currentSong?.contentKind === 'preview' && currentSong.localId === song.localId) {
      if (isPlaying) await pauseSong();
      else await resumeSong();
    } else {
      await playSong({ ...song, contentKind: 'preview', streamId: url }, intent);
    }
  }, [beginPlaybackIntent, currentSong, isPlaying, playSong, pauseSong, resumeSong]);

  return { toggle };
}
