import { fetchWithTimeout, RequestTimeoutError } from '@/providers/http/fetchWithTimeout';

export interface BridgeConnection {
  url: string;
  token: string;
}

export type BridgeListenBrainzMode = 'disabled' | 'direct' | 'server';
type TrackRequest = {
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
  occurrenceId?: string;
  activationMode?: 'onAudio' | 'explicit';
  listenBrainzMode?: BridgeListenBrainzMode;
};

export type BridgeFieldProvenance = 'musicCatalog' | 'providerCatalog' | 'videoTitle' | 'channel' | 'filenameHeuristic' | 'titleText';

export type BridgeSelectedSource = {
  selectionId: string;
  sourceType: string;
  displayTitle?: string;
  durationMs?: number;
  sizeBytes?: number;
  sourceArtist?: string;
  sourceTitle?: string;
  sourceVersion?: string;
  metadataOrigin?: 'sourceResult' | 'filenameHeuristic';
  fieldProvenance?: Partial<Record<'title' | 'artist' | 'version', BridgeFieldProvenance>>;
  identityStatus: 'unverified';
};

function fieldProvenance(value: unknown): BridgeFieldProvenance | undefined {
  switch (value) {
    case 'musicCatalog':
    case 'providerCatalog':
    case 'videoTitle':
    case 'channel':
    case 'filenameHeuristic':
    case 'titleText':
      return value;
  }
}

/** Static diagnostics the H1 bridge adds to a session. Every field is optional,
 * so an older bridge — which reports none of them — parses to all-undefined and
 * behaves exactly as before. None of them is required to drive the UI. Exposed
 * on `BridgeError.diagnostics` and the resolved ready-audio, both by inference. */
type BridgeAttemptDiagnostics = {
  attemptCount?: number;
  rejectedReasons?: string[];
  fallbackLevel?: number;
};

/** Codes the H1 bridge reports in `rejectedReasons`. We keep only this closed,
 * non-sensitive set; anything else is dropped so a future server string cannot
 * leak through to logs or the UI verbatim. */
const REJECTED_REASON_CODES = new Set([
  'INCOMPATIBLE_SOURCE', 'AUDIO_UNAVAILABLE', 'NO_MATCH', 'PREVIEW_UNAVAILABLE',
  'PREPARATION_TIMEOUT', 'UPSTREAM_AUTH_FAILED', 'UPSTREAM_STREAM_FAILED', 'UPSTREAM_ERROR', 'START_FAILED',
]);

