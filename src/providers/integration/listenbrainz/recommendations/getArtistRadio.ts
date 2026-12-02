import { normalizeName } from '@/domain/identity/matching';
import { recordingVersion } from '@/domain/identity/musicIdentity';
import type { RecommendationCandidate } from '@/domain/playback/RecommendationCandidate';
import { fetchWithTimeout } from '@/providers/http/fetchWithTimeout';
import { autoplayFailure, type AutoplayTrace } from '@/features/diagnostics/autoplay';
import { recordingReleaseArtwork, recordingReleaseIdentity, type RecordingRelease } from '../recordingArtwork';

const API = 'https://api.listenbrainz.org/1';
const MBID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const SPOKEN_OR_MIX = /\b(?:interview|intervista|spoken word|commentary|documentary|documentario|silence|mashup|mash-up|karaoke)\b/i;

type RadioRow = { recording_mbid?: unknown; similar_artist_mbid?: unknown };
type RecordingMetadata = {
  recording?: { name?: unknown; length?: unknown };
  artist?: { artists?: { artist_mbid?: unknown; name?: unknown }[] };
  release?: RecordingRelease;
};

async function read(path: string, signal: AbortSignal, trace: AutoplayTrace | undefined, provider: string, timeoutMs: number) {
  const started = performance.now();
  try {
    const response = await fetchWithTimeout(API + path, { signal, timeoutMs,
      headers: { 'User-Agent': 'Yuzic (https://github.com/yuzicapp/yuzic)', Accept: 'application/json' } });
    if (!response.ok) throw new Error(`ListenBrainz HTTP ${response.status}`);
    const body: unknown = await response.json();
    trace?.('provider-request', { provider, outcome: 'ready', elapsedMs: Math.round(performance.now() - started),
      returned: Array.isArray(body) ? body.length : body && typeof body === 'object' ? Object.keys(body).length : 0 });
    return body;
  } catch (error) {
    if (!signal.aborted) trace?.('provider-request', { provider, ...autoplayFailure(error), elapsedMs: Math.round(performance.now() - started) });
    throw error;
  }
}

export async function getArtistRadio(
  seed: { id: string; title: string }, signal: AbortSignal, trace?: AutoplayTrace,
): Promise<RecommendationCandidate[]> {
  if (signal.aborted || !MBID.test(seed.id)) return [];
  const body = await read(`/lb-radio/artist/${seed.id}?mode=easy&max_similar_artists=3&max_recordings_per_artist=4&pop_begin=0&pop_end=100`, signal, trace, 'listenbrainz-artist-radio', 8_000);
  if (!body || typeof body !== 'object' || Array.isArray(body) || signal.aborted) return [];
  const tracks = new Map<string, string>();
  for (const group of Object.values(body).slice(0, 4)) {
    if (!Array.isArray(group)) continue;
    for (const row of group.slice(0, 4) as (RadioRow | null)[]) {
      if (typeof row?.recording_mbid === 'string' && MBID.test(row.recording_mbid) &&
        typeof row.similar_artist_mbid === 'string' && MBID.test(row.similar_artist_mbid)) {
        const recordingId = row.recording_mbid.toLowerCase();
        if (!tracks.has(recordingId)) tracks.set(recordingId, row.similar_artist_mbid.toLowerCase());
      }
    }
  }
  if (!tracks.size) return [];
  const ids = encodeURIComponent([...tracks.keys()].join(','));
  const metadata = await read(`/metadata/recording/?recording_mbids=${ids}&inc=artist%20release`, signal, trace, 'listenbrainz-radio-metadata', 12_000);
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata) || signal.aborted) return [];

  const version = normalizeName(recordingVersion(seed.title));
  const rows = metadata as Record<string, RecordingMetadata | null>;
  const candidates: RecommendationCandidate[] = [];
  for (const [mbid, artistId] of tracks) {
    const row = rows[mbid];
    const { name: title, length } = row?.recording ?? {};
    const credits = row?.artist?.artists;
    const album = row?.release?.name;
    if (!Array.isArray(credits) || credits.length !== 1 || credits[0]?.artist_mbid !== artistId) continue;
    const artist = credits[0].name;
    if (typeof title !== 'string' || !title.trim() || typeof artist !== 'string' || !artist.trim() ||
      typeof length !== 'number' || !Number.isFinite(length) || length <= 30_000 || length > 20 * 60_000 ||
      SPOKEN_OR_MIX.test(title) || normalizeName(recordingVersion(title)) !== version ||
      (artistId === seed.id.toLowerCase() && normalizeName(title) === normalizeName(seed.title))) continue;
    const releaseIdentity = recordingReleaseIdentity(row?.release);
    const artworkRelease = recordingReleaseArtwork(row?.release);
    candidates.push({
      recordingIds: { mbid }, title, artist, artistMbids: [artistId],
      durationSeconds: length / 1000, album: typeof album === 'string' ? album : undefined,
      ...(releaseIdentity ? { releaseIdentity } : {}),
      ...(artworkRelease ? { artworkRelease } : {}),
      provider: 'listenbrainz', rank: candidates.length,
    });
  }
  return candidates;
}
