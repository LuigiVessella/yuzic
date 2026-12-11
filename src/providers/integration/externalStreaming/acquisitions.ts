/**
 * The Hub's acquisition API: one place that knows the four routes, the twelve
 * states and the eleven structured failure codes.
 *
 * This is the Unified Wishlist's transport half. It sits beside the streaming
 * client rather than inside it because the two answer different questions —
 * one session is this listener's private audio for the next ninety seconds,
 * an acquisition is a standing request for something the library does not have
 * yet — but they share one connection, one token and one idea of what an error
 * is, so they share `bridgeRequest` too. Nothing here hardcodes an address:
 * the base URL and the device token come from the Bridge configuration the
 * listener already saved.
 *
 * Two rules run through the whole module, both earned.
 *
 * **Server text is never a status.** A state comes from `state`, an error from
 * `errorCode`, and both are matched against a closed set. SoulSync's prose —
 * the message that used to be searched for the word "failed" — is not read at
 * all, because a reworded sentence would otherwise silently change what the
 * app believes it owns. An unrecognised value is reported as `unknown`, which
 * keeps polling and never reports success.
 *
 * **A write is never retried blind.** Every Get carries a `clientRequestId`
 * the caller persisted *before* the call, so a lost response is recovered by
 * asking for that key (`findByClientRequestId`) instead of sending a second
 * acquisition. `bridgeRetryOnce` is used for reads only.
 */
import {
  ACQUISITION_CODES, BridgeError, bridgeRequest, bridgeRetryOnce,
  type BridgeConnection,
} from './client';

/** The four sources the Hub will look in. Anything else is not a provider we
 * can address, so a record naming one parses as unknown rather than as a hint. */
type AcquisitionProvider = 'spotify' | 'deezer' | 'itunes' | 'musicbrainz';

/**
 * The hub's own identity, as `/v1/health` reports it.
 *
 * Checked rather than assumed. Another bridge speaking the same protocol is not
 * this hub, and a Get addressed to something with no acquisition pipeline behind
 * it fails in a way the listener cannot act on. It is echoed in the payload so a
 * stored record says which service it was sent to even after the connection
 * underneath it has changed.
 */
export const UNIFIED_HUB_SERVER_ID = 'arrsuite-hub';

const PROVIDERS = new Set<string>(['spotify', 'deezer', 'itunes', 'musicbrainz']);

/**
 * The lifecycle the Hub reports for an acquired track.
 *
 * `unknown` is not a Hub state: it is what this client says when the response
 * carried a state it does not recognise. It is deliberately *not* terminal, so
 * an unrecognised value keeps being polled instead of freezing a row in a
 * reading nobody chose.
 */
export type AcquisitionState =
  | 'accepted' | 'searching' | 'adding' | 'starting' | 'queued' | 'downloading'
  | 'importing' | 'scanning' | 'available'
  | 'needs_reconciliation' | 'failed' | 'cancelled'
  | 'unknown';

/**
 * What the Hub is standing on when it says `available`.
 *
 * `providerId` — a source identifier matched the library's own.
 * `importPath` — the acquired file is at a path the Hub checked. That attests
 * the file exists, not that it is the right recording: no audio fingerprint is
 * involved, and nothing downstream should read it as one.
 */
export type AvailabilityEvidence = 'providerId' | 'importPath';

/**
 * Every failure the Hub may report, as a code rather than as a sentence.
 *
 * `DOWNLOAD_START_UNCERTAIN`, `JOB_STATE_UNAVAILABLE` and
 * `UPSTREAM_OUTCOME_UNKNOWN` are *reconciliation* failures: something may be
 * running, and the honest response is to look again rather than to offer the
 * same Get. `SOURCE_NOT_FOUND` and `DOWNLOAD_FAILED` are definitive. Surfacing
 * a definitive error as a retry and a reconciliation as an error are both
 * wrong in opposite directions, so the distinction lives in the codes, not in
 * the caller's mood. See `isDefinitiveAcquisitionError`.
 */
export const ACQUISITION_ERROR_CODES = [
  'SOURCE_NOT_FOUND',
  'SOURCE_MISMATCH',
  'SOURCE_AMBIGUOUS',
  'LIBRARY_UNAVAILABLE',
  'LIBRARY_IDENTITY_UNVERIFIED',
  'IMPORT_PATH_UNVERIFIED',
  'JOB_STATE_UNAVAILABLE',
  'ALREADY_OWNED_UNVERIFIED',
  'DOWNLOAD_FAILED',
  'DOWNLOAD_START_UNCERTAIN',
  'UPSTREAM_OUTCOME_UNKNOWN',
  // Reported by the API itself rather than by an acquisition record.
  'IDEMPOTENCY_CONFLICT',
] as const;

export type AcquisitionErrorCode = typeof ACQUISITION_ERROR_CODES[number];

/**
 * The codes that mean "this is over, nothing is coming".
 *
 * The other six leave an outcome genuinely unknown, and a row that says
 * *failed* over one of those invites a second Get for a file that is already
 * on its way.
 */
