import type { CoverSource } from '@/domain/entities/Cover';
import type { RecommendationCandidate } from '@/domain/playback/RecommendationCandidate';
import { fetchWithTimeout } from '@/providers/http/fetchWithTimeout';
import { normalizeName } from '@/domain/identity/matching';

const MBID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const uuid = (value: unknown) => typeof value === 'string' && MBID.test(value) ? value.toLowerCase() : undefined;

export type RecordingRelease = {
  name?: unknown;
  mbid?: unknown;
  release_group_mbid?: unknown;
  caa_release_mbid?: unknown;
  caa_id?: unknown;
};

export function recordingReleaseIdentity(release?: RecordingRelease): RecommendationCandidate['releaseIdentity'] {
  const releaseId = uuid(release?.mbid);
  if (releaseId) return { mbid: releaseId, mbidType: 'release' };
  const group = uuid(release?.release_group_mbid);
  return group ? { mbid: group, mbidType: 'release-group' } : undefined;
}

export function recordingReleaseArtwork(release?: RecordingRelease): RecommendationCandidate['artworkRelease'] {
  const caaReleaseId = uuid(release?.caa_release_mbid);
  if (caaReleaseId && typeof release?.caa_id === 'number' && release.caa_id > 0) return {
    mbid: caaReleaseId,
    mbidType: 'release',
    archiveFront: true,
  };
  return recordingReleaseIdentity(release);
}

type ReleaseReader = (id: string) => Promise<RecordingRelease | undefined>;
type Listener = { resolve: (value: RecordingRelease | undefined) => void; reject: (error: unknown) => void };
const pending = new Map<string, Listener[]>();
let timer: ReturnType<typeof setTimeout> | undefined;
let nextBatchAt = 0;
let running = false;

function scheduleBatch() {
  if (timer || running || !pending.size) return;
  timer = setTimeout(() => { timer = undefined; void readBatch(); }, Math.max(100, nextBatchAt - Date.now()));
}

async function readBatch() {
  const ids = [...pending.keys()].slice(0, 20);
  const listeners = ids.map(id => pending.get(id) ?? []);
  running = true;
  try {
    const response = await fetchWithTimeout(
      `https://api.listenbrainz.org/1/metadata/recording/?recording_mbids=${encodeURIComponent(ids.join(','))}&inc=release`,
      { headers: { Accept: 'application/json', 'User-Agent': 'Yuzic (https://github.com/yuzicapp/yuzic)' } },
    );
    if (!response.ok) {
      if (response.status === 429) {
        const delay = Number(response.headers.get('X-RateLimit-Reset-In') ?? response.headers.get('Retry-After'));
        nextBatchAt = Date.now() + (delay > 0 ? delay * 1000 : 30_000);
      }
      throw new Error(`ListenBrainz recording artwork HTTP ${response.status}`);
    }
    const data = await response.json() as Record<string, { release?: RecordingRelease }> | null;
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid recording artwork response');
    ids.forEach((id, index) => listeners[index].forEach(listener => listener.resolve(data[id]?.release)));
  } catch (error) {
    listeners.flat().forEach(listener => listener.reject(error));
  } finally {
    ids.forEach(id => pending.delete(id));
    nextBatchAt = Math.max(nextBatchAt, Date.now() + 1_050);
    running = false;
    scheduleBatch();
  }
}

const readRelease: ReleaseReader = id => new Promise((resolve, reject) => {
  const listeners = pending.get(id);
  if (listeners) listeners.push({ resolve, reject });
  else pending.set(id, [{ resolve, reject }]);
  scheduleBatch();
});

export async function lookupRecordingArtwork(recordingId: string, albumTitle?: string): Promise<CoverSource | null> {
  const id = uuid(recordingId);
  if (!id) return null;
  const release = await readRelease(id);
  if (albumTitle?.trim() &&
    (typeof release?.name !== 'string' || normalizeName(release.name) !== normalizeName(albumTitle))) return null;
  const artwork = recordingReleaseArtwork(release);
  if (!artwork?.archiveFront) return null;
  return { kind: 'coverartarchive', mbid: artwork.mbid, mbidType: artwork.mbidType };
}
