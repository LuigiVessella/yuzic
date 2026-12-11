/**
 * Turning a confirmed Get into an acquisition the hub has.
 *
 * The one place in the app that sends `POST /v1/acquisitions`. It is a module and
 * not a component because the ordering it enforces is the entire contract: the
 * idempotency key is written to storage *before* the first byte leaves the
 * phone, and what is written is the payload itself, so a response that never
 * arrives can be recovered by reading that key back rather than by asking
 * again and hoping the hub dedupes for us.
 *
 * Two things this deliberately does not do.
 *
 * **It never retries a write.** A transport failure leaves the record
 * `submitting`, and `useHubWants` turns that into an answer by *reading*. A
 * blind retry is how one confirmed Get becomes two acquisitions of the same
 * track, which is the failure the key exists to prevent.
 *
 * **It never builds a Get it cannot address.** A want with only a title, or
 * only an ISRC, has no provider identity, and §3 of the brief is explicit that
 * such a Want must still work as a Want. So those items are counted and skipped
 * rather than searched, and the row keeps saying "saved".
 */
import type { ExternalIds } from '@/domain/identity/ExternalIds';
import type { LocalId } from '@/domain/identity/LocalId';
import type { Song } from '@/domain/entities/Song';
import { BridgeError, type BridgeConnection } from '@/providers/integration/externalStreaming/client';
import {
  ACQUISITION_ERROR_CODES,
  cancelAcquisition,
  findByClientRequestId,
  isTerminalAcquisitionState,
  requestAcquisition,
  UNIFIED_HUB_SERVER_ID,
  type Acquisition,
  type AcquisitionErrorCode,
  type AcquisitionRequest,
} from '@/providers/integration/externalStreaming/acquisitions';
import { providerIdentityOf } from '@/providers/integration/externalStreaming/providerIdentity';
import { recordWantGet, resolveWantGet, type WantAcquisition } from '@/state/redux/slices/wantsGet';

/** One track a confirmed Get covers, with whatever identity its source gave. */
export interface HubGetItem {
  title: string;
  artist: string;
  album?: string;
  albumId?: string;
  durationMs?: number;
  externalIds?: ExternalIds;
}

/**
 * An album's songs as the items one confirmation covers.
 *
 * The hub acquires a track and never an album, so an album Get is this list and
 * nothing else. A song with no provider id stays in the list rather than being
 * filtered out here: `planHubGet` is what decides addressability, and it counts
 * what it skipped, which is the only reason the sheet can say "some tracks have
 * no reference" instead of quietly asking for fewer.
 */
export function hubItemsFromSongs(
  album: { title: string; artist: { name: string } }, songs: readonly Song[],
): HubGetItem[] {
  return songs.map(song => ({
    title: song.title,
    artist: song.artist.name || album.artist.name,
    album: album.title,
    ...(song.durationSeconds > 0 ? { durationMs: song.durationSeconds * 1000 } : {}),
    ...(song.externalIds ? { externalIds: song.externalIds } : {}),
  }));
}

interface HubGetPlan {
  acquisitions: WantAcquisition[];
  /** Items with nothing addressable about them, which therefore get no Get. */
  unaddressable: number;
}

type MaybeRandomUuid = { randomUUID?: () => string };

/**
 * The key for one confirmed Get.
 *
 * A UUID when the runtime has one; a timestamp plus randomness when it does not.
 * React Native's `crypto` is not guaranteed to carry `randomUUID`, and a key
 * that collides would silently merge two different wants, so the fallback keeps
 * the random half wide rather than short.
 */
function newClientRequestId(): string {
  const provider: MaybeRandomUuid | undefined = typeof crypto === 'undefined' ? undefined : crypto;
  if (typeof provider?.randomUUID === 'function') return provider.randomUUID();
  const randomness = Array.from({ length: 4 }, () => Math.floor(Math.random() * 0x100000000).toString(36)).join('-');
  return `${Date.now().toString(36)}-${randomness}`;
}