const DEFINITIVE_ERRORS = new Set<string>([
  'SOURCE_NOT_FOUND', 'SOURCE_MISMATCH', 'SOURCE_AMBIGUOUS', 'LIBRARY_UNAVAILABLE',
  'DOWNLOAD_FAILED', 'IDEMPOTENCY_CONFLICT',
]);

export const isDefinitiveAcquisitionError = (code: unknown): boolean => typeof code === 'string' && DEFINITIVE_ERRORS.has(code);

/** States the Hub will not leave. Polling stops on these. */
const TERMINAL_STATES = new Set<string>(['available', 'failed', 'cancelled']);

export const isTerminalAcquisitionState = (state: AcquisitionState): boolean =>
  TERMINAL_STATES.has(state);

/**
 * How often one acquisition should be re-read, in ms, or 0 to stop.
 *
 * Five seconds while the Hub is working, twenty while it is waiting on
 * something that moves on a human timescale — a Jellyfin scan and a
 * reconciliation both settle in minutes, and asking either every five seconds
 * buys nothing. Terminal means no timer at all.
 */
export function acquisitionPollIntervalMs(state: AcquisitionState): number {
  if (isTerminalAcquisitionState(state)) return 0;
  if (state === 'scanning' || state === 'needs_reconciliation') return 20_000;
  return 5_000;
}

/** The §3 payload, exactly. */
export interface AcquisitionRequest {
  clientRequestId: string;
  /** The Hub's own id, as `/v1/health` reported it. Echoing it back is what
   * keeps a Get pointed at the service the capability check cleared. */
  serverId: string;
  provider: AcquisitionProvider;
  trackId: string;
  title: string;
  artists: string[];
  albumId?: string;
  album?: string;
  durationMs?: number;
  musicBrainzRecordingId?: string;
  isrc?: string;
}

export interface Acquisition {
  acquisitionId: string;
  clientRequestId: string;
  provider: AcquisitionProvider | 'unknown';
  trackId: string;
  title: string;
  artists: string[];
  album?: string;
  state: AcquisitionState;
  /** 0–100 while a transfer is running. Absent is "not reported", not zero. */
  progress?: number;
  errorCode?: AcquisitionErrorCode;
  availabilityEvidence?: AvailabilityEvidence;
  /** Unix ms the Hub last moved this record, when it says. */
  updatedAt?: number;
}

/** What a confirmed Get came back as. */
type Acception =
  /** 202: registered and working. */
  | { kind: 'accepted'; acquisition: Acquisition }
  /** 200 with `created: false`, or a 409 `ALREADY_REQUESTED`: the same key was
   * already known, and this is the record that has been there. */
  | { kind: 'duplicate'; acquisition: Acquisition };

/** An id addressed into a path segment: bounded, opaque, no separators. */
const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

const isId = (value: unknown): value is string => typeof value === 'string' && ID_PATTERN.test(value);

const knownState = (value: unknown): AcquisitionState => {
  switch (value) {
    case 'accepted': case 'searching': case 'adding': case 'starting': case 'queued':
    case 'downloading': case 'importing': case 'scanning': case 'available':
    case 'needs_reconciliation': case 'failed': case 'cancelled':
      return value;
    default:
      return 'unknown';
  }
};

const knownProvider = (value: unknown): Acquisition['provider'] =>
  typeof value === 'string' && PROVIDERS.has(value) ? value as AcquisitionProvider : 'unknown';

const knownError = (value: unknown): AcquisitionErrorCode | undefined =>
  typeof value === 'string' && (ACQUISITION_ERROR_CODES as readonly string[]).includes(value)
    ? value as AcquisitionErrorCode : undefined;

const boundedText = (value: unknown, max: number): string =>
  typeof value === 'string' ? Array.from(value).slice(0, max).join('').trim() : '';

const progress = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : undefined;

/**
 * One Hub record, read as far as it can be trusted.
 *
 * Returns null for a record with no usable identity: an acquisition this
 * client cannot address later is worse than none, because it would show a row
 * that can never be polled or cancelled.
 *
 * `available` without evidence is demoted to `needs_reconciliation`. The Hub
 * certifies availability with `availabilityEvidence`, so a bare
 * `state: "available"` — or one naming an evidence kind from a future schema —
 * is not something to tell a listener they now own, in exactly the way a
 * downloader's "batch completed" was never proof of a playable file.
 */
