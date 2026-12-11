/**
 * What a want remembers about a Get it sent to the Unified Hub.
 *
 * Split out of `wantsSlice` because it is the one part of a want that is a
 * claim about a server rather than a note by the listener. The slice's rule is
 * save-only — no reducer here reaches the network either — but these records
 * exist precisely so that a network call can be *survived*: written before the
 * request leaves the phone, read back after it comes or does not come.
 *
 * Kept separate from the downloader's `jobRef` for the same reason the two are
 * kept apart on screen: a batch job is the downloader's own bookkeeping, and a
 * Hub acquisition is one record per track. A want may have either, both, or
 * neither, and `features/wants/jobStatus` decides which one a row reports.
 */
import { createAction, type PayloadAction } from '@reduxjs/toolkit';
import type { LocalId } from '@/domain/identity/LocalId';
import type {
  AcquisitionErrorCode,
  AcquisitionRequest,
  AcquisitionState,
  AvailabilityEvidence,
} from '@/providers/integration/externalStreaming/acquisitions';

type ServerRef = { serverId: string };
type WantRef = ServerRef & { localId: LocalId };
/** Confirming a Get for one want: its tracks, each under its own key. */
interface RecordGetPayload extends WantRef { startedAt: number; acquisitions: WantAcquisition[]; }
/** One poll's answer, for however many of a want's tracks it spoke for. */
interface ResolveGetPayload extends WantRef { acquisitions: WantAcquisition[]; }

/**
 * One track this want asked the Hub to acquire, and what the Hub has said since.
 *
 * The payload itself is stored rather than a summary of it, and that is the
 * point: an idempotency key only buys recovery if the request it belongs to can
 * be repeated *identically* after a lost response, so the record carries the
 * address it was sent to. A row that remembered the key but not the payload
 * could only ask a different question under an old key, which is precisely what
 * the hub answers with `IDEMPOTENCY_CONFLICT`.
 *
 * `state` is the hub's lifecycle plus one value that is never the hub's:
 * `submitting`, written before the first attempt to reach it. A Get whose
 * response never arrived is genuinely uncertain, and a local state saying so is
 * the difference between recovering it and duplicating it.
 */
export interface WantAcquisition {
  request: AcquisitionRequest;
  /** The hub's own id for the record, learned from a response. Absent until then. */
  acquisitionId?: string;
  state: AcquisitionState | 'submitting';
  /** 0-100, only while a transfer is running and the hub reports one. */
  progress?: number;
  errorCode?: AcquisitionErrorCode;
  availabilityEvidence?: AvailabilityEvidence;
  /** Unix ms of the last observation that changed anything. */
  updatedAt: number;
}

/**
 * One confirmed Get, as the want remembers it.
 *
 * A list rather than a record because an album is asked for one track at a
 * time, each under its own `clientRequestId`: that is the only way the hub's
 * per-track lifecycle can be reported back, and the aggregated state a row
 * shows is derived from these rather than stored beside them, so a track that
 * arrives cannot leave the album saying it is still downloading.
 */
export interface WantGetRecord {
  /** Unix ms the confirmation was recorded — the batch's own timestamp. */
  startedAt: number;
  acquisitions: WantAcquisition[];
}

/**
 * The shape of a stored want these handlers touch.
 *
 * Declared structurally rather than imported from `wantsSlice` so the
 * dependency runs one way: the slice wires these handlers into its own state and
 * knows everything about a want, and this module knows only that a want can
 * carry a Get. Importing the other direction would make the two files one cycle.
 */
interface WantRecordHolder {
  localId: LocalId;
  get?: WantGetRecord;
  updatedAt: number;
}

interface WantsMap {
  byServer: Record<string, WantRecordHolder[]>;
}

const findWant = (state: WantsMap, ref: WantRef): WantRecordHolder | undefined =>
  (state.byServer[ref.serverId] ?? []).find(want => want.localId === ref.localId);

/**
 * Record a confirmed Get before it is sent.
 *
 * The whole payload is written in the caller's `dispatch`, which happens before
 * the first byte leaves the phone, because that ordering is the entire point:
 * the idempotency key has to outlive the request it belongs to. A Get for a
 * track already in this want's record replaces it — a new attempt after
 * `failed` or `cancelled` arrives with a new key, and keeping the old one
 * beside it would leave the row able to report two lifecycles for the same
 * track and no way to choose between them.
 */
export const recordWantGet = createAction<RecordGetPayload>('wants/recordWantGet');

export function applyRecordWantGet(state: WantsMap, action: PayloadAction<RecordGetPayload>) {
  const { serverId, localId, startedAt, acquisitions } = action.payload;
  const wants = state.byServer[serverId];
  const want = findWant(state, { serverId, localId });
  if (!wants || !want) return;
  const merged = [...(want.get?.acquisitions ?? [])];
  for (const acquisition of acquisitions) {
    const at = merged.findIndex(current => current.request.trackId === acquisition.request.trackId);
    if (at === -1) merged.push(acquisition);
    else merged[at] = acquisition;
  }
  state.byServer[serverId] = wants.map(current => current === want
    ? {
      ...current,
      get: { startedAt: current.get?.startedAt ?? startedAt, acquisitions: merged },
      updatedAt: Date.now(),
    }
    : current);
}

