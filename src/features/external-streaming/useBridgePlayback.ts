import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { notify } from '@/components/toast';
import type { Song } from '@/domain/entities/Song';
import { makeLocalId } from '@/domain/identity/LocalId';
import { integrationProvenance } from '@/domain/identity/Provenance';
import { useIsOffline } from '@/features/connectivity/useIsOffline';
import { useLocalFirst } from '@/features/library/useLocalFirst';
import { usePlayingActions } from '@/features/playback/PlayingContext';
import { usePlaybackSink } from '@/features/player/PlaybackSinkContext';
import { BridgeError, bridgeHeaders, cancelBridgeTrack, startBridgeTrack, waitForBridgeAudio } from '@/providers/integration/externalStreaming/client';
import { useBridgeConnection } from './useBridgeConnection';

const provenance = integrationProvenance('externalStreaming');

export function useBridgePlayback(activeServerId: string | null | undefined) {
  const { t } = useTranslation();
  const connection = useBridgeConnection();
  const offline = useIsOffline();
  const { sink } = usePlaybackSink();
  const { localSong } = useLocalFirst();
  const { playSong, playExternalResource } = usePlayingActions();
  const [pending, setPending] = useState<{ key: string; progress: number | null } | null>(null);
  const active = useRef<AbortController | null>(null);
  // Send POSTs in order. An earlier request reaching the bridge late would
  // otherwise supersede the most recent selection server-side.
  const lastStart = useRef<Promise<unknown>>(Promise.resolve());

  const cancel = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setPending(null);
  }, []);

  useEffect(() => () => { active.current?.abort(); }, [activeServerId, connection, sink.kind]);

  const enabled = !!connection && sink.kind === 'local';
  const play = async (key: string, loadSong: () => Promise<Song | null>) => {
    if (!connection || !enabled) return;
    active.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setPending({ key, progress: null });
    let sessionId: string | undefined;
    let handedOff = false;
    try {
      const song = await loadSong();
      if (signal.aborted) return;
      if (!song) throw new BridgeError('UNAVAILABLE');
      const owned = localSong(song);
      if (owned) {
        await playSong(owned);
        return;
      }
      if (offline) throw new BridgeError('UNAVAILABLE');
      const request = lastStart.current.then(() => {
        if (signal.aborted) throw new BridgeError('CANCELLED');
        return startBridgeTrack(connection, {
          title: song.title,
          artist: song.artist.name,
          album: song.album.title || undefined,
          durationMs: song.durationSeconds > 0 ? Math.round(song.durationSeconds * 1000) : undefined,
        });
      });
      lastStart.current = request.catch(() => {});
      sessionId = await request;
      if (signal.aborted) return;
      const streamUrl = await waitForBridgeAudio(connection, sessionId, signal, progress => {
        if (active.current === controller) setPending({ key, progress });
      });
      if (signal.aborted) return;
      await playExternalResource({
        streamUrl,
        headers: bridgeHeaders(connection),
        song: {
          ...song,
          provenance,
          contentKind: 'externalStream',
          streamId: undefined,
          nativeId: sessionId,
          localId: makeLocalId('song', provenance, sessionId),
        },
      });
      handedOff = true;
    } catch (error) {
      if (!signal.aborted) {
        notify.error(error instanceof BridgeError && error.code === 'PREVIEW_UNAVAILABLE'
          ? t('externalStreaming.previewUnavailable') : t('externalStreaming.playFailed'));
      }
    } finally {
      if (sessionId && !handedOff) void cancelBridgeTrack(connection, sessionId).catch(() => {});
      if (active.current === controller) {
        active.current = null;
        setPending(null);
      }
    }
  };

  return { enabled, pending, play, cancel };
}
