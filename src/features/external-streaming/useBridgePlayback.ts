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
const MAX_RECENT_REJECTIONS = 64;

// Cooldown is per reason, keyed to the recording. A confirmed different
// recording is locked out long enough that neither an explicit replay nor an
// autoplay successor re-issues an identical Bridge request for it. "Nothing
// matched" locks out for less: a later attempt is a legitimate new question.
// Audio-unavailable, timeouts and transient upstream errors are never locked,
// because the recording identity itself was never disproven.
const COOLDOWN_MS = { incompatible: 120_000, unmatched: 45_000 } as const;
type RejectionKind = keyof typeof COOLDOWN_MS;

function rejectionKey(song: Song) {
  const mbid = song.externalIds?.mbid?.trim().toLowerCase();
  return mbid ? `recording:${mbid}` : song.localId;
}

// Reads the outcome the Bridge reported (code plus the optional H1 static
// reasons) and decides which recording-level cooldown, if any, it earns.
function rejectionKind(error: BridgeError): RejectionKind | null {
  if (error.code === 'INCOMPATIBLE_SOURCE' || error.diagnostics?.rejectedReasons?.includes('INCOMPATIBLE_SOURCE')) return 'incompatible';
  if (error.code === 'NO_MATCH') return 'unmatched';
  return null;
}

function bridgePlaybackMessage(error: unknown, hasSession: boolean) {
  if (error instanceof BridgeError) {
    switch (error.code) {
      case 'INCOMPATIBLE_SOURCE': return 'externalStreaming.incompatibleSource';
      case 'NO_MATCH': return 'externalStreaming.noMatch';
      case 'AUDIO_UNAVAILABLE': return 'externalStreaming.audioUnavailable';
      case 'PREVIEW_UNAVAILABLE': return 'externalStreaming.previewUnavailable';
      case 'UPSTREAM_AUTH_FAILED': return 'externalStreaming.sourceAuthenticationRequired';
      case 'UNAVAILABLE':
        if (!hasSession) return 'externalStreaming.fullTrackUnavailable';
        break;
    }
    if (error.retryablePreparation || error.code === 'TIMEOUT') return 'externalStreaming.sourceTemporarilyUnavailable';
  }
  return 'externalStreaming.playFailed';
}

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
  const rejected = useRef(new Map<string, { until: number; kind: RejectionKind }>());
  // Send POSTs in order. An earlier request reaching the bridge late would
  // otherwise supersede the most recent selection server-side.
  const lastStart = useRef<Promise<unknown>>(Promise.resolve());
  const enqueue = useCallback((create: () => Promise<string>) => {
    const request = lastStart.current.then(create);
    lastStart.current = request.catch(() => {});
    return request;
  }, []);

  const rememberRejection = useCallback((signature: string, kind: RejectionKind) => {
    const recent = rejected.current;
    recent.set(signature, { until: Date.now() + COOLDOWN_MS[kind], kind });
    if (recent.size > MAX_RECENT_REJECTIONS) {
      const oldest = recent.keys().next().value;
      if (oldest !== undefined) recent.delete(oldest);
    }
  }, []);

  const cancel = useCallback(() => {
    if (active.current && !active.current.signal.aborted) session.invalidatePlaybackIntent();
  }, [session]);

  useLayoutEffect(() => () => { cancel(); }, [activeServerId, cancel, connection, sink.kind, isSwitching]);
  useLayoutEffect(() => {
    const recent = rejected.current;
    return () => { recent.clear(); };
  }, [activeServerId, connection]);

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
    let attemptSignature: string | undefined;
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
      const signature = rejectionKey(song);
      attemptSignature = signature;
      if (!replay) {
        const prior = rejected.current.get(signature);
        if (prior && Date.now() < prior.until) {
          notify.error(prior.kind === 'incompatible'
            ? t('externalStreaming.incompatibleSourceCooldown')
            : t('externalStreaming.sourceTemporarilyUnavailable'));
          return;
        }
        rejected.current.delete(signature);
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
      // An incompatible recording (client evidence) throws here; the cooldown is
      // recorded once in the catch, by reason, so a ready-but-wrong source and a
      // Bridge that exhausted its own candidates are handled the same way.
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
        // A cancellation is not a rejection — never cooldown a recording because
        // the user moved on. Only a genuine wrong-recording / no-match verdict from
        // the Bridge (or our own source evidence) earns a recording-level lock.
        if (!replay && attemptSignature && error instanceof BridgeError) {
          const kind = rejectionKind(error);
          if (kind) rememberRejection(attemptSignature, kind);
        }
        notify.error(libraryStart ? t('common.playbackError') : t(bridgePlaybackMessage(error, !!sessionId)));
      }
    } finally {
      if (!handedOff) {
        if (mediaId) reporter.discard(mediaId);
        if (sessionId && connection) void cancelBridgeTrack(connection, sessionId).catch(() => {});
      }
      signal.removeEventListener('abort', clearPending);
      clearPending();
    }
  }, [session, catalog, resolveResource, offline, enabled, connection, enqueue, playSong, playExternalResource, readMode, confirmAmbiguous, reporter, rememberRejection, t]);

  return { pending, playRecording, cancel, prepareSuccessor, confirmAmbiguous, canPrepare: enabled && !offline };
}
