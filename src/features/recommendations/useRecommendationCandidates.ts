import { useSelector } from 'react-redux';
import type { Song } from '@/domain/entities/Song';
import { artistCoverSubject, missingCover } from '@/domain/entities/Cover';
import { makeLocalId } from '@/domain/identity/LocalId';
import { integrationProvenance } from '@/domain/identity/Provenance';
import type { RecommendationCandidate } from '@/domain/playback/RecommendationCandidate';
import { log } from '@/features/diagnostics/log';
import { autoplayFailure, type AutoplayTrace } from '@/features/diagnostics/autoplay';
import { useServerReachable } from '@/features/connectivity/useServerReachable';
import { useCatalogStore } from '@/features/library/useCatalogStore';
import { matchRecommendedSong } from '@/features/library/localFirst';
import {
  ACOUSTIC_AFFINITY_SOURCE, ARTIST_AFFINITY_SOURCE, RECORDING_AFFINITY_SOURCE, RECORDING_AFFINITY_USE,
  readArtistAffinity, readRecordingAffinity, resolveRecordingAffinitySeed,
} from '@/providers/registry/recommendationSources';
import { useSimilarityService } from '@/providers/registry/similarityService';
import { useApi } from '@/providers/registry/useApi';
import { selectSourceUse } from '@/features/settings/sources/state';
import { selectActiveServerId } from '@/state/redux/selectors/serversSelectors';
import { rankRecommendations, recommendationFromSong, type RecommendationEntry } from './rankRecommendations';

const LIMIT = 16;
const DEADLINE = 9_000;
const EMPTY: RecommendationEntry[] = [];

function candidateSong(candidate: RecommendationCandidate): Song | null {
  const id = candidate.recordingIds.mbid;
  if (!id) return null;
  const origin = integrationProvenance(candidate.provider);
  const artistId = candidate.artistMbids?.[0] ?? '';
  const externalIds = artistId ? { mbid: artistId } : {};
  const artistCover = missingCover(artistCoverSubject(candidate.artist, externalIds));
  const release = candidate.artworkRelease;
  const cover = candidate.cover && candidate.cover.kind !== 'none' ? candidate.cover : missingCover(release
    ? { kind: 'album', title: candidate.album ?? '', artistName: candidate.artist, exact: true, ...release }
    : { kind: 'recording', mbid: id, artistName: candidate.artist, albumTitle: candidate.album });
  const releaseIdentity = candidate.releaseIdentity;
  return {
    localId: makeLocalId('song', origin, id), nativeId: id, provenance: origin, externalIds: candidate.recordingIds,
    title: candidate.title,
    artist: { localId: makeLocalId('artist', origin, artistId), nativeId: artistId, externalIds, name: candidate.artist, cover: artistCover },
    album: { localId: makeLocalId('album', origin, releaseIdentity?.mbid ?? ''), nativeId: releaseIdentity?.mbid ?? '',
      externalIds: releaseIdentity ?? {}, title: candidate.album ?? '', cover },
    cover, durationSeconds: candidate.durationSeconds ?? 0, contentKind: 'song', genres: [],
  };
}

async function collect(
  provider: string, signal: AbortSignal, request: (signal: AbortSignal) => Promise<RecommendationEntry[]>,
  trace?: AutoplayTrace, timeout = DEADLINE,
) {
  if (signal.aborted) return EMPTY;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const controller = new AbortController();
  let abort: (() => void) | undefined;
  const started = performance.now();
  const report = (outcome: ReturnType<typeof autoplayFailure>, reconciled = 0) => {
    const fields = { provider, ...outcome, reconciled, elapsedMs: Math.round(performance.now() - started) };
    if (trace) trace('provider-result', fields);
    else log.integration.info('discovery provider', fields);
  };
  try {
    const deadline = new Promise<null>(resolve => {
      abort = () => { resolve(null); controller.abort(); };
      timer = setTimeout(abort, timeout);
      signal.addEventListener('abort', abort, { once: true });
    });
    const rows = await Promise.race([request(controller.signal), deadline]);
    if (signal.aborted) {
      trace?.('provider-result', { provider, outcome: 'stale-response' });
      return EMPTY;
    }
    report({ outcome: rows ? (rows.length ? 'ready' : 'empty') : 'timeout' }, rows?.length);
    return rows ?? EMPTY;
  } catch (error) {
    if (!signal.aborted) report(autoplayFailure(error));
    return EMPTY;
  } finally {
    if (timer) clearTimeout(timer);
    if (abort) signal.removeEventListener('abort', abort);
  }
}

