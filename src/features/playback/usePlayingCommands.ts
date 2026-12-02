import { useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useStore } from 'react-redux';

import { notify } from '@/components/toast';
import type { Song } from '@/domain/entities/Song';
import { autoplayTrace } from '@/features/diagnostics/autoplay';
import { getBackend } from '@/features/player/activeBackend';
import { usePlaybackSink } from '@/features/player/PlaybackSinkContext';
import { ownsPlayback } from '@/features/player/playbackSink';
import { selectAutoplayEnabled, selectExternalAutoplayEnabled, setPlaybackSpeedForProfile } from '@/features/settings/playback/state';
import { selectActiveServer } from '@/state/redux/selectors/serversSelectors';
import type { RootState } from '@/state/redux/store';
import type { PlaybackIntent, PlaybackSession } from './playbackSession';
import { createPlaybackStarters, startableCollection } from './playbackStarters';
import { recordingReference, type RecordingReference } from './recordingReference';
import type { QueueSegmentSource, SingleTrackContext } from './playingQueue';
import type { PlayableResource } from './playableResource';
import { backendRepeatMode, clampVolume, nextRepeatMode } from './playingPolicies';
import type { PlayingActionsType } from './playingTypes';
import { createQueueController } from './queueController';
import shuffleArray from './shuffleArray';
import { createSettlingSender } from './settlingSender';
import { createShuffleController } from './shuffleController';
import { clampSpeed, speedProfileFor } from './speedProfile';
import { createTransportController } from './transportController';
import { useLatestRef } from './useLatestRef';
import type { PlaybackEngine } from './usePlaybackEngine';
import type { PlaybackResources } from './usePlaybackResources';
import type { PlaybackServices } from './usePlaybackServices';

/** How long a volume drag rests before the jukebox is told where it ended. */
const JUKEBOX_GAIN_SETTLE_MS = 250;

/**
 * Everything the app can ask playback to do, as one stable command set.
 *
 * Each group of commands lives in its own controller, where its rules are
 * written down and tested; this binds them to the session and the player.
 * Controllers read the session when a command runs, not when it was built, so
 * a skip issued after the queue moved acts on the queue it moved to.
 */