export function parseAcquisition(value: unknown): Acquisition | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const acquisitionId = record.acquisitionId ?? record.id;
  if (!isId(acquisitionId)) return null;
  const clientRequestId = isId(record.clientRequestId) ? record.clientRequestId : '';
  const trackId = typeof record.trackId === 'string' ? Array.from(record.trackId).slice(0, 128).join('') : '';
  const rawArtists = Array.isArray(record.artists) ? record.artists : [];
  const state = knownState(record.state);
  const evidence = record.availabilityEvidence === 'providerId' || record.availabilityEvidence === 'importPath'
    ? record.availabilityEvidence : undefined;
  const errorCode = knownError(record.errorCode);
  return {
    acquisitionId,
    clientRequestId,
    provider: knownProvider(record.provider),
    trackId,
    title: boundedText(record.title, 240),
    artists: rawArtists.map(artist => boundedText(artist, 160)).filter((artist): artist is string => !!artist),
    ...(boundedText(record.album, 240) ? { album: boundedText(record.album, 240) } : {}),
    state: state === 'available' && !evidence ? 'needs_reconciliation' : state,
    ...(progress(record.progress ?? record.percentComplete) !== undefined
      ? { progress: progress(record.progress ?? record.percentComplete) } : {}),
    ...(errorCode ? { errorCode } : {}),
    ...(evidence ? { availabilityEvidence: evidence } : {}),
    ...(typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt) ? { updatedAt: record.updatedAt } : {}),
  };
}

/** Records in a list response, accepting either a wrapped or a bare array. */
function parseAcquisitions(value: unknown): Acquisition[] {
  const source = Array.isArray(value) ? value : (value as { acquisitions?: unknown })?.acquisitions;
  if (!Array.isArray(source)) return [];
  return source.map(parseAcquisition).filter((record): record is Acquisition => record !== null);
}

/**
 * `POST /v1/acquisitions` — the one place a Get becomes a network call.
 *
 * A transport failure is rethrown untouched, because the caller has already
 * persisted `clientRequestId` and the next read of that key is what resolves
 * the uncertainty; nothing here re-sends a request it cannot be sure was
 * delivered. `ALREADY_REQUESTED` is the one error that is answered rather than
 * raised, and it is answered with a read: the Hub says a record for this key
 * exists, so the client goes and finds it.
 *
 * `created: false` on a 200 arrives as a successful response, not an error, so
 * both halves of the dedupe case are decided by `status`.
 */
export async function requestAcquisition(
  connection: BridgeConnection, request: AcquisitionRequest,
): Promise<Acception> {
  const body = JSON.stringify(request);
  let response: Response;
  try {
    response = await bridgeRequest(connection, '/v1/acquisitions', { method: 'POST', body }, ACQUISITION_CODES);
  } catch (error) {
    if (error instanceof BridgeError && error.code === 'ALREADY_REQUESTED') {
      const [existing] = await findByClientRequestId(connection, request.clientRequestId);
      if (existing) return { kind: 'duplicate', acquisition: existing };
      // The conflict was reported but the record cannot be read back: report it
      // as the uncertainty it is rather than claiming the Get is registered.
      throw new BridgeError('ALREADY_REQUESTED', error.status);
    }
    throw error;
  }
  const parsed = parseAcquisition(await response.json().catch(() => null));
  if (!parsed) throw new BridgeError('INVALID_RESPONSE');
  return response.status === 202 ? { kind: 'accepted', acquisition: parsed } : { kind: 'duplicate', acquisition: parsed };
}

/** `GET /v1/acquisitions/{id}` — one record, read again. */
export async function getAcquisition(connection: BridgeConnection, acquisitionId: string): Promise<Acquisition> {
  const response = await bridgeRetryOnce(() =>
    bridgeRequest(connection, `/v1/acquisitions/${encodeURIComponent(acquisitionId)}`, {}, ACQUISITION_CODES));
  const parsed = parseAcquisition(await response.json().catch(() => null));
  if (!parsed) throw new BridgeError('INVALID_RESPONSE');
  return parsed;
}

/**
 * `GET /v1/acquisitions?clientRequestId=...` — the recovery read.
 *
 * Empty means the Hub has nothing for that key, which is the only way to know
 * a Get whose response was lost never arrived. It is not a licence to send the
 * request again from here: that decision belongs to the listener, who is
 * looking at the row this resolves.
 */
export async function findByClientRequestId(
  connection: BridgeConnection, clientRequestId: string,
): Promise<Acquisition[]> {
  if (!isId(clientRequestId)) return [];
  const response = await bridgeRetryOnce(() =>
    bridgeRequest(connection, `/v1/acquisitions?clientRequestId=${encodeURIComponent(clientRequestId)}`, {}, ACQUISITION_CODES));
  return parseAcquisitions(await response.json().catch(() => null));
}

/**
 * `POST /v1/acquisitions/{id}/cancel` — stop asking.
 *
 * Returns the record as the Hub now reports it, or null when it has nothing to
 * cancel. A 404 is that case rather than a failure: the listener asked for a
 * thing to stop and the Hub confirms it is not running.
 */
export async function cancelAcquisition(
  connection: BridgeConnection, acquisitionId: string,
): Promise<Acquisition | null> {
  try {
    const response = await bridgeRequest(connection, `/v1/acquisitions/${encodeURIComponent(acquisitionId)}/cancel`,
      { method: 'POST' }, ACQUISITION_CODES);
    const parsed = parseAcquisition(await response.json().catch(() => null));
    // A hub that answers with no body has still cancelled it; the caller's next
    // read says what the state is, so the absence is reported rather than
    // invented.
    return parsed ?? null;
  } catch (error) {
    if (error instanceof BridgeError && error.code === 'NOT_FOUND') return null;
    throw error;
  }
}
