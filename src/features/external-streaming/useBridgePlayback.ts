import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { notify } from '@/components/toast';
import type { Song } from '@/domain/entities/Song';
import type { LocalId } from '@/domain/identity/LocalId';
import { useIsOffline } from '@/features/connectivity/useIsOffline';
import { localSong, localSongByRecordingId } from '@/features/library/localFirst';
import { useCatalogStore } from '@/features/library/useCatalogStore';
import { autoplayTrace } from '@/features/diagnostics/autoplay';
import type { PlaybackIntent, PlaybackSession } from '@/features/playback/playbackSession';
import type { PlayableResource } from '@/features/playback/playableResource';
import { recordingReference } from '@/features/playback/recordingReference';
import type { PlayingActionsType, RecordingToPlay } from '@/features/playback/playingTypes';
import { usePlaybackSink } from '@/features/player/PlaybackSinkContext';
import { BridgeError, cancelBridgeTrack, type BridgeListenBrainzMode } from '@/providers/integration/externalStreaming/client';
import { useBridgeConnection } from './useBridgeConnection';
import type { BridgePlaybackReporter } from './bridgePlaybackReporter';

import { prepareBridgeRecording } from './prepareBridgeRecording';
import { requireBridgeCompatibility } from './bridgeSourceEvidence';

const historyOnly = (): BridgeListenBrainzMode => 'disabled';

