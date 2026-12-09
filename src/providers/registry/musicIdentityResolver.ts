import type { Song } from '@/domain/entities/Song';
import { normalizeName } from '@/domain/identity/matching';
import { songIdentity } from '@/domain/identity/musicIdentity';
import { lookupListenBrainzMetadata } from '@/providers/integration/listenbrainz/metadata';
import { mmkv } from '@/state/mmkvStorage';
import { currentMusicbrainzClient } from './musicbrainz';
import { corroborateArtistSeed, corroborateRecordingSeed } from '@/providers/integration/musicbrainz/recordingSeed';
import type { AutoplayTrace } from '@/features/diagnostics/autoplay';
import store from '@/state/redux/store';
import { getCredentials } from '@/state/credentialCache';
import { listenBrainzCredentialScope } from '@/state/redux/selectors/listenbrainzSelectors';

type ResolvedMusicIdentity = {
  recordingMbid?: string;
  artistMbid?: string;
  confidence: 'existing' | 'musicbrainz' | 'listenbrainz';
};
type IdentityKind = 'artist' | 'recording';
type PublicEvidence = { value: ResolvedMusicIdentity | null; ambiguous?: IdentityKind[] };

const TTL_MS = 30 * 24 * 60 * 60 * 1000;

function cacheKey(song: Song) {
  return 'music-identity:v2:' + JSON.stringify([
    song.localId, normalizeName(song.title), normalizeName(song.artist.name), normalizeName(song.album.title),
    song.durationSeconds, song.externalIds.mbid, song.artist.externalIds.mbid,
  ]);
}

function readCache(key: string): PublicEvidence | null {
  const raw = mmkv.getString(key);
  if (!raw) return null;
  try {
    const entry = JSON.parse(raw) as PublicEvidence & { expiresAt: number };
    if (entry.expiresAt > Date.now() && entry.value?.confidence === 'musicbrainz') return entry;
  } catch {
    // Drop unreadable cache entries and resolve again.
  }
  mmkv.remove(key);
  return null;
}

function configuredListenBrainz() {
  const state = store.getState();
  const serverId = state.servers.activeServerId;
  if (!serverId) return undefined;
  const entry = state.listenbrainz.byServer[serverId];
  if (!entry?.isAuthenticated || !entry.metadataLookupEnabled || !entry.username) return undefined;
  const { token } = getCredentials(listenBrainzCredentialScope(serverId));
  return token ? { serverId, username: entry.username, token } : undefined;
}

async function publicIdentity(song: Song, signal: AbortSignal, trace?: AutoplayTrace): Promise<PublicEvidence> {
  const key = cacheKey(song);
  const cached = readCache(key);
  if (cached) {
    trace?.('identity-resolver', { source: 'cache', recording: Boolean(cached.value?.recordingMbid), artist: Boolean(cached.value?.artistMbid) });
    return cached;
  }
  try {
    const result = await currentMusicbrainzClient().searchRecordingCredit(song.title, song.artist.name, signal);
    if (signal.aborted) return { value: null };
    const recording = song.externalIds.mbid?.toLowerCase();
    const artist = song.artist.externalIds.mbid?.toLowerCase();
    const rows = result.rows.filter(row =>
      (!recording || row.id.toLowerCase() === recording) &&
      (!artist || row['artist-credit']?.[0]?.artist.id?.toLowerCase() === artist),
    );
    const recordings = { rows, complete: result.complete };
    const ambiguous: IdentityKind[] = [];
    const recordingId = corroborateRecordingSeed(songIdentity(song), recordings, reason => {
      if (reason === 'ambiguous') ambiguous.push('recording');
    });
    const artistMatch = corroborateArtistSeed(song.title, song.artist.name, recordings);
    if (artistMatch.outcome === 'ambiguous') ambiguous.push('artist');
    const artistMbid = artistMatch.outcome === 'resolved' ? artistMatch.id : undefined;
    if (recordingId || artistMbid) {
      const value = { recordingMbid: recordingId ?? undefined, artistMbid, confidence: 'musicbrainz' as const };
      const evidence = { value, ambiguous };
      mmkv.set(key, JSON.stringify({ expiresAt: Date.now() + TTL_MS, ...evidence }));
      trace?.('identity-resolver', { source: 'musicbrainz', recording: Boolean(recordingId), artist: Boolean(artistMbid) });
      return evidence;
    }
    return { value: null, ambiguous };
  } catch (error) {
    if (!signal.aborted) trace?.('identity-resolver', { source: 'musicbrainz', outcome: error instanceof Error &&
      /503/.test(error.message) ? 'temporarily-unavailable' : 'failed' });
  }
  return { value: null };
}

