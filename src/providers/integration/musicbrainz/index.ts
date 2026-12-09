import { fetchWithTimeout } from '@/providers/http/fetchWithTimeout';
import { createRateLimiter } from '@/providers/http/rateLimit';

const PUBLIC_BASE = 'https://musicbrainz.org/ws/2';
const HEADERS = {
  'User-Agent': 'yuzic/1.0 (https://github.com/yuzic)',
  'Accept': 'application/json',
};

/**
 * MusicBrainz allows one request per second per client and answers anything
 * faster with 503. Every call in the app shares this line — search, enrichment
 * and release lookups alike — because the limit is per client, not per feature.
 */
const MUSICBRAINZ_MIN_INTERVAL_MS = 1100;
const PUBLIC_BUSY_COOLDOWN_MS = 15_000;

/** Where a MusicBrainz server of your own is, when you run one. */
type MusicbrainzConfig = { serverUrl?: string };

/**
 * The web service under a server's root address, which is what the user
 * enters — `http://host:5000`, the way Lidarr and AudioMuse-AI are set up. A
 * trailing slash, or a `/ws/2` pasted along with the address, is tidied away
 * rather than sent on to fail.
 */
function baseOf(serverUrl: string): string {
  return `${serverUrl.trim().replace(/\/+$/, '').replace(/\/ws\/2$/, '')}/ws/2`;
}

export type MbArtist = {
  id: string;
  name: string;
  score?: number;
  annotation?: string;
  /** MusicBrainz's own note for telling same-named artists apart. */
  disambiguation?: string;
  'release-groups'?: MbReleaseGroup[];
};

export type MbReleaseGroup = {
  id: string;
  title: string;
  'primary-type'?: string;
  'secondary-types'?: string[];
  'first-release-date'?: string;
  'cover-art-archive'?: { front?: boolean };
  'artist-credit'?: { name?: string; artist: { id?: string; name: string } }[];
};

export type MbTrack = {
  id: string;
  title: string;
  length: number | null;
  position: number;
  discNumber?: number;
  recording?: { id: string };
  'artist-credit'?: { name?: string; joinphrase?: string; artist: { id?: string; name: string } }[];
};

export type MbRecording = {
  id: string;
  title: string;
  length?: number | null;
  'artist-credit'?: MbTrack['artist-credit'];
  disambiguation?: string;
  video?: boolean;
  tags?: { name: string; count: number }[];
  isrcs?: string[];
  releases?: { title?: string; 'release-group'?: MbReleaseGroup }[];
};

type MbRelease = {
  id: string;
  title: string;
  status?: string;
  date?: string;
  'release-group'?: MbReleaseGroup;
  'artist-credit'?: MbReleaseGroup['artist-credit'];
  media: { position?: number; format?: string; tracks?: MbTrack[] }[];
};

/**
 * A MusicBrainz client that closes over its own address and its own limiter.
 *
 * Both are per client because both depend on where it points. The public
 * server is spaced at {@link MUSICBRAINZ_MIN_INTERVAL_MS}; a server of your
 * own has no limit to respect, so its client is not spaced at all and
 * search-as-you-type is as fast as the server is. Without an address the
 * client is the public one, exactly as before.
 *
 * The User-Agent stays the same on a server of your own: it costs nothing and
 * keeps one code path. Cover Art Archive is a separate source with its own
 * address and is not affected by this one.
 */
