import type { Song } from '@/domain/entities/Song';
import { normalizeName } from '@/domain/identity/matching';
import type { ListenBrainzConfig } from '@/providers/integration/listenbrainz/config';
import { lookupListenBrainzMetadata } from '@/providers/integration/listenbrainz/metadata';
import { mmkv } from '@/state/mmkvStorage';
import { currentMusicbrainzClient } from './musicbrainz';
import { corroborateArtistSeed, corroborateRecordingSeed } from '@/providers/integration/musicbrainz/recordingSeed';
import type { AutoplayTrace } from '@/features/diagnostics/autoplay';
import store from '@/state/redux/store';
import { getCredentials } from '@/state/credentialCache';
import { listenBrainzCredentialScope } from '@/state/redux/selectors/listenbrainzSelectors';

export type MusicIdentityLookupConfig = ListenBrainzConfig & {
  metadataLookupEnabled: boolean;
};

type ResolvedMusicIdentity = {
  recordingMbid?: string;
  artistMbid?: string;
  confidence: 'existing' | 'musicbrainz' | 'listenbrainz';
};

const TTL_MS = 30 * 24 * 60 * 60 * 1000;
const PREFIX = 'music-identity:v1:';
const memory = new Map<string, { expiresAt: number; value: ResolvedMusicIdentity }>();

function keyOf(song: Song) {
  return [normalizeName(song.title), normalizeName(song.artist.name), normalizeName(song.album.title)]
    .join('|');
}

function readCache(song: Song): ResolvedMusicIdentity | null {
  const key = keyOf(song);
  const memoryEntry = memory.get(key);
  if (memoryEntry && memoryEntry.expiresAt > Date.now()) return memoryEntry.value;
  if (memoryEntry) memory.delete(key);
  const raw = mmkv.getString(PREFIX + key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { expiresAt: number; value: ResolvedMusicIdentity };
    if (parsed.expiresAt <= Date.now()) {
      mmkv.remove(PREFIX + key);
      return null;
    }
    memory.set(key, parsed);
    return parsed.value;
  } catch {
    mmkv.remove(PREFIX + key);
    return null;
  }
}

function writeCache(song: Song, value: ResolvedMusicIdentity) {
  const key = keyOf(song);
  const entry = { expiresAt: Date.now() + TTL_MS, value };
  memory.set(key, entry);
  mmkv.set(PREFIX + key, JSON.stringify(entry));
}

function configuredListenBrainz(): MusicIdentityLookupConfig | undefined {
  const state = store.getState();
  const serverId = state.servers.activeServerId;
  if (!serverId) return undefined;
  const entry = state.listenbrainz.byServer[serverId];
  if (!entry?.isAuthenticated || !entry.metadataLookupEnabled) return undefined;
  const credentials = getCredentials(listenBrainzCredentialScope(serverId));
  if (!entry.username || !credentials.token) return undefined;
  return { username: entry.username, token: credentials.token, metadataLookupEnabled: true };
}

export async function resolveMusicIdentity(
  song: Song,
  signal: AbortSignal,
  trace?: AutoplayTrace,
  listenBrainz?: MusicIdentityLookupConfig,
): Promise<ResolvedMusicIdentity | null> {
  const existingRecording = song.externalIds.mbid;
  const existingArtist = song.artist.externalIds.mbid;
  if (existingRecording || existingArtist) {
    const value = { recordingMbid: existingRecording, artistMbid: existingArtist, confidence: 'existing' as const };
    writeCache(song, value);
    trace?.('identity-resolver', { source: 'existing', recording: Boolean(existingRecording), artist: Boolean(existingArtist) });
    return value;
  }

  const cached = readCache(song);
  if (cached) {
    trace?.('identity-resolver', { source: 'cache', recording: Boolean(cached.recordingMbid), artist: Boolean(cached.artistMbid) });
    return cached;
  }

  const client = currentMusicbrainzClient();
  try {
    const recordings = await client.searchRecordingCredit(song.title, song.artist.name, signal);
    if (signal.aborted) return null;
    const recordingId = corroborateRecordingSeed({
      key: song.localId,
      kind: 'song',
      origin: song.provenance.origin,
      ids: song.externalIds,
      title: song.title,
      artist: song.artist.name,
      album: song.album.title,
      durationSeconds: song.durationSeconds,
    }, recordings);
    const artistMatch = corroborateArtistSeed(song.title, song.artist.name, recordings);
    if (recordingId || artistMatch.outcome === 'resolved') {
      const value = {
        recordingMbid: recordingId ?? undefined,
        artistMbid: artistMatch.outcome === 'resolved' ? artistMatch.id : undefined,
        confidence: 'musicbrainz' as const,
      };
      writeCache(song, value);
      trace?.('identity-resolver', { source: 'musicbrainz', recording: Boolean(recordingId),
        artist: artistMatch.outcome === 'resolved' });
      return value;
    }
  } catch (error) {
    if (!signal.aborted) trace?.('identity-resolver', { source: 'musicbrainz', outcome: error instanceof Error &&
      /503/.test(error.message) ? 'temporarily-unavailable' : 'failed' });
  }

  const effectiveListenBrainz = listenBrainz ?? configuredListenBrainz();
  if (signal.aborted || !effectiveListenBrainz?.metadataLookupEnabled || !effectiveListenBrainz.token) return null;
  try {
    const result = await lookupListenBrainzMetadata(effectiveListenBrainz, {
      title: song.title,
      artist: song.artist.name,
      album: song.album.title,
    }, signal);
    if (signal.aborted || !result) return null;
    const artistNameMatches = !result.artistCreditName ||
      normalizeName(result.artistCreditName) === normalizeName(song.artist.name);
    const titleMatches = !result.recordingName ||
      normalizeName(result.recordingName) === normalizeName(song.title);
    const artistMbid = artistNameMatches && result.artistMbids.length === 1 ? result.artistMbids[0] : undefined;
    if (!artistMbid && !result.recordingMbid) return null;
    const value = {
      recordingMbid: artistNameMatches && titleMatches ? result.recordingMbid : undefined,
      artistMbid,
      confidence: 'listenbrainz' as const,
    };
    writeCache(song, value);
    trace?.('identity-resolver', { source: 'listenbrainz', recording: Boolean(value.recordingMbid),
      artist: Boolean(value.artistMbid), ambiguous: result.artistMbids.length > 1 });
    return value;
  } catch (error) {
    if (!signal.aborted) trace?.('identity-resolver', { source: 'listenbrainz',
      outcome: error instanceof Error && /503|429/.test(error.message) ? 'temporarily-unavailable' : 'failed' });
    return null;
  }
}