function sameText(candidate: string | undefined, expected: string) {
  return Boolean(candidate?.trim() && expected.trim() && normalizeName(candidate) === normalizeName(expected));
}

async function authenticatedIdentity(
  song: Song, known: ResolvedMusicIdentity | null, signal: AbortSignal,
  config: ReturnType<typeof configuredListenBrainz>, ambiguous: IdentityKind[], trace?: AutoplayTrace,
): Promise<ResolvedMusicIdentity | null> {
  if (!config || signal.aborted) return known;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const checkConsent = () => {
    const current = configuredListenBrainz();
    if (current?.serverId !== config.serverId || current.username !== config.username || current.token !== config.token) abort();
  };
  const unsubscribe = store.subscribe(checkConsent);
  signal.addEventListener('abort', abort, { once: true });
  try {
    checkConsent();
    if (controller.signal.aborted) return known;
    const result = await lookupListenBrainzMetadata(config, {
      title: song.title, artist: song.artist.name, album: song.album.title,
    }, controller.signal);
    checkConsent();
    if (signal.aborted) return null;
    if (controller.signal.aborted || !result) return known;
    if (!sameText(result.artistCreditName, song.artist.name) || !sameText(result.recordingName, song.title)) return known;
    const recording = known?.recordingMbid?.toLowerCase();
    const artist = known?.artistMbid?.toLowerCase();
    if ((recording && result.recordingMbid?.toLowerCase() !== recording) ||
      (artist && !result.artistMbids.some(id => id.toLowerCase() === artist))) return known;
    const artistMbid = !ambiguous.includes('artist') && result.artistMbids.length === 1 ? result.artistMbids[0] : undefined;
    const recordingMbid = !ambiguous.includes('recording') && sameText(result.releaseName, song.album.title)
      ? result.recordingMbid : undefined;
    if (!artistMbid && !recordingMbid) return known;
    trace?.('identity-resolver', { source: 'listenbrainz', recording: Boolean(recordingMbid), artist: Boolean(artistMbid) });
    return { recordingMbid: known?.recordingMbid ?? recordingMbid, artistMbid: known?.artistMbid ?? artistMbid, confidence: 'listenbrainz' };
  } catch (error) {
    if (!controller.signal.aborted) trace?.('identity-resolver', { source: 'listenbrainz',
      outcome: error instanceof Error && /503|429/.test(error.message) ? 'temporarily-unavailable' : 'failed' });
    return signal.aborted ? null : known;
  } finally {
    unsubscribe();
    signal.removeEventListener('abort', abort);
  }
}

export async function resolveMusicIdentity(
  song: Song, signal: AbortSignal, trace?: AutoplayTrace, needs: IdentityKind = 'artist',
): Promise<ResolvedMusicIdentity | null> {
  if (signal.aborted) return null;
  const existingRecording = song.externalIds.mbid;
  const existingArtist = song.artist.externalIds.mbid;
  let known: ResolvedMusicIdentity | null = existingRecording || existingArtist
    ? { recordingMbid: existingRecording, artistMbid: existingArtist, confidence: 'existing' }
    : null;
  const field = needs === 'artist' ? 'artistMbid' : 'recordingMbid';
  if (known?.[field] || !song.title.trim() || !song.artist.name.trim()) return known;

  const consent = configuredListenBrainz();
  const { value: resolved, ambiguous = [] } = await publicIdentity(song, signal, trace);
  if (signal.aborted) return null;
  if (resolved && !(existingRecording && resolved.recordingMbid && existingRecording !== resolved.recordingMbid) &&
    !(existingArtist && resolved.artistMbid && existingArtist !== resolved.artistMbid)) {
    known = {
      recordingMbid: existingRecording ?? resolved.recordingMbid,
      artistMbid: existingArtist ?? resolved.artistMbid,
      confidence: 'musicbrainz',
    };
  }
  return known?.[field] || ambiguous.includes(needs) ? known : authenticatedIdentity(song, known, signal, consent, ambiguous, trace);
}