export function createMusicbrainzClient(config: MusicbrainzConfig = {}) {
  const custom = config.serverUrl?.trim();
  const base = custom ? baseOf(custom) : PUBLIC_BASE;
  // Each client without an address builds its own limiter, so reach the public
  // server through `publicClient` below and never by calling this with no
  // config: MusicBrainz's limit is per client application, and two of them
  // spacing separately would together send twice the allowed rate.
  // `currentMusicbrainzClient` only calls this when an address is set, which
  // is what keeps there being exactly one.
  const spaced: <T>(run: () => Promise<T>, signal?: AbortSignal) => Promise<T> = custom
    ? run => run()
    : createRateLimiter(MUSICBRAINZ_MIN_INTERVAL_MS);
  const creditSearchCache = new Map<string, { rows: MbRecording[]; complete: boolean; expiresAt: number }>();
  type CreditSearchResult = { count?: number; recordings?: MbRecording[] };
  const creditSearchInflight = new Map<string, Promise<CreditSearchResult>>();
  let busyUntil = 0;

  async function mb<T>(path: string, signal?: AbortSignal): Promise<T> {
    return spaced(async () => {
      if (busyUntil > Date.now()) throw new Error('MusicBrainz 503: cooldown');
      const res = await fetchWithTimeout(`${base}${path}`, { headers: HEADERS, ...(signal ? { signal } : {}) });
      if (res.status === 503) {
        const retryAfter = Number(res.headers?.get?.('Retry-After'));
        const retryMs = Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : PUBLIC_BUSY_COOLDOWN_MS;
        const jitter = !custom ? Math.floor(Math.random() * 1000) : 0;
        if (!custom) busyUntil = Date.now() + retryMs + jitter;
        throw new Error(`MusicBrainz 503: ${path}`);
      }
      if (!res.ok) throw new Error(`MusicBrainz ${res.status}: ${path}`);
      return res.json() as Promise<T>;
    }, signal);
  }

  async function searchArtist(name: string, limit = 5, signal?: AbortSignal): Promise<MbArtist[]> {
    const q = encodeURIComponent(`artist:"${name.replace(/["\\]/g, '\\$&')}"`);
    const data = await mb<{ artists: MbArtist[] }>(`/artist?query=${q}&limit=${limit}&fmt=json`, signal);
    return data.artists ?? [];
  }

  async function searchReleaseGroup(
    artist: string,
    title: string,
    limit = 5
  ): Promise<MbReleaseGroup[]> {
    const q = encodeURIComponent(`artist:"${artist.replace(/["\\]/g, '\\$&')}" releasegroup:"${title.replace(/["\\]/g, '\\$&')}"`);
    const data = await mb<{ 'release-groups': MbReleaseGroup[] }>(
      `/release-group?query=${q}&limit=${limit}&fmt=json`
    );
    return data['release-groups'] ?? [];
  }

  /**
   * Free-text release-group search, keyed on title alone rather than an
   * artist+title pair — this is what search's "Other sources" scope wants
   * (a user typing an album name with no artist context yet), whereas
   * {@link searchReleaseGroup} is for resolving a specific artist's album.
   */
  async function searchReleaseGroupByTitle(
    query: string,
    limit = 5,
    signal?: AbortSignal,
  ): Promise<MbReleaseGroup[]> {
    if (!query.trim()) return [];
    const q = encodeURIComponent(`releasegroup:"${query.replace(/["\\]/g, '\\$&')}"`);
    const data = await mb<{ 'release-groups': MbReleaseGroup[] }>(
      `/release-group?query=${q}&limit=${limit}&fmt=json`, signal
    );
    return data['release-groups'] ?? [];
  }

  async function searchRecordingByTitle(query: string, limit = 6, signal?: AbortSignal): Promise<MbRecording[]> {
    if (!query.trim()) return [];
    const escape = (part: string) => part.replace(/["\\]/g, '\\$&');
    const parts = query.split(/\s+-\s+/).map(part => part.trim()).filter(Boolean);
    const search = parts.length === 2
      ? `(recording:"${escape(parts[0])}" AND artist:"${escape(parts[1])}") OR (recording:"${escape(parts[1])}" AND artist:"${escape(parts[0])}")`
      : `recording:"${escape(query)}"`;
    const q = encodeURIComponent(search);
    const data = await mb<{ recordings: MbRecording[] }>(`/recording?query=${q}&limit=${limit}&fmt=json`, signal);
    return data.recordings ?? [];
  }

  async function searchRecordingCredit(title: string, artist: string, signal: AbortSignal) {
    const escape = (part: string) => part.replace(/["\\]/g, '\\$&');
    const artistFilter = artist ? ` AND artist:"${escape(artist)}"` : '';
    const query = encodeURIComponent(`recording:"${escape(title)}"${artistFilter}`);
    const cached = creditSearchCache.get(query);
    if (!signal.aborted && cached && cached.expiresAt > Date.now()) return cached;
    if (signal.aborted) throw new Error('MusicBrainz request aborted');
    const inflight = creditSearchInflight.get(query);
    const resultPromise = inflight ?? mb<{ count?: number; recordings?: MbRecording[] }>(
      `/recording?query=${query}&limit=12&fmt=json`,
      signal,
    );
    if (!inflight) creditSearchInflight.set(query, resultPromise);
    let result: CreditSearchResult;
    try {
      result = await resultPromise;
    } finally {
      creditSearchInflight.delete(query);
    }
    const rows = result.recordings ?? [];
    const entry = { rows, complete: typeof result.count === 'number' && result.count <= rows.length, expiresAt: Date.now() + 15 * 60_000 };
    if (!signal.aborted) {
      creditSearchCache.delete(query);
      creditSearchCache.set(query, entry);
      if (creditSearchCache.size > 16) {
        const oldest = creditSearchCache.keys().next().value;
        if (oldest) creditSearchCache.delete(oldest);
      }
    }
    return entry;
  }

  async function searchRecordingsByTags(tags: readonly string[], operator: 'AND' | 'OR', signal: AbortSignal): Promise<MbRecording[]> {
    if (!tags.length) return [];
    const query = encodeURIComponent(tags.map(tag => `tag:"${tag.replace(/["\\]/g, '\\$&')}"`).join(` ${operator} `));
    const data = await mb<{ recordings?: MbRecording[] }>(`/recording?query=${query}&limit=24&fmt=json`, signal);
    if (!Array.isArray(data.recordings)) throw new Error('Invalid MusicBrainz recording search response');
    return data.recordings;
  }

  async function getRecording(mbid: string): Promise<MbRecording> {
    return mb<MbRecording>(`/recording/${encodeURIComponent(mbid)}?inc=artist-credits+releases&fmt=json`);
  }

  async function getArtistWithReleases(mbid: string): Promise<MbArtist> {
    return mb<MbArtist>(`/artist/${mbid}?inc=release-groups&fmt=json`);
  }

  async function getReleaseGroup(mbid: string): Promise<MbReleaseGroup> {
    return mb<MbReleaseGroup>(`/release-group/${mbid}?inc=artist-credits&fmt=json`);
  }

  async function getArtistReleaseGroups(mbid: string, limit = 25, offset = 0): Promise<MbReleaseGroup[]> {
    const data = await mb<{ 'release-groups': MbReleaseGroup[] }>(
      `/release-group?artist=${encodeURIComponent(mbid)}&inc=artist-credits&limit=${limit}&offset=${offset}&fmt=json`
    );
    return data['release-groups'] ?? [];
  }

  async function getRelease(mbid: string): Promise<MbRelease> {
    return mb<MbRelease>(`/release/${encodeURIComponent(mbid)}?inc=release-groups+recordings+artist-credits&fmt=json`);
  }

  async function getTracksForReleaseGroup(mbid: string): Promise<MbTrack[]> {
    const data = await mb<{ releases: MbRelease[] }>(
      `/release?release-group=${mbid}&status=official&inc=media&limit=100&fmt=json`
    );
    // Choose a representative from bounded metadata, then fetch only its tracks.
    const release = [...(data.releases ?? [])].sort((a, b) =>
      (a.date || '9999').localeCompare(b.date || '9999')
      || Number(a.media?.some(m => m.format === 'Digital Media')) - Number(b.media?.some(m => m.format === 'Digital Media'))
      || a.id.localeCompare(b.id)
    )[0];
    if (!release) return [];
    const full = release.media?.some(m => m.tracks?.length) ? release : await getRelease(release.id);
    return full.media.flatMap((m, index) => (m.tracks ?? []).map(track => ({ ...track, discNumber: m.position ?? index + 1 })));
  }

  return {
    searchArtist,
    searchReleaseGroup,
    searchReleaseGroupByTitle,
    searchRecordingByTitle,
    searchRecordingsByTags,
    searchRecordingCredit,
    getRecording,
    getArtistWithReleases,
    getReleaseGroup,
    getRelease,
    getArtistReleaseGroups,
    getTracksForReleaseGroup,
  };
}

export type MusicbrainzClient = ReturnType<typeof createMusicbrainzClient>;

/** The public server's client, shared so every call in the app is spaced on one line. */
const publicClient = createMusicbrainzClient();

export const {
  searchArtist,
  searchReleaseGroup,
  searchReleaseGroupByTitle,
  searchRecordingByTitle,
  searchRecordingsByTags,
  searchRecordingCredit,
  getRecording,
  getArtistWithReleases,
  getReleaseGroup,
  getRelease,
  getArtistReleaseGroups,
  getTracksForReleaseGroup,
} = publicClient;
