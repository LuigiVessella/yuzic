import { useCallback } from 'react';
import { useSelector } from 'react-redux';

import type { Song } from '@/domain/entities/Song';
import { normalizeName } from '@/domain/identity/matching';
import type { ListenerModel } from '@/features/listening/listenerModel';
import { reportRecommendation } from '@/features/diagnostics/recommendations';
import { useIsOffline } from '@/features/connectivity/useIsOffline';
import { localSong, matchRecommendedSong } from '@/features/library/localFirst';
import { useCatalogStore } from '@/features/library/useCatalogStore';
import { rankRecommendations, recommendationFromSong } from '@/features/recommendations/rankRecommendations';
import { useRecommendationCandidates } from '@/features/recommendations/useRecommendationCandidates';
import { selectSourceUse } from '@/features/settings/sources/state';
import { readRecordingAffinity, RECORDING_AFFINITY_SOURCE, RECORDING_AFFINITY_USE } from '@/providers/registry/recommendationSources';
import { hasReissuableUrl } from '@/domain/playback/ContentKind';
import { useDownloadActions } from '@/features/offline/DownloadContext';
import { mediaHeadersForSong } from '@/features/player/mediaHeaders';
import type { MediaItem } from '@/features/player/mediaItem';
import { selectExternalAutoplayEnabled, selectPreferredCodec } from '@/features/settings/playback/state';
import type { AutoplayTrace } from '@/features/diagnostics/autoplay';
import { useQueueFillProviders } from '@/providers/registry/queueFillProviders';
import { useApi } from '@/providers/registry/useApi';
import { selectActiveServer } from '@/state/redux/selectors/serversSelectors';
import { buildTrackItem } from './buildTrackItem';
import { playableCodec, playableQuality } from './playableFormat';
import type { PlayableResource } from './playableResource';
import { useLatestRef } from './useLatestRef';
import { useStreamQuality } from './useStreamQuality';

export type PlaybackResources = ReturnType<typeof usePlaybackResources>;

/**
 * Turning songs into something the player can open: a stream or local file
 * per song, a media item per resource, and the sources Autoplay draws on.
 * Each reads the user's settings at the moment it is called, never the ones
 * in force when a queue was built.
 */
