import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useSelector, useStore } from 'react-redux';

import { useBridgePlayback } from '@/features/external-streaming/useBridgePlayback';
import { createBridgePlaybackReporter } from '@/features/external-streaming/bridgePlaybackReporter';
import { selectActiveServerId } from '@/state/redux/selectors/serversSelectors';
import type { RootState } from '@/state/redux/store';
import { useCarPlayBrowseTree } from '@/features/player/useCarPlayBrowseTree';
import { usePlayerIsPlaying } from '@/features/player/usePlayerState';
import { getBackend } from '@/features/player/activeBackend';
import { useLatestRef } from './useLatestRef';
import { createBridgeContinuation } from '@/features/external-streaming/bridgeContinuation';
import { listenForBridgeRepeat } from '@/features/external-streaming/bridgeRepeat';
import { useBridgeConnection } from '@/features/external-streaming/useBridgeConnection';
import { selectAutoplayEnabled, selectExternalAutoplayEnabled } from '@/features/settings/playback/state';
import { selectListenBrainzScrobbleRoute } from '@/state/redux/selectors/scrobbleRoutingSelectors';
import type { BridgeListenBrainzMode } from '@/providers/integration/externalStreaming/client';
import { createPlaybackSession } from './playbackSession';
import type { PlayingActionsType, PlayingStateType } from './playingTypes';
import { PlayingProgressContext, PlayingProgressProvider } from './PlayingProgressProvider';
import { usePlaybackEngine } from './usePlaybackEngine';
import { usePlaybackPersistenceSync } from './usePlaybackPersistenceSync';
import { usePlaybackResources } from './usePlaybackResources';
import { usePlaybackServices } from './usePlaybackServices';
import { usePlayerSetup } from './usePlayerSetup';
import { usePlayingCommands } from './usePlayingCommands';
import { useRestorePersistedQueue } from './useRestorePersistedQueue';

const PlayingStateContext = createContext<PlayingStateType | undefined>(undefined);
const PlayingActionsContext = createContext<PlayingActionsType | undefined>(undefined);
const BridgePlaybackContext = createContext<ReturnType<typeof useBridgePlayback> | undefined>(undefined);
// Split from the state: the queue version bumps on every queue edit, far more
// often than the player, the mini bar or the controls need to redraw. Only the
// queue list reads it.
const PlayingQueueVersionContext = createContext<number>(0);

export const usePlayingState = () => {
  const ctx = useContext(PlayingStateContext);
  if (!ctx) throw new Error('usePlayingState must be used within PlayingProvider');
  return ctx;
};

export const usePlayingActions = () => {
  const ctx = useContext(PlayingActionsContext);
  if (!ctx) throw new Error('usePlayingActions must be used within PlayingProvider');
  return ctx;
};

/** State and actions together. Render-sensitive components should take only the half they need. */
export const usePlaying = (): PlayingStateType & PlayingActionsType => {
  const state = usePlayingState();
  const actions = usePlayingActions();
  return useMemo(() => ({ ...state, ...actions }), [state, actions]);
};

export const usePlayingProgress = () => useContext(PlayingProgressContext);
export const usePlayingQueueVersion = () => useContext(PlayingQueueVersionContext);
export const useBridgePlaybackControls = () => useContext(BridgePlaybackContext);

/**
 * Playback for the whole app.
 *
 * The facts — queue, pointer, modes — live in one playback session; the
 * engine hook reacts to the player, the commands hook acts on it, and the
 * rest keep persistence and settings in step. This component only wires them
 * together and publishes the result as three contexts, so a consumer
 * re-renders for the half it reads: the command set is stable, state changes
 * with the track, and the queue version with every edit.
 */