function safeCount(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function safeReasons(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((reason): reason is string => typeof reason === 'string' && REJECTED_REASON_CODES.has(reason));
}

function attemptDiagnostics(session: { attemptCount?: unknown; rejectedReasons?: unknown; fallbackLevel?: unknown }): BridgeAttemptDiagnostics {
  const attemptCount = safeCount(session.attemptCount);
  const rejectedReasons = safeReasons(session.rejectedReasons);
  const fallbackLevel = safeCount(session.fallbackLevel);
  return {
    ...(attemptCount !== undefined ? { attemptCount } : {}),
    ...(rejectedReasons && rejectedReasons.length ? { rejectedReasons } : {}),
    ...(fallbackLevel !== undefined ? { fallbackLevel } : {}),
  };
}

type BridgeReadyAudio = BridgeAttemptDiagnostics & {
  url: string;
  active: boolean;
  retiring?: boolean;
  selectedSource: BridgeSelectedSource | null;
};

const HTTP_CODES = new Set([
  'UPSTREAM_AUTH_FAILED', 'INVALID_REQUEST', 'INVALID_PATH', 'NOT_READY', 'UPSTREAM_AUDIO_FAILED',
  'OCCURRENCE_CONFLICT', 'SELECTION_MISMATCH', 'ACTIVATION_MODE_MISMATCH', 'NOT_RENEWABLE',
  'CANCELLED', 'NOT_PLAYING', 'INVALID_PROGRESS', 'UPSTREAM_PLAYBACK_FAILED', 'UPSTREAM_PLAYBACK_UNCERTAIN',
]);
const SESSION_FAILURE_CODES = new Set([
  'NO_MATCH', 'PREVIEW_UNAVAILABLE', 'START_FAILED', 'UPSTREAM_STREAM_FAILED', 'PREPARATION_TIMEOUT',
  'UPSTREAM_AUTH_FAILED', 'UPSTREAM_ERROR', 'INCOMPATIBLE_SOURCE', 'AUDIO_UNAVAILABLE',
]);

export class BridgeError extends Error {
  constructor(readonly code: string, readonly status?: number, readonly diagnostics?: BridgeAttemptDiagnostics) {
    super(code);
  }

  get requiresConnectionChange() {
    return ['UNAUTHORIZED', 'UPSTREAM_AUTH_FAILED', 'INVALID_URL', 'INVALID_TOKEN'].includes(this.code);
  }

  get retryablePreparation() {
    return ['NETWORK_ERROR', 'REQUEST_TIMEOUT', 'PREPARATION_TIMEOUT', 'TEMPORARY', 'UPSTREAM_ERROR'].includes(this.code);
  }
}

export function bridgeConnection(url: string, token: string): BridgeConnection {
  const address = url.trim();
  // React Native's URL parser accepts some malformed origins that the
  // browser/Node parser rejects. Validate the shape before parsing.
  if (!/^https:\/\/[^\s/\\@?#]+\/?$/i.test(address)) throw new BridgeError('INVALID_URL');
  let origin: URL;
  try {
    origin = new URL(address);
  } catch {
    throw new BridgeError('INVALID_URL');
  }
  if (!origin.hostname || origin.protocol !== 'https:' || origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/') {
    throw new BridgeError('INVALID_URL');
  }
  const secret = token.trim();
  if (!secret || /\s/.test(secret)) throw new BridgeError('INVALID_TOKEN');
  return { url: origin.origin, token: secret };
}

export const bridgeHeaders = ({ token }: BridgeConnection) => ({ Authorization: `Bearer ${token}` });

async function request(connection: BridgeConnection, path: string, init: RequestInit = {}) {
  let response: Response;
  try {
    response = await fetchWithTimeout(connection.url + path, {
      ...init, redirect: 'error', timeoutMs: 10_000,
      headers: { ...bridgeHeaders(connection), Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch (error) {
    if (init.signal?.aborted) throw new BridgeError('CANCELLED');
    throw new BridgeError(RequestTimeoutError && error instanceof RequestTimeoutError ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR');
  }
  if (!response.ok) {
    const { status } = response;
    if (status === 401 || status === 403) throw new BridgeError('UNAUTHORIZED', status);
    if (status === 404) throw new BridgeError('NOT_FOUND', status);
    const body = await response.json?.().catch(() => null);
    const code = body?.errorCode ?? body?.error;
    throw new BridgeError(HTTP_CODES.has(code) ? code : status >= 500 ? 'TEMPORARY' : status === 409 ? 'CONFLICT' : 'HTTP_ERROR', status);
  }
  return response;
}

async function retryOnce<T>(request: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  try {
    return await request();
  } catch (error) {
    if (signal?.aborted || !(error instanceof BridgeError) ||
      !['NETWORK_ERROR', 'REQUEST_TIMEOUT', 'TEMPORARY'].includes(error.code)) throw error;
    return request();
  }
}

export async function checkBridge(connection: BridgeConnection) {
  const response = await request(connection, '/v1/health');
  const body = await response.json().catch(() => null);
  if (body?.status !== 'ok') throw new BridgeError('INVALID_RESPONSE');
}

function sessionPath(id: string) {
  return `/v1/sessions/${encodeURIComponent(id)}`;
}

export async function startBridgeTrack(connection: BridgeConnection, track: TrackRequest): Promise<string> {
  const body = JSON.stringify(track);
  const start = () => request(connection, '/v1/sessions', { method: 'POST', body });
  // Let the response identify the owned session even if the caller has since
  // cancelled, so the caller can release it. A retry sends identical bytes.
  const response = await (track.occurrenceId ? retryOnce(start) : start());
  const { sessionId } = await response.json().catch(() => ({}));
  if (typeof sessionId !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(sessionId)) throw new BridgeError('INVALID_RESPONSE');
  return sessionId;
}

export async function cancelBridgeTrack(connection: BridgeConnection, id: string) {
  try {
    await retryOnce(() => request(connection, sessionPath(id), { method: 'DELETE' }));
  } catch (error) {
    if (!(error instanceof BridgeError && error.code === 'NOT_FOUND')) throw error;
  }
}

export async function activateBridgeTrack(connection: BridgeConnection, id: string, selectionId: string, signal?: AbortSignal) {
  await retryOnce(() => request(connection, `${sessionPath(id)}/activate`, {
    method: 'POST', body: JSON.stringify({ selectionId }), signal,
  }), signal);
}

export async function getBridgeLease(connection: BridgeConnection, id: string, signal?: AbortSignal) {
  const response = await retryOnce(() => request(connection, `${sessionPath(id)}/lease`, { signal }), signal);
  const body = await response.json().catch(() => null);
  const remaining = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  if (!remaining(body?.idleRemainingMs) || (body.preparationRemainingMs !== null && !remaining(body.preparationRemainingMs)) ||
    !remaining(body.audioInFlight)) throw new BridgeError('INVALID_RESPONSE');
  return body as { idleRemainingMs: number; preparationRemainingMs: number | null; audioInFlight: number };
}

export async function renewBridgeLease(connection: BridgeConnection, id: string, signal?: AbortSignal) {
  await retryOnce(() => request(connection, `${sessionPath(id)}/lease`, { method: 'POST', signal }), signal);
}

type BridgePlaybackProgress = { listenedMs: number; durationMs: number; listenBrainzMode?: BridgeListenBrainzMode };
type BridgePlaybackResult = { listenedMs: number; historyRecorded: boolean; scrobbleEligible: boolean };

export async function reportBridgePlayback(
  connection: BridgeConnection, id: string, progress: BridgePlaybackProgress,
): Promise<BridgePlaybackResult> {
  const response = await request(connection, `${sessionPath(id)}/playback`, {
    method: 'POST',
    body: JSON.stringify(progress),
  });
  const body = await response.json().catch(() => null);
  if (!Number.isSafeInteger(body?.listenedMs) || body.listenedMs < 0 ||
    typeof body.historyRecorded !== 'boolean' || typeof body.scrobbleEligible !== 'boolean') {
    throw new BridgeError('INVALID_RESPONSE');
  }
  return body;
}

function waitForStatus(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new BridgeError('CANCELLED'));
      return;
    }
    const stop = () => {
      clearTimeout(timer);
      reject(new BridgeError('CANCELLED'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, 1_000);
    signal.addEventListener('abort', stop, { once: true });
  });
}

export async function waitForBridgeAudio(
  connection: BridgeConnection, id: string, signal: AbortSignal, onProgress: (progress: number | null) => void,
): Promise<BridgeReadyAudio> {
  const deadline = Date.now() + 95_000;
  const path = sessionPath(id);
  do {
    const response = await retryOnce(() => request(connection, path, { signal }), signal);
    const data = await response.json().catch(() => null);
    if (signal.aborted) throw new BridgeError('CANCELLED');
    if (!data || (data.sessionId !== undefined && data.sessionId !== id)) throw new BridgeError('INVALID_RESPONSE');
    if (data.status === 'ready' && data.audioPath === `${path}/audio`) {
      const source = data.selectedSource;
      if (source != null && (source.identityStatus !== 'unverified' ||
        typeof source.selectionId !== 'string' || !source.selectionId ||
        typeof source.sourceType !== 'string')) throw new BridgeError('INVALID_RESPONSE');
      const selectedSource = source == null ? null : {
        selectionId: source.selectionId,
        sourceType: source.sourceType,
        displayTitle: typeof source.displayTitle === 'string' ? source.displayTitle : undefined,
        durationMs: Number.isSafeInteger(source.durationMs) && source.durationMs > 0 ? source.durationMs : undefined,
        sizeBytes: Number.isSafeInteger(source.sizeBytes) && source.sizeBytes > 0 ? source.sizeBytes : undefined,
        sourceArtist: typeof source.sourceArtist === 'string' ? source.sourceArtist : undefined,
        sourceTitle: typeof source.sourceTitle === 'string' ? source.sourceTitle : undefined,
        sourceVersion: typeof source.sourceVersion === 'string' ? source.sourceVersion : undefined,
        metadataOrigin: source.metadataOrigin === 'filenameHeuristic' || source.metadataOrigin === 'sourceResult'
          ? source.metadataOrigin as BridgeSelectedSource['metadataOrigin'] : undefined,
        ...(source.fieldProvenance && typeof source.fieldProvenance === 'object' && !Array.isArray(source.fieldProvenance)
          ? { fieldProvenance: {
            title: fieldProvenance(source.fieldProvenance.title),
            artist: fieldProvenance(source.fieldProvenance.artist),
            version: fieldProvenance(source.fieldProvenance.version),
          } } : {}),
        identityStatus: 'unverified' as const,
      };
      // `playedIdentity` stays null for unverified audio and `identityStatus` is
      // always 'unverified': neither attests the recording MBID, so the resolved
      // resource is never credited with one (see prepareBridgeRecording). We read
      // the H1 diagnostic fields for interpretation only — their absence is fine.
      return { url: connection.url + data.audioPath, active: data.active === true,
        ...attemptDiagnostics(data),
        ...(typeof data.retiring === 'boolean' ? { retiring: data.retiring } : {}), selectedSource };
    }
    if (data.status === 'failed') {
      const code = SESSION_FAILURE_CODES.has(data.errorCode) ? data.errorCode : 'UNAVAILABLE';
      throw new BridgeError(code, undefined, attemptDiagnostics(data));
    }
    if (data.status === 'cancelled') throw new BridgeError('CANCELLED');
    if (data.status !== 'preparing') throw new BridgeError('INVALID_RESPONSE');
    const progress = data.progress;
    onProgress(typeof progress === 'number' && Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : null);
    await waitForStatus(signal);
  } while (Date.now() < deadline);
  throw new BridgeError('TIMEOUT');
}