export function usePlaybackResources(bridgeConfigured: boolean) {
  const api = useApi();
  const { getLocalPath } = useDownloadActions();
  const streamQuality = useLatestRef(useStreamQuality());
  const preferredCodec = useLatestRef(useSelector(selectPreferredCodec));
  // The active server's credentials become the request headers a protected
  // server needs on both the stream and the artwork fetch.
  const activeServer = useLatestRef(useSelector(selectActiveServer));
  const queueFillProviders = useLatestRef(useQueueFillProviders(api));
  const radioLabsEnabled = useSelector(selectSourceUse(RECORDING_AFFINITY_USE));
  const offline = useIsOffline();
  const catalog = useCatalogStore();

  const radioCandidates = useLatestRef(useCallback(async (seed: Song, signal?: AbortSignal) => {
    if (!radioLabsEnabled || offline) {
      reportRecommendation(RECORDING_AFFINITY_SOURCE, 'song-radio', radioLabsEnabled ? 'unavailable' : 'disabled');
      return [];
    }
    if (!seed.externalIds.mbid) {
      reportRecommendation(RECORDING_AFFINITY_SOURCE, 'song-radio', 'missing-mbid');
      return [];
    }
    try {
      const candidates = await readRecordingAffinity(seed.externalIds.mbid, signal);
      if (signal?.aborted) return [];
      const index = catalog.match;
      const matches = candidates.map(candidate => matchRecommendedSong(index, candidate));
      const ambiguous = matches.filter(match => match.ambiguous).length;
      if (ambiguous) reportRecommendation(RECORDING_AFFINITY_SOURCE, 'song-radio', 'ambiguous-match', ambiguous);
      const songs = matches.flatMap(match => match.song ? [match.song] : []);
      if (candidates.length && !songs.length) reportRecommendation(RECORDING_AFFINITY_SOURCE, 'song-radio', 'no-playable-candidates');
      return songs;
    } catch {
      // The adapter reports the error category. Server similarity remains usable.
      return [];
    }
  }, [catalog, offline, radioLabsEnabled]));

  /**
   * Every resource→media item crossing goes through here, so headers are
   * attached in one place whichever path — play, queue add, autoplay fill,
   * restore — built the queue. Unprotected servers get a plain item.
   */
  const buildItem = useCallback(
    (resource: PlayableResource): MediaItem =>
      buildTrackItem(resource, mediaHeadersForSong(activeServer.current, resource)),
    [activeServer]
  );
  const toMediaItems = useCallback(
    (resources: PlayableResource[]): MediaItem[] => resources.map(buildItem),
    [buildItem]
  );

  /**
   * Builds the stream URL for a song at the point of playing, never earlier.
   *
   * A local download takes priority and needs no URL at all. Otherwise the
   * real, credentialled URL is built from `streamId ?? nativeId` with the
   * user's current quality and codec. `null` means the server could not build
   * one right now; callers drop the track rather than queue something
   * unplayable.
   */
  const resolvePlayableSong = useCallback((song: Song): PlayableResource | null => {
    const localPath = getLocalPath(song.localId);
    if (localPath) return { song, streamUrl: localPath, filePath: localPath };
    // A preview clip is issued once and cannot be rebuilt, so `streamId`
    // carries the literal playable URL. Everything else is built fresh every
    // time rather than trusted from whatever was queued — that staleness is
    // exactly what made a restored queue play nothing.
    if (!hasReissuableUrl(song.contentKind)) {
      return song.streamId ? { song, streamUrl: song.streamId } : null;
    }
    // Catalogue recording ids cannot be sent to the active music server.
    if (song.provenance.origin !== 'server') return null;
    // "Original" serves the untouched file, which the device may not be able
    // to decode at all; `playableQuality` transcodes those rather than fail.
    const quality = playableQuality({ mimeType: song.audio?.mimeType }, streamQuality.current);
    // The codec gets the same treatment as the quality above: asked for, then
    // held to what this platform can actually decode.
    const url = api.songs.buildStreamUrl(
      song.streamId ?? song.nativeId,
      quality,
      playableCodec(preferredCodec.current),
    );
    return url ? { song, streamUrl: url } : null;
  }, [api, getLocalPath, preferredCodec, streamQuality]);
  const resolve = useLatestRef(resolvePlayableSong);
  const resolveRecommendationLocal = useCallback((song: Song) => {
    const owned = song.provenance.origin === 'server' && song.contentKind === 'song' ? song
      : localSong(catalog.match, song, candidate => !!getLocalPath(candidate.localId));
    const resource = owned ? resolvePlayableSong(owned) : null;
    return resource && (!offline || resource.filePath) ? resource : null;
  }, [catalog, getLocalPath, offline, resolvePlayableSong]);
  const { collectForSeed, serverOnline } = useRecommendationCandidates();
  const externalAutoplay = useSelector(selectExternalAutoplayEnabled);
  const externalEligible = externalAutoplay && bridgeConfigured && !offline;
  const singleCandidates = useLatestRef(async (seed: Song, signal: AbortSignal, model: ListenerModel, recent: Song[], exclude: Song[], trace: AutoplayTrace) => {
    const owned = seed.provenance.origin === 'server' ? seed : localSong(catalog.match, seed, song => !!getLocalPath(song.localId));
    trace('seed-availability', { owned: Boolean(owned), offline, externalAutoplay, listenerInformed: model.informed });
    if (offline) trace('provider-skipped', { reason: 'server-unreachable' });
    const entries = offline ? [] : await collectForSeed(seed, signal, true, owned, true, externalEligible, trace);
    const recentLibrary = [...recent].reverse().find(song => song.provenance.origin === 'server' && song.contentKind === 'song' &&
      normalizeName(song.artist.name) === normalizeName(seed.artist.name) && song.localId !== owned?.localId);
    if (entries.length < 8 && !offline && !signal.aborted && recentLibrary) {
      entries.push(...await collectForSeed(recentLibrary, signal, false, recentLibrary, false, false, trace));
    }
    if (signal.aborted) return [];
    const ready = entries.filter(({ song }) => song.provenance.origin === 'server' &&
      (getLocalPath(song.localId) || (serverOnline && resolvePlayableSong(song))));
    const providerOwned = ready.length;
    if (ready.length < 4) {
      // The fallback keeps a musical connection even when affinity providers
      // go offline or return no usable recordings.
      const anchor = owned ?? seed;
      const artist = normalizeName(anchor.artist.name);
      const genres = new Set((anchor.genres ?? []).map(normalizeName));
      for (const song of catalog.songs.values()) {
        if (song.provenance.origin !== 'server' || song.contentKind !== 'song' || song.localId === anchor.localId) continue;
        if (normalizeName(song.artist.name) !== artist && !song.genres.some(genre => genres.has(normalizeName(genre)))) continue;
        if (!getLocalPath(song.localId) && (offline || !serverOnline || !resolvePlayableSong(song))) continue;
        ready.push(recommendationFromSong(song, 'server', 16 + ready.length));
        if (ready.length === 24) break;
      }
    }
    // An external suggestion is offered on its text identity, not on a recording
    // MBID: the Bridge matches by title/artist/version/duration and the queue shows
    // it as pending audio until prepared. Requiring an MBID here would block a
    // legitimate recommendation (e.g. a Deezer-derived match) that the Bridge can
    // still resolve, while the unverified source is never credited with one (§8).
    const catalogue = entries.filter(({ song }) => song.provenance.origin === 'integration' && song.contentKind === 'song');
    const eligible = externalEligible ? [...ready, ...catalogue] : ready;
    const { songs, duplicates } = rankRecommendations(eligible, { model, exclude, limit: 16, diversify: true });
    const local = songs.filter(song => song.provenance.origin === 'server').length;
    trace('discovery-ranked', {
      catalogueFallback: ready.length - providerOwned, duplicates,
      localUnavailable: entries.filter(({ song }) => song.provenance.origin === 'server').length - providerOwned,
      externalDisabled: externalEligible ? 0 : catalogue.length,
      rankedOut: eligible.length - songs.length - duplicates, local, external: songs.length - local,
    });
    return songs;
  });

  return {
    api, buildItem, toMediaItems, resolvePlayableSong, resolve, queueFillProviders,
    radioCandidates, singleCandidates, resolveRecommendationLocal, externalEligible,
  };
}