/** A display credit line is a list to the hub; it is stored as one string. */
function artistList(artist: string): string[] {
  return artist.split(/[,/;]| feat\. | ft\. /i)
    .map(name => name.trim().slice(0, 160))
    .filter(Boolean)
    .slice(0, 8);
}

/**
 * The payloads for one confirmation, with their keys, before anything is sent.
 *
 * Pure and given the clock so a test can assert the whole shape: distinct keys
 * per track of an album, no entry at all for an item with no provider identity,
 * and every entry stamped `submitting` — the state that says "this phone asked,
 * and does not yet know what came of it".
 */
export function planHubGet(
  items: readonly HubGetItem[], hubServerId = UNIFIED_HUB_SERVER_ID, now = Date.now()
): HubGetPlan {
  const acquisitions: WantAcquisition[] = [];
  let unaddressable = 0;
  for (const item of items) {
    const identity = providerIdentityOf(item.externalIds);
    if (!identity) {
      unaddressable += 1;
      continue;
    }
    const request: AcquisitionRequest = {
      clientRequestId: newClientRequestId(),
      serverId: hubServerId,
      provider: identity.provider,
      trackId: identity.trackId,
      title: item.title,
      artists: artistList(item.artist),
      ...(item.albumId ? { albumId: item.albumId } : {}),
      ...(item.album ? { album: item.album } : {}),
      ...(item.durationMs && item.durationMs > 0 ? { durationMs: item.durationMs } : {}),
      ...(identity.musicBrainzRecordingId ? { musicBrainzRecordingId: identity.musicBrainzRecordingId } : {}),
      ...(identity.isrc ? { isrc: identity.isrc } : {}),
    };
    acquisitions.push({ request, state: 'submitting', updatedAt: now });
  }
  return { acquisitions, unaddressable };
}

/** The record as the hub now describes it, in the shape the want stores. */
function observed(request: AcquisitionRequest, record: Acquisition, now: number): WantAcquisition {
  return {
    request,
    acquisitionId: record.acquisitionId,
    state: record.state,
    ...(record.progress !== undefined ? { progress: record.progress } : {}),
    ...(record.errorCode ? { errorCode: record.errorCode } : {}),
    ...(record.availabilityEvidence ? { availabilityEvidence: record.availabilityEvidence } : {}),
    updatedAt: now,
  };
}

/**
 * What a refused attempt does to the record.
 *
 * A code from the hub's own closed set is an answer: the acquisition was
 * considered and rejected, so it is `failed` and the row can say why. Anything
 * else — no connection, a timeout, a 5xx, a body this version cannot parse — is
 * not an answer, and pretending otherwise is how a listener ends up with two
 * copies of a song. Those leave `submitting` alone for the watcher to resolve.
 */
export function hubRefusalFor(request: AcquisitionRequest, error: unknown, now: number): WantAcquisition | null {
  const code = error instanceof BridgeError ? error.code : undefined;
  if (!code) return null;
  if ((ACQUISITION_ERROR_CODES as readonly string[]).includes(code)) {
    return { request, state: 'failed', errorCode: code as AcquisitionErrorCode, updatedAt: now };
  }
  // A route that does not exist will not start existing while we keep asking.
  if (code === 'NOT_FOUND') return { request, state: 'failed', updatedAt: now };
  return null;
}

interface HubGetOutcome {
  /** Confirmed as newly registered by the hub. */
  accepted: number;
  /** The hub already had this key; the existing record is now the want's. */
  duplicate: number;
  /** Still `submitting` — asked, unanswered. Recovered by reading, not by asking twice. */
  unresolved: number;
  /** Skipped because nothing about them could be addressed. */
  unaddressable: number;
  /** The hub refused outright. */
  failed: number;
}

/** Narrower than redux's `Dispatch`, which would accept any action at all. */
type GetDispatch = (action: ReturnType<typeof recordWantGet> | ReturnType<typeof resolveWantGet>) => unknown;