export function useRecommendationCandidates() {
  const api = useApi();
  const acoustic = useSimilarityService();
  const serverOnline = useServerReachable();
  const catalog = useCatalogStore();
  const serverId = useSelector(selectActiveServerId);
  const listenersLabs = useSelector(selectSourceUse(RECORDING_AFFINITY_USE));

  async function collectForSeed(
    seed: Song, signal: AbortSignal, useListeners: boolean, owned: Song | null, resolveSeed = false, useArtistRadio = false,
    trace?: AutoplayTrace,
  ) {
    const jobs: Promise<RecommendationEntry[]>[] = [];
    const addSongs = (provider: RecommendationCandidate['provider'], request: () => Promise<Song[]>) => {
      jobs.push(collect(provider, signal, async requestSignal => {
        const songs = await request();
        if (requestSignal.aborted) return [];
        trace?.('provider-candidates', { provider, returned: songs.length });
        return songs.slice(0, LIMIT).filter(song => song.contentKind === 'song' && song.provenance.origin === 'server')
          .map((song, rank) => recommendationFromSong(song, provider, rank));
      }, trace));
    };
    if (owned && serverOnline && owned.provenance.origin === 'server' &&
      owned.provenance.serverId === serverId && owned.contentKind === 'song') {
      addSongs('server', () => api.similar.getSimilarSongs(owned.nativeId));
      if (acoustic) addSongs(ACOUSTIC_AFFINITY_SOURCE, async () => {
        const ids = await acoustic.similarTrackIds({ seedItemIds: [owned.nativeId], excludeItemIds: [owned.nativeId], limit: LIMIT });
        return ids.flatMap(id => {
          const song = catalog.songByNativeId.get(id);
          return song ? [song] : [];
        });
      });
      else trace?.('provider-skipped', { provider: ACOUSTIC_AFFINITY_SOURCE, reason: 'not-configured' });
    } else trace?.('provider-skipped', { provider: 'local-affinity', reason: !owned || serverOnline ? 'no-library-seed' : 'server-unreachable' });
    const mapCandidates = (candidates: readonly RecommendationCandidate[]) => candidates.slice(0, LIMIT).flatMap(candidate => {
      const match = matchRecommendedSong(catalog.match, candidate);
      const song = match.song ?? candidateSong(candidate);
      return song ? [{ ...recommendationFromSong(song, candidate.provider, candidate.rank), candidate }] : [];
    });
    const knownMbid = seed.externalIds.mbid ?? owned?.externalIds.mbid;
    const artistSeed = owned?.artist.externalIds.mbid || !seed.artist.externalIds.mbid ? owned ?? seed : seed;
    const lookup = resolveSeed && !owned && seed.provenance.origin === 'integration';
    trace?.('discovery-settings', { listenersLabs, artistRadio: useArtistRadio, recordingMbid: Boolean(knownMbid),
      artistMbid: Boolean(artistSeed.artist.externalIds.mbid), owned: Boolean(owned), serverOnline });
    if (useListeners && listenersLabs && (knownMbid || lookup)) {
      jobs.push(collect(RECORDING_AFFINITY_SOURCE, signal, async requestSignal => {
        if (knownMbid) trace?.('recording-identity', { outcome: 'known' });
        const mbid = knownMbid ?? await resolveRecordingAffinitySeed(seed, requestSignal, trace);
        if (requestSignal.aborted) return [];
        if (!mbid) {
          trace?.('discovery-limited', { reason: 'identity-unresolved' });
          return [];
        }
        const rows = await readRecordingAffinity(mbid, requestSignal);
        if (requestSignal.aborted) return [];
        trace?.('provider-candidates', { provider: RECORDING_AFFINITY_SOURCE, returned: rows.length });
        return mapCandidates(rows);
      }, trace));
    } else trace?.('provider-skipped', { provider: RECORDING_AFFINITY_SOURCE,
      reason: !useListeners || !listenersLabs ? 'disabled' : 'missing-recording-mbid' });
    if (useListeners && !listenersLabs) trace?.('discovery-limited', { reason: 'source-disabled' });
    const candidates = (await Promise.all(jobs)).flat();
    const usable = useArtistRadio ? rankRecommendations(candidates, { exclude: [seed, ...(owned ? [owned] : [])], limit: 4 }).songs.length : 0;
    if (usable < 4 && useArtistRadio && !signal.aborted) {
      const fallback = await collect(ARTIST_AFFINITY_SOURCE, signal,
        async requestSignal => {
          let missingIdentity = false;
          const rows = await readArtistAffinity(artistSeed, requestSignal, (stage, fields) => {
            if (stage === 'discovery-limited' && fields?.reason === 'identity-unresolved') missingIdentity = true;
            trace?.(stage, fields);
          });
          if (requestSignal.aborted) return [];
          if (!missingIdentity) trace?.('provider-candidates', { provider: ARTIST_AFFINITY_SOURCE, returned: rows.length });
          return mapCandidates(rows);
        }, trace, 25_000);
      candidates.push(...fallback);
    } else trace?.('provider-skipped', { provider: ARTIST_AFFINITY_SOURCE, reason: useArtistRadio ? 'enough-candidates' : 'disabled' });
    return candidates;
  }

  return { collectForSeed, serverOnline, acousticAvailable: Boolean(acoustic), listenersLabs };
}