export function useBridgePlayback(
  activeServerId: string | null | undefined,
  session: PlaybackSession,
  { playSong, playExternalResource }: Pick<PlayingActionsType, 'playSong' | 'playExternalResource'>,
  reporter: BridgePlaybackReporter,
  resolveResource: (song: Song) => PlayableResource | null,
  readMode: () => BridgeListenBrainzMode = historyOnly,
) {
  const { t } = useTranslation();
  const connection = useBridgeConnection();
  const offline = useIsOffline();
  const { sink, isSwitching } = usePlaybackSink();
  const catalog = useCatalogStore();
  const [pending, setPending] = useState<{ key: string; title?: string; progress: number | null } | null>(null);
  const active = useRef<PlaybackIntent | null>(null);
  // Send POSTs in order. An earlier request reaching the bridge late would
  // otherwise supersede the most recent selection server-side.
  const lastStart = useRef<Promise<unknown>>(Promise.resolve());
  const enqueue = useCallback((create: () => Promise<string>) => {
    const request = lastStart.current.then(create);
    lastStart.current = request.catch(() => {});
    return request;
  }, []);

  const cancel = useCallback(() => {
    if (active.current && !active.current.signal.aborted) session.invalidatePlaybackIntent();
  }, [session]);

  useLayoutEffect(() => () => { cancel(); }, [activeServerId, cancel, connection, sink.kind, isSwitching]);

  const enabled = !!connection && sink.kind === 'local' && !isSwitching;
  const confirmAmbiguous = useCallback((signal: AbortSignal) => new Promise<boolean>(resolve => {
    const finish = (allowed: boolean) => {
      signal.removeEventListener('abort', cancelChoice);
      resolve(allowed);
    };
    const cancelChoice = () => finish(false);
    if (signal.aborted) { cancelChoice(); return; }
    signal.addEventListener('abort', cancelChoice, { once: true });
    Alert.alert(t('externalStreaming.uncertainSource'), t('externalStreaming.uncertainSourceBody'), [
      { text: t('common.cancel'), style: 'cancel', onPress: cancelChoice },
      { text: t('externalStreaming.playAnyway'), onPress: () => finish(true) },
    ], { cancelable: true, onDismiss: cancelChoice });
  }), [t]);

  const prepareSuccessor = useCallback(async (song: Song, signal: AbortSignal) => {
    if (!enabled || !connection || offline) throw new BridgeError('UNAVAILABLE');
    // The selected recording is unverified. An automatic listen uses history
    // only until the hub and client share a policy for verified submissions.
    const listenMode = () => readMode() === 'direct' ? 'direct' : 'disabled';
    const prepared = await prepareBridgeRecording(song, connection, signal, enqueue, () => {}, {
      activationMode: 'explicit', listenBrainzMode: listenMode(),
    });
    return { ...prepared, connection, listenMode };
  }, [connection, enabled, enqueue, offline, readMode]);

  const playRecording = useCallback(async (recording: RecordingToPlay, selection?: import('@/features/playback/playingQueue').SingleTrackContext,
    replay?: (resource: PlayableResource, intent: PlaybackIntent) => Promise<boolean>) => {
    const intent = session.beginPlaybackIntent();
    const { signal } = intent;
    const key = 'loadSong' in recording ? recording.key : recording.localId;
    active.current = intent;
    if ('loadSong' in recording) setPending({ key, progress: null });
    const clearPending = () => {
      if (active.current === intent) {
        active.current = null;
        setPending(null);
      }
    };
    signal.addEventListener('abort', clearPending, { once: true });
    let sessionId: string | undefined;
    let mediaId: LocalId | undefined;
    let handedOff = false;
    let libraryStart = false;
    const isDownloaded = (song: Song) => !!resolveResource(song)?.filePath;
    const playLibraryCopy = async (owned: Song | null) => {
      if (!owned) return false;
      const resource = resolveResource(owned);
      if (!resource || (offline && !resource.filePath)) return false;
      libraryStart = true;
      if (selection) await playSong(owned, intent, selection);
      else await playSong(owned, intent);
      return true;
    };
    try {
      if (!replay && 'loadSong' in recording && recording.recordingIds) {
        const match = localSongByRecordingId(catalog.match, recording.recordingIds, isDownloaded);
        if (match && await playLibraryCopy(match)) return;
      }
      if (signal.aborted) return;
      const song = 'loadSong' in recording ? await recording.loadSong() : recording;
      if (signal.aborted) return;
      if (!song) throw new BridgeError('UNAVAILABLE');
      const owned = song.provenance.origin === 'server' && song.contentKind === 'song'
        ? song : song.contentKind !== 'externalStream' ? localSong(catalog.match, song, isDownloaded) : null;
      if (!replay && owned && await playLibraryCopy(owned)) return;
      if (signal.aborted) return;
      if (offline || !enabled || !connection || song.provenance.origin !== 'integration' ||
        song.contentKind === 'externalStream' || !song.title.trim() || !song.artist.name.trim()) {
        throw new BridgeError('UNAVAILABLE');
      }
      setPending({ key, title: song.title, progress: null });
      const listenMode: () => BridgeListenBrainzMode =
        replay ? () => readMode() === 'direct' ? 'direct' : 'disabled' : readMode;
      const prepared = await prepareBridgeRecording(song, connection, signal, enqueue, progress => {
        if (active.current === intent) setPending({ key, title: song.title, progress });
      }, { listenBrainzMode: listenMode() });
      sessionId = prepared.sessionId;
      if (signal.aborted) return;
      const compatible = prepared.compatibility.outcome === 'compatible';
      if (prepared.compatibility.outcome === 'ambiguous' && (replay || !await confirmAmbiguous(signal) || signal.aborted)) return;
      requireBridgeCompatibility(prepared.compatibility, true);
      mediaId = prepared.resource.song.localId;
      const trace = autoplayTrace(replay ? 'bridge-repeat' : 'bridge-direct', prepared.occurrenceId);
      reporter.register(mediaId, connection, sessionId, prepared.resource.song.durationSeconds, compatible ? listenMode : null,
        undefined, trace, { occurrenceId: prepared.occurrenceId, queueOccurrenceId: compatible ? prepared.occurrenceId : undefined });
      const resource = compatible ? { ...prepared.resource, reference: recordingReference(song, prepared.occurrenceId, selection ?? 'single', 'ready') }
        : prepared.resource;
      handedOff = replay ? await replay(resource, intent) : await playExternalResource(resource, intent, compatible ? song : undefined, selection);
      if (handedOff) reporter.commit(mediaId);
    } catch (error) {
      if (!signal.aborted) {
        notify.error(libraryStart ? t('common.playbackError') : error instanceof BridgeError && error.code === 'INCOMPATIBLE_SOURCE'
          ? t('externalStreaming.incompatibleSource') : error instanceof BridgeError && error.code === 'PREVIEW_UNAVAILABLE'
          ? t('externalStreaming.previewUnavailable')
          : t(error instanceof BridgeError && error.code === 'UNAVAILABLE' && !sessionId
            ? 'externalStreaming.fullTrackUnavailable' : 'externalStreaming.playFailed'));
      }
    } finally {
      if (!handedOff) {
        if (mediaId) reporter.discard(mediaId);
        if (sessionId && connection) void cancelBridgeTrack(connection, sessionId).catch(() => {});
      }
      signal.removeEventListener('abort', clearPending);
      clearPending();
    }
  }, [session, catalog, resolveResource, offline, enabled, connection, enqueue, playSong, playExternalResource, readMode, confirmAmbiguous, reporter, t]);

  return { pending, playRecording, cancel, prepareSuccessor, confirmAmbiguous, canPrepare: enabled && !offline };
}
