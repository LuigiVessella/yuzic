import React, { memo, useRef } from "react";
import { useSongActionSheets } from '@/features/entity-actions/SongActionSheetContext';
import { usePlayingActions } from "@/features/playback/PlayingContext";
import type { Song } from '@/domain/entities/Song';
import { useTranslation } from "react-i18next";
import { notify } from '@/components/toast';
import { usePlayableSongResolver } from '@/features/song/usePlayableSongResolver';
import { formatDuration } from '@/components/formatDuration';
import { heavy as heavyHaptic } from '@/components/haptics';
import LibraryItem from './LibraryItem';
import { log } from '@/features/diagnostics/log';
import { detailOf } from '@/features/diagnostics/errorDetail';

/** How long a tap waits for the full track before giving up. */
const FULL_TRACK_FETCH_TIMEOUT_MS = 3000;

type Props = {
  song: Song;
  isGridView: boolean;
  gridWidth: number;
  gridSpacing?: number;
};

const TrackItem: React.FC<Props> = ({ song, isGridView, gridWidth, gridSpacing }) => {
  const { t } = useTranslation();
  const { playRecording } = usePlayingActions();
  const { resolvePlayableSong } = usePlayableSongResolver();
  const { openSongOptions } = useSongActionSheets();

  const longPressInFlightRef = useRef(false);

  const handlePress = () => playRecording(song);

  const handleLongPress = async () => {
    if (longPressInFlightRef.current) return;
    longPressInFlightRef.current = true;
    heavyHaptic();
    try {
      // Resolved by the origin's own id: the resolver looks the track up
      // fresh rather than trusting fields this row happens to hold.
      const resolved = await resolvePlayableSong(song.nativeId, { timeoutMs: FULL_TRACK_FETCH_TIMEOUT_MS });
      if (resolved) {
        openSongOptions(resolved.song);
      } else {
        notify.error(t("common.songDetailsError"));
      }
    } catch (error) {
      log.library.warn('could not fetch full track', { songId: song.nativeId, detail: detailOf(error) });
      notify.error(t("common.songDetailsError"));
    } finally {
      longPressInFlightRef.current = false;
    }
  };

  const duration = song.durationSeconds;
  const subtext = isGridView
    ? song.artist.name
    : `${song.artist.name}${duration ? ` • ${formatDuration(duration)}` : ""}`;

  return (
    <>
      <LibraryItem
        testID="library-track-item"
        cover={song.cover}
        title={song.title}
        subtext={subtext}
        isGridView={isGridView}
        gridWidth={gridWidth}
        gridSpacing={gridSpacing}
        onPress={() => { void handlePress(); }}
        onLongPress={() => { void handleLongPress(); }}
      />
    </>
  );
};

export default memo(TrackItem);