/**
 * Fold what the Hub now says into a want's Get.
 *
 * Merge rather than replace, keyed by `clientRequestId` and falling back to
 * `trackId`: one poll answers for one track of an album, and a read that rewrote
 * the whole record would drop the eleven tracks that are still running. An
 * observation for something this want never asked for is ignored rather than
 * adopted — a want is not a log of everything the Hub happens to know. The
 * payload is taken from what was recorded, never from the response, so a hub
 * that renames a track cannot change what this device asked for.
 */
export const resolveWantGet = createAction<ResolveGetPayload>('wants/resolveWantGet');

export function applyResolveWantGet(state: WantsMap, action: PayloadAction<ResolveGetPayload>) {
  const { serverId, localId, acquisitions } = action.payload;
  const wants = state.byServer[serverId];
  const record = findWant(state, { serverId, localId })?.get;
  if (!wants || !record) return;
  const merged = [...record.acquisitions];
  let changed = false;
  for (const observed of acquisitions) {
    const at = merged.findIndex(current =>
      current.request.clientRequestId === observed.request.clientRequestId
      || (!!observed.request.trackId && current.request.trackId === observed.request.trackId));
    if (at === -1) continue;
    merged[at] = { ...merged[at], ...observed, request: merged[at].request };
    changed = true;
  }
  if (!changed) return;
  state.byServer[serverId] = wants.map(current => current.get === record
    ? { ...current, get: { ...record, acquisitions: merged }, updatedAt: Date.now() }
    : current);
}

/**
 * Forget a want's Get, leaving the want.
 *
 * A cancelled acquisition is still an acquisition the listener asked about, so
 * cancelling does not call this; it is for the row that offers "ask again",
 * where the next tap will start a batch under new keys and the old lifecycles
 * would otherwise be shown beside it.
 */
export const clearWantGet = createAction<WantRef>('wants/clearWantGet');

export function applyClearWantGet(state: WantsMap, action: PayloadAction<WantRef>) {
  const { serverId, localId } = action.payload;
  const wants = state.byServer[serverId];
  const want = findWant(state, { serverId, localId });
  if (!wants || !want?.get) return;
  state.byServer[serverId] = wants.map(current => {
    if (current !== want) return current;
    const { get: _get, ...rest } = current;
    return { ...rest, updatedAt: Date.now() };
  });
}

/**
 * A stored acquisition this version can act on: it knows what was asked, and
 * under which key. Anything else is dropped rather than guessed at, because a
 * record with no key can be neither polled nor recovered, and would show as a
 * Get the listener cannot cancel.
 */
function isReadable(acquisition: WantAcquisition | undefined): acquisition is WantAcquisition {
  return !!acquisition
    && !!acquisition.request
    && typeof acquisition.request.clientRequestId === 'string'
    && typeof acquisition.request.trackId === 'string';
}

/**
 * v1 stamps album wants with the page they came from and adds `get`.
 *
 * Both halves are additive: nothing a listener saved is dropped, and a want from
 * before this version is simply missing a field nothing reads unless a Get was
 * asked for it. The origin fix is a correction rather than a schema change —
 * every want stored under `artist-page` with `unit: 'album'` came from the album
 * screen, because the artist screen only ever saved units of type `artist` — so
 * the pair identifies the ones to move without touching the rest.
 *
 * A `get` that is not readable is removed rather than repaired. A want is the
 * listener's own note and must survive; a Get record is a claim about a server,
 * and a claim this version cannot interpret is one it should not display.
 */
export function migrateWants(state: unknown): unknown {
  const stored = state as { byServer?: Record<string, unknown> } | null;
  const byServer = stored?.byServer;
  if (!byServer || typeof byServer !== 'object') return state;
  const migrated: Record<string, unknown[]> = {};
  for (const [serverId, wants] of Object.entries(byServer)) {
    if (!Array.isArray(wants)) continue;
    migrated[serverId] = (wants as WantRecordHolder[]).map(want => {
      const stored = want as WantRecordHolder & { unit?: string; origin?: string };
      const corrected: WantRecordHolder & { unit?: string; origin?: string } =
        stored.unit === 'album' && stored.origin === 'artist-page'
          ? { ...stored, origin: 'album-page' }
          : stored;
      const record = corrected.get;
      const acquisitions = record?.acquisitions.filter(isReadable) ?? [];
      if (!record || typeof record.startedAt !== 'number' || acquisitions.length === 0) {
        const { get: _unreadable, ...withoutGet } = corrected;
        return withoutGet;
      }
      return { ...corrected, get: { startedAt: record.startedAt, acquisitions } };
    });
  }
  return { ...stored, byServer: migrated };
}