export function usePlayingCommands(
  session: PlaybackSession,
  resources: PlaybackResources,
  services: PlaybackServices,
  engine: PlaybackEngine,
  playPending: (occurrenceId?: string) => void,
  cancelContinuation: PlayingActionsType['cancelContinuation'],
): Omit<PlayingActionsType, 'playRecording'> {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const store = useStore<RootState>();
  const { sink, subscribeOutputChange, sinkPause, sinkResume, sinkSeek, sinkSkipTo, jukeboxState } = usePlaybackSink();
  useEffect(() => subscribeOutputChange?.(session.invalidatePlaybackIntent), [session, subscribeOutputChange]);
  const sinkRef = useLatestRef(sink);
  const jukeboxPosition = useLatestRef(jukeboxState?.positionSeconds ?? 0);
  const { api, buildItem, toMediaItems, resolve, resolvePlayableSong } = resources;
  const { resetLastScrobbled, persistence } = services;
  const { loadQueueRef, scrobbleOutgoing, autoplay, retryConnection, clearConnectionRetry, checkpointPreview } = engine;

  const starters = useMemo(() => createPlaybackStarters({
    resetPosition: () => persistence.current.persistPosition(0, { force: true }),
    backend: getBackend,
    queue: session.queue,
    setQueue: session.setQueue,
    segments: session.segments,
    setSegments: session.setSegments,
    setActive: session.setActive,
    setShuffleMode: session.setShuffleMode,
    setOriginalQueue: session.setOriginalQueue,
    resolvePlayableSong: song => resolve.current(song),
    toMediaItems,
    bumpQueue: session.bumpQueue,
    loadQueue: (queue, startIndex, play) => {
      session.markQueueReplaced();
      clearConnectionRetry();
      if (queue[startIndex]?.song.contentKind !== 'preview') {
        if (!autoplay.hasRadio()) autoplay.clearRadio();
        if (!autoplay.hasSingle()) autoplay.clearSingle();
      }
      return loadQueueRef.current(queue, startIndex, play);
    },
    now: Date.now,
  }), [autoplay, clearConnectionRetry, loadQueueRef, resolve, session, toMediaItems, persistence]);

  const transport = useMemo(() => createTransportController({
    backend: getBackend,
    remoteOwnsPlayback: () => ownsPlayback(sinkRef.current),
    retryConnection,
    clearConnectionRetry,
    sink: { pause: sinkPause, resume: sinkResume, seek: sinkSeek, skipTo: sinkSkipTo },
    jukeboxPosition: () => jukeboxPosition.current,
    currentResource: session.currentResource,
    resourceAt: index => session.queue()[index],
    queueLength: () => session.queue().length,
    currentIndex: session.currentIndex,
    repeatMode: session.repeatMode,
    isPlaying: session.isPlaying,
    scrobbleOutgoing: listenedSeconds =>
      scrobbleOutgoing(session.currentResource()?.song ?? null, listenedSeconds),
    setActive: session.setActive,
    markNewListen: () => session.markNewListen(),
  }), [clearConnectionRetry, jukeboxPosition, retryConnection, scrobbleOutgoing, session, sinkPause, sinkRef, sinkResume, sinkSeek, sinkSkipTo]);

  const queue = useMemo(() => createQueueController({
    backend: getBackend,
    queue: session.queue,
    setQueue: session.setQueue,
    segments: session.segments,
    setSegments: session.setSegments,
    currentIndex: session.currentIndex,
    setCurrentIndex: session.setCurrentIndex,
    currentResource: session.currentResource,
    resolvePlayableSong,
    buildItem,
    bumpQueue: session.bumpQueue,
  }), [buildItem, resolvePlayableSong, session]);

  const shuffle = useMemo(() => createShuffleController({
    backend: getBackend,
    queue: session.queue,
    setQueue: session.setQueue,
    segments: session.segments,
    setSegments: session.setSegments,
    currentIndex: session.currentIndex,
    setCurrentIndex: session.setCurrentIndex,
    currentResource: session.currentResource,
    shuffleMode: session.shuffleMode,
    setShuffleMode: session.setShuffleMode,
    originalQueue: session.originalQueue,
    setOriginalQueue: session.setOriginalQueue,
    isPlaying: session.isPlaying,
    bumpQueue: session.bumpQueue,
    loadQueue: (resourcesToLoad, startIndex, play, seekToPosition) =>
      loadQueueRef.current(resourcesToLoad, startIndex, play, seekToPosition),
    injectSmartShuffleTracks: autoplay.injectSmartShuffleTracks,
  }), [autoplay, loadQueueRef, session]);

  const commitStart = useCallback((intent: PlaybackIntent, start: () => Promise<void>) =>
    session.commitPlaybackIntent(intent, getBackend().whenTransportSettles?.(), start), [session]);

  const startSingle = useCallback(async (
    seed: Song, intent: PlaybackIntent, selection: SingleTrackContext,
    start: (source?: QueueSegmentSource, reference?: RecordingReference) => Promise<void>,
  ) => {
    const contextId = `${selection}-${intent.generation}`;
    const trace = autoplayTrace(contextId);
    const settings = store.getState();
    trace('selection', { context: selection, title: seed.title.slice(0, 128), artist: seed.artist.name.slice(0, 128),
      origin: seed.provenance.origin, server: selectActiveServer(settings)?.type ?? 'none',
      sink: sinkRef.current.kind, autoplay: selectAutoplayEnabled(settings), externalAutoplay: selectExternalAutoplayEnabled(settings),
      recordingMbid: Boolean(seed.externalIds.mbid), artistMbid: Boolean(seed.artist.externalIds.mbid) });
    if (intent.signal.aborted) trace('not-started', { reason: 'stale-intent' });
    else if (!selectAutoplayEnabled(settings)) trace('not-started', { reason: 'autoplay-disabled' });
    return commitStart(intent, async () => {
      if (sinkRef.current.kind !== 'local') {
        trace('not-started', { reason: 'incompatible-sink' });
        return start();
      }
      autoplay.setSingleSeed(seed, contextId, intent.signal);
      await start({ kind: 'user', contextId, contextType: 'adhoc', selection }, recordingReference(seed, contextId, selection, 'ready'));
      autoplay.confirmSingle(contextId);
      if (!intent.signal.aborted) void autoplay.fillQueueIfLow();
    });
  }, [autoplay, commitStart, sinkRef, store]);

  const playSong = useCallback(async (song: Song, intent = session.beginPlaybackIntent(), selection: SingleTrackContext = 'single') => {
    if (song.contentKind === 'song') {
      await startSingle(song, intent, selection, (source, reference) => starters.playSong(song, intent.shouldPlay(), source, reference));
    } else await commitStart(intent, () => {
      if (song.contentKind === 'preview') checkpointPreview(song);
      return starters.playSong(song, intent.shouldPlay());
    });
  }, [checkpointPreview, commitStart, session, startSingle, starters]);

  const playSongs = useCallback<PlayingActionsType['playSongs']>(async (songs, options, intent = session.beginPlaybackIntent()) => {
    await commitStart(intent, () => starters.playSongs(songs, options, intent.shouldPlay()));
  }, [commitStart, session, starters]);

  const playExternalResource = useCallback((resource: PlayableResource, intent: PlaybackIntent, seed?: Song, selection: SingleTrackContext = 'single') => {
    const start = (source?: QueueSegmentSource, reference?: RecordingReference) => {
      if (sinkRef.current.kind !== 'local') throw new Error('External playback requires this device');
      return starters.playResource(resource.reference || !reference ? resource : { ...resource, reference }, intent.shouldPlay(), source);
    };
    return seed ? startSingle(seed, intent, selection, start) : commitStart(intent, start);
  }, [commitStart, sinkRef, startSingle, starters]);

  // The same tiered fill sources as Autoplay, so "Play Similar" gets acoustic
  // similarity where it is set up. The seed always plays first.
  const playSimilar = useCallback(async (song: Song, intent = session.beginPlaybackIntent()) => {
    const similar = await autoplay.relatedTo(song, 20, intent.signal);
    if (intent.signal.aborted) return;
    await playSongs([song, ...shuffleArray(similar.map(resource => resource.song))], { contextId: 'similar', selection: 'curated-mix' }, intent);
    if (similar.length && !intent.signal.aborted) notify.success(t('common.playingSimilar'));
  }, [autoplay, playSongs, session, t]);

  const startSongRadio = useCallback(async (song: Song) => {
    if (song.contentKind !== 'song' || song.provenance.origin !== 'server') return;
    if (ownsPlayback(sinkRef.current)) return playSimilar(song);
    const intent = session.beginPlaybackIntent();
    await commitStart(intent, () => {
      const contextId = `song-radio-${intent.generation}`;
      autoplay.setRadioSeed(song, contextId);
      return starters.playSongs([song], { contextId, selection: 'radio' }, intent.shouldPlay());
    });
  }, [autoplay, commitStart, playSimilar, session, sinkRef, starters]);

  const toggleRepeat = useCallback(() => {
    const next = nextRepeatMode(session.repeatMode());
    session.setRepeatMode(next);
    getBackend().setRepeatMode(backendRepeatMode(next));
  }, [session]);

  // While the server's speakers play, the phone plays nothing, so the volume
  // slider moved a silent player's volume and nothing anyone could hear. The
  // jukebox has a gain of its own, and that is where the slider goes then.
  const jukeboxGain = useMemo(() => createSettlingSender<number>(gain => {
    void api.jukebox?.setGain(gain).catch(() => {
      // Not worth a toast: the jukebox poll reports the gain it really has,
      // and the slider shows that.
    });
  }, JUKEBOX_GAIN_SETTLE_MS), [api]);
  useEffect(() => () => jukeboxGain.cancel(), [jukeboxGain]);

  const setVolume = useCallback((next: number) => {
    const volume = clampVolume(next);
    if (sinkRef.current.kind === 'jukebox') {
      jukeboxGain.push(volume);
      return;
    }
    session.setVolume(volume);
    getBackend().setVolume(volume);
  }, [jukeboxGain, session, sinkRef]);

  const setPlaybackSpeed = useCallback((speed: number) => {
    const clamped = clampSpeed(speed);
    session.setPlaybackSpeed(clamped);
    getBackend().setPlaybackSpeed(clamped);
    // Remembered against the kind of thing playing, so 1.5x for a podcast
    // does not follow the listener into the next song — and survives a relaunch.
    dispatch(setPlaybackSpeedForProfile({ profile: speedProfileFor(session.currentResource()?.song), speed: clamped }));
  }, [dispatch, session]);

  const resetQueue = useCallback(async () => {
    const intent = session.beginPlaybackIntent();
    const backend = getBackend();
    await scrobbleOutgoing(session.currentResource()?.song ?? null, Math.floor(backend.getProgress().position));
    await backend.whenTransportSettles?.();
    if (intent.signal.aborted) return;
    session.markQueueReplaced();
    autoplay.clearRadio();
    autoplay.clearSingle();
    resetLastScrobbled();
    session.clearListen();
    backend.pause();
    backend.clear();
    session.clearQueue();
    session.setRepeatMode('off');
    backend.setRepeatMode('off');
    session.bumpQueue();
  }, [autoplay, resetLastScrobbled, scrobbleOutgoing, session]);

  const getQueue = useCallback(() => session.queue().map(resource => resource.song), [session]);
  const getQueueReferences = useCallback(() => session.queue().map(resource => resource.reference), [session]);

  return useMemo<Omit<PlayingActionsType, 'playRecording'>>(() => ({
    beginPlaybackIntent: session.beginPlaybackIntent,
    pauseSong: () => { session.setPlayOnHandoff(false); return transport.pause(); },
    resumeSong: () => { session.setPlayOnHandoff(true); return transport.resume(); },
    seekSong: transport.seek,
    jumpBy: transport.jumpBy,
    skipTo: (index) => {
      if (index === session.currentIndex() || !session.queue()[index]) return Promise.resolve();
      return transport.skipTo(index, session.beginPlaybackIntent().signal);
    },
    skipToNext: async () => {
      if (session.currentIndex() + 1 >= session.queue().length && session.pendingQueue().length) {
        playPending();
        return;
      }
      if (!session.queue().length ||
        (session.currentIndex() + 1 >= session.queue().length && session.repeatMode() !== 'all')) return;
      return transport.skipToNext(session.beginPlaybackIntent().signal);
    },
    playPending,
    cancelContinuation,
    skipToPrevious: () => session.currentIndex() > 0
      ? transport.skipToPrevious(session.beginPlaybackIntent().signal) : Promise.resolve(),
    playSong,
    playExternalResource,
    playSongs,
    playSongInCollection: async (selectedSong, collection, shuffleOn = false, intent = session.beginPlaybackIntent()) => {
      await commitStart(intent, () => starters.playCollection(selectedSong, startableCollection(collection), shuffleOn, intent.shouldPlay()));
    },
    addCollectionToQueue: collection => starters.appendCollection(startableCollection(collection), false),
    shuffleCollectionToQueue: collection => starters.appendCollection(startableCollection(collection), true),
    moveTrack: (from, to) => {
      const count = session.queue().length;
      if (from >= count && to >= count) session.movePending(from - count, to - count);
      if (from < count && to < count) queue.moveTrack(from, to);
    },
    addToQueue: queue.addToQueue,
    playNext: queue.playNext,
    getQueue,
    getQueueReferences,
    getPendingQueue: session.pendingQueue,
    removePending: session.removePending,
    resetQueue,
    playSimilar,
    startSongRadio,
    cycleShuffleMode: shuffle.cycleShuffleMode,
    toggleRepeat,
    setPlaybackSpeed,
    setVolume,
  }), [cancelContinuation, commitStart, getQueue, getQueueReferences, playExternalResource, playPending, playSimilar, playSong, playSongs, queue, resetQueue, session, setPlaybackSpeed, setVolume, shuffle, startSongRadio, starters, toggleRepeat, transport]);
}