/**
 * Send one confirmed Get.
 *
 * One track, or every track of an album, in one batch under one `startedAt`.
 * The writes are sequential rather than parallel: a hub that is reachable
 * answers twelve POSTs happily but a hub that is not will spend twelve timeouts,
 * and an album is more useful arriving in order than all at once.
 *
 * The caller has already checked the two things that make a Get legitimate —
 * capability (`useHubStatus`) and the listener's own confirmation (the review
 * sheet) — and keeps the want saved whatever this returns.
 */
export async function sendHubGet(input: {
  connection: BridgeConnection;
  /** Which want this batch belongs to, in that server's list. */
  serverId: string;
  localId: LocalId;
  items: readonly HubGetItem[];
  dispatch: GetDispatch;
  hubServerId?: string;
  now?: () => number;
}): Promise<HubGetOutcome> {
  const clock = input.now ?? Date.now;
  const startedAt = clock();
  const plan = planHubGet(input.items, input.hubServerId, startedAt);
  const outcome: HubGetOutcome = {
    accepted: 0, duplicate: 0, unresolved: 0, failed: 0, unaddressable: plan.unaddressable,
  };
  if (plan.acquisitions.length === 0) return outcome;

  // Persisted first, and the ordering is not an optimisation: everything about
  // recovering a lost response depends on this write having happened.
  input.dispatch(recordWantGet({
    serverId: input.serverId,
    localId: input.localId,
    startedAt,
    acquisitions: plan.acquisitions,
  }));

  for (const pending of plan.acquisitions) {
    try {
      const acception = await requestAcquisition(input.connection, pending.request);
      outcome[acception.kind === 'accepted' ? 'accepted' : 'duplicate'] += 1;
      input.dispatch(resolveWantGet({
        serverId: input.serverId,
        localId: input.localId,
        acquisitions: [observed(pending.request, acception.acquisition, clock())],
      }));
    } catch (error) {
      const refusal = hubRefusalFor(pending.request, error, clock());
      if (refusal) {
        outcome.failed += 1;
        input.dispatch(resolveWantGet({
          serverId: input.serverId, localId: input.localId, acquisitions: [refusal],
        }));
      } else {
        outcome.unresolved += 1;
      }
    }
  }
  return outcome;
}

/** The record for a track the hub has, in the shape the want stores. */
export function hubAcquisitionFor(
  want: { get?: { acquisitions: WantAcquisition[] } }, record: Acquisition, now: number
): WantAcquisition | null {
  const request = want.get?.acquisitions.find(current =>
    current.acquisitionId === record.acquisitionId
    || (!!record.clientRequestId && current.request.clientRequestId === record.clientRequestId)
    || (!!record.trackId && current.request.trackId === record.trackId))?.request;
  // An observation about something this want never asked for stays out of it.
  return request ? observed(request, record, now) : null;
}

/** Which want an observation belongs to: one entry in one server's list. */
export interface WantResolve { serverId: string; localId: LocalId; }

/**
 * How long a Get may sit unanswered before it is looked up, and - only once the
 * hub has demonstrably never heard of it - sent again.
 *
 * Not a retry timer. A write whose response was lost may or may not have landed,
 * and the hub is asked which first; this only bounds how long a row is left
 * saying "we don't know yet" before finding out.
 */
export const RESUBMIT_AFTER_MS = 60_000;

type ResolveDispatch = (action: ReturnType<typeof resolveWantGet>) => unknown;

/**
 * Send the identical payload again, under the identical key.
 *
 * Only ever called after the hub has said it holds nothing for that key, which
 * is what makes this a recovery rather than the duplicate the contract forbids:
 * the first attempt demonstrably never became a record. The payload is taken from
 * the stored request rather than rebuilt from the entity, so a track whose
 * catalogue metadata changed in the meantime is still asked for the way it was
 * first asked for — a different payload under a used key is an
 * `IDEMPOTENCY_CONFLICT`, and the listener would hear about a failure they did
 * not cause.
 */