export const PlayingProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [session] = useState(createPlaybackSession);
  const store = useStore<RootState>();
  const activeServerId = useSelector(selectActiveServerId);
  useEffect(() => {
    let server = selectActiveServerId(store.getState());
    return store.subscribe(() => {
      const next = selectActiveServerId(store.getState());
      if (next === server) return;
      server = next;
      session.invalidatePlaybackIntent();
    });
  }, [session, store]);
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const isPlaying = usePlayerIsPlaying();

  const continuationRef = React.useRef<ReturnType<typeof createBridgeContinuation> | null>(null);
  usePlayerSetup(() => continuationRef.current?.reconcileAfterResume?.());
  const bridgeConfigured = useBridgeConnection() !== null;
  const resources = usePlaybackResources(bridgeConfigured);
  useCarPlayBrowseTree(resources.resolvePlayableSong);
  const services = usePlaybackServices();
  const externalAutoplay = useSelector(selectExternalAutoplayEnabled);
  const autoplay = useSelector(selectAutoplayEnabled);
  const recoverBridgeEnd = React.useCallback((mediaId: string) => continuationRef.current?.recoverEnd(mediaId) ?? false, []);
  const engine = usePlaybackEngine(session, resources, services, resources.externalEligible, recoverBridgeEnd);
  const { connectionInterrupted } = engine;
  useRestorePersistedQueue(session, resources.resolve, engine.loadQueueRef);
  usePlaybackPersistenceSync({ session, snapshot, isPlaying, services, scrobbleOutgoing: engine.scrobbleOutgoing });
  const playPending = React.useCallback((occurrenceId?: string) => {
    if (continuationRef.current) continuationRef.current.advance(occurrenceId);
    else if (occurrenceId) session.setPendingUnavailable(occurrenceId);
    else session.setContinuationStatus({ state: 'unavailable' });
  }, [session]);
  const cancelContinuation = React.useCallback(() => continuationRef.current?.cancel(), []);
  const commands = usePlayingCommands(session, resources, services, engine, playPending, cancelContinuation);
  const [bridgeReporter] = useState(() => createBridgePlaybackReporter());
  useEffect(() => {
    const backend = getBackend();
    const removeListener = backend.addListener(event => {
      if (event.type === 'bridgePlaybackSample') bridgeReporter.observe(event);
      if (event.type === 'queueChange') bridgeReporter.reconcileQueue(backend.getQueue());
    });
    const leaseTimer = setInterval(() => {
      const mediaId = backend.getActiveMediaItem()?.mediaId;
      if (mediaId) void bridgeReporter.maintainActive(mediaId);
    }, 5 * 60_000);
    return () => { removeListener(); clearInterval(leaseTimer); };
  }, [bridgeReporter]);
  const readBridgeMode = React.useCallback<() => BridgeListenBrainzMode>(() => {
    if (selectActiveServerId(store.getState()) !== activeServerId) return 'disabled';
    const route = selectListenBrainzScrobbleRoute(store.getState());
    return route === 'through-server' ? 'server' : route;
  }, [activeServerId, store]);
  const bridge = useBridgePlayback(activeServerId, session, commands, bridgeReporter, resources.resolvePlayableSong, readBridgeMode);
  const { playRecording, canPrepare, prepareSuccessor, confirmAmbiguous } = bridge;
  const { loadQueueRef } = engine;
  useEffect(() => listenForBridgeRepeat(
    getBackend(), session, (song, replace) => playRecording(song, undefined, replace),
    (queue, index, play) => loadQueueRef.current(queue, index, play),
  ), [loadQueueRef, playRecording, session]);
  const { buildItem, resolveRecommendationLocal } = resources;
  const resolveLocal = useLatestRef(resolveRecommendationLocal);
  const autoplayCoordinator = engine.autoplay;
  useEffect(() => {
    if (!externalAutoplay || !autoplay) {
      continuationRef.current?.disable();
      session.dropPending();
    }
  }, [autoplay, externalAutoplay, session]);
  useEffect(() => {
    if (!bridgeConfigured || !canPrepare) return;
    const backend = getBackend();
    const continuation = createBridgeContinuation({
      session, backend, prepare: prepareSuccessor, confirmAmbiguous, buildItem, resolveLocal: song => resolveLocal.current(song),
      reporter: bridgeReporter, enabled: () => selectAutoplayEnabled(store.getState()) && selectExternalAutoplayEnabled(store.getState()),
      refill: autoplayCoordinator.fillQueueIfLow,
    });
    continuationRef.current = continuation;
    const removeListener = backend.addListener(continuation.observe);
    return () => {
      continuationRef.current = null;
      removeListener();
      continuation.dispose();
    };
  }, [autoplayCoordinator, bridgeConfigured, bridgeReporter, buildItem, canPrepare, prepareSuccessor, confirmAmbiguous,
    resolveLocal, session, store]);
  const actions = useMemo(() => ({ ...commands, playRecording }), [commands, playRecording]);

  const { currentSong, currentIndex, isBuffering, repeatMode, shuffleMode, playbackSpeed, volume, queueVersion, discoveryStatus, continuationStatus } = snapshot;
  const state = useMemo<PlayingStateType>(() => ({
    currentSong,
    isPlaying,
    isBuffering,
    connectionInterrupted,
    currentIndex,
    repeatOn: repeatMode !== 'off',
    repeatMode,
    shuffleMode,
    playbackSpeed,
    volume,
    discoveryStatus,
    continuationStatus,
  }), [currentSong, isPlaying, isBuffering, connectionInterrupted, currentIndex, repeatMode, shuffleMode, playbackSpeed, volume, discoveryStatus, continuationStatus]);

  return (
    <PlayingActionsContext.Provider value={actions}>
      <PlayingStateContext.Provider value={state}>
        <PlayingQueueVersionContext.Provider value={queueVersion}>
          <PlayingProgressProvider durationSeconds={currentSong?.durationSeconds}>
            <BridgePlaybackContext.Provider value={bridge}>
              {children}
            </BridgePlaybackContext.Provider>
          </PlayingProgressProvider>
        </PlayingQueueVersionContext.Provider>
      </PlayingStateContext.Provider>
    </PlayingActionsContext.Provider>
  );
};