export async function resubmitHubGet(
  connection: BridgeConnection, ref: WantResolve, acquisition: WantAcquisition,
  dispatch: ResolveDispatch, now = Date.now(),
): Promise<void> {
  try {
    const acception = await requestAcquisition(connection, acquisition.request);
    dispatch(resolveWantGet({
      ...ref, acquisitions: [observed(acquisition.request, acception.acquisition, now)],
    }));
  } catch (error) {
    const refusal = hubRefusalFor(acquisition.request, error, now);
    if (refusal) dispatch(resolveWantGet({ ...ref, acquisitions: [refusal] }));
  }
}

/**
 * Whether the hub holds a record for a Get whose answer never came back.
 *
 * Three answers, not two, because "I cannot look" and "there is nothing there"
 * must not produce the same row. A lookup that failed leaves the record for the
 * watcher to settle; a lookup that came back empty is proof the hub never
 * received it, which is the only thing that makes cancelling a `submitting` Get
 * honest rather than a guess.
 */
type LostLookup =
  | { status: 'unreachable' }
  | { status: 'absent' }
  | { status: 'found'; acquisitionId: string };

async function lookupLostRequest(
  connection: BridgeConnection, request: AcquisitionRequest,
): Promise<LostLookup> {
  try {
    const [record] = await findByClientRequestId(connection, request.clientRequestId);
    return record ? { status: 'found', acquisitionId: record.acquisitionId } : { status: 'absent' };
  } catch {
    return { status: 'unreachable' };
  }
}

/**
 * Stop asking, for every track of a want the hub was working on.
 *
 * Cancel is per acquisition, so an album's Get is twelve calls and the row's
 * state is whatever they left behind, derived rather than asserted. A track the
 * hub has an id for is cancelled at the hub; a track still `submitting` is looked
 * up first, because cancelling the *idea* of a request is how a listener ends up
 * with a file they stopped asking for arriving anyway. Returns how many tracks are
 * now settled, so the caller can say nothing when the answer was "not yet".
 */
export async function cancelHubGet(input: {
  connection: BridgeConnection;
  ref: WantResolve;
  want: { get?: { acquisitions: WantAcquisition[] } };
  dispatch: ResolveDispatch;
  now?: () => number;
}): Promise<number> {
  const clock = input.now ?? Date.now;
  const open = (input.want.get?.acquisitions ?? []).filter(acquisition =>
    acquisition.state === 'submitting' || !isTerminalAcquisitionState(acquisition.state));
  let settled = 0;
  for (const acquisition of open) {
    // A record the hub already gave an id for needs no looking up. A `submitting`
    // one does: cancelling a request that did land would leave an acquisition
    // running under a row that says it was stopped, and the only way to tell that
    // a `submitting` Get never arrived is to ask the hub whether it did.
    const lookup = acquisition.acquisitionId
      ? { status: 'found' as const, acquisitionId: acquisition.acquisitionId }
      : await lookupLostRequest(input.connection, acquisition.request);
    if (lookup.status === 'unreachable') continue;
    if (lookup.status === 'found') {
      let record: Acquisition | null;
      try {
        record = await cancelAcquisition(input.connection, lookup.acquisitionId);
      } catch {
        // The hub would not answer. That is not the same as there being nothing
        // running, so the record stays as it was and the watcher resolves it.
        continue;
      }
      // `null` is the hub's own 404: it had nothing to stop.
      if (record) {
        input.dispatch(resolveWantGet({
          ...input.ref, acquisitions: [observed(acquisition.request, record, clock())],
        }));
        settled += 1;
        continue;
      }
    }
    input.dispatch(resolveWantGet({
      ...input.ref,
      acquisitions: [{ ...acquisition, state: 'cancelled', updatedAt: clock() }],
    }));
    settled += 1;
  }
  return settled;
}
