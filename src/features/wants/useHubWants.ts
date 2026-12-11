/**
 * Reading the hub's answers back into the wishlist.
 *
 * A want's Get record says what this phone asked; only the hub knows what came of
 * it. This is the half that finds out, and it is one app-level watcher rather than
 * a timer per row because the rows are many and the connection is one: twelve
 * tracks of an album, each with its own record, read on their own schedule
 * through a single loop that stops when nothing is running any more.
 *
 * The cadence comes from the hub's lifecycle - five seconds while it is working,
 * twenty while it waits on a library scan or a reconciliation, never once a record
 * is terminal. When the app is backgrounded or the network is down the loop is
 * simply not running, and because each record's schedule is derived from its own
 * `updatedAt` rather than from a mounted timer, the next launch resumes where it
 * left off instead of waiting out a fresh interval. That is the recovery: the
 * phone does not have to have been awake.
 *
 * One case is not a read. A Get recorded but never answered is resolved by looking
 * that key up, and if the hub says it has nothing, the request demonstrably never
 * landed - which is the only evidence that justifies sending it again. An uncertain
 * state is never answered by guessing.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { log } from '@/features/diagnostics/log';
import { useAppActive } from '@/features/connectivity/useAppActive';
import { useIsOffline } from '@/features/connectivity/useIsOffline';
import { useBridgeConnection } from '@/features/external-streaming/useBridgeConnection';
import { useHubStatus } from '@/features/external-streaming/useHubStatus';
import { usePollWhile } from '@/state/query/usePollWhile';
import type { BridgeConnection } from '@/providers/integration/externalStreaming/client';
import {
  acquisitionPollIntervalMs,
  findByClientRequestId,
  getAcquisition,
  isTerminalAcquisitionState,
} from '@/providers/integration/externalStreaming/acquisitions';
import { selectActiveServerId } from '@/state/redux/selectors/serversSelectors';
import { selectWantsForActiveServer } from '@/state/redux/selectors/wantsSelectors';
import { resolveWantGet, type WantAcquisition } from '@/state/redux/slices/wantsGet';
import type { Want } from '@/state/redux/slices/wantsSlice';
import {
  hubAcquisitionFor,
  RESUBMIT_AFTER_MS,
  resubmitHubGet,
  type WantResolve,
} from './hubGet';
import { hubPollIntervalMs } from './jobStatus';

/** The heartbeat. Each record decides for itself whether it is due. */
const TICK_MS = 5_000;

/** A hub that refused a read is asked again slowly, whatever its state says. */
const BACKOFF_MS = 30_000;

/**
 * How many records one pass may read.
 *
 * An album is a dozen tracks and a dozen reads every five seconds is a request
 * storm over a connection that may be a phone's hotspot. The states move slowly
 * compared to that: reading six per pass still revisits every track of an album
 * twice a minute, which is plenty for a badge.
 */
const READS_PER_PASS = 6;

const keyOf = (acquisition: WantAcquisition): string => acquisition.request.clientRequestId;

/** How soon this record should be looked at again. */
function nextReadMs(acquisition: WantAcquisition): number {
  return acquisition.state === 'submitting' ? TICK_MS : acquisitionPollIntervalMs(acquisition.state);
}

const isLive = (acquisition: WantAcquisition): boolean =>
  acquisition.state === 'submitting' || !isTerminalAcquisitionState(acquisition.state);

const pendingFor = (want: Want): WantAcquisition[] => want.get?.acquisitions.filter(isLive) ?? [];

interface ReadInput {
  connection: BridgeConnection;
  ref: WantResolve;
  schedule: (clientRequestId: string, delayMs: number) => void;
  dispatch: (action: ReturnType<typeof resolveWantGet>) => unknown;
}

/**
 * One record, read once.
 *
 * Dispatches whatever it learned and nothing otherwise: an observation that
 * matches no track this want asked for is dropped by `hubAcquisitionFor`, which is
 * the correct outcome rather than a failure worth reporting.
 */
async function readOne(input: ReadInput, want: Want, acquisition: WantAcquisition): Promise<void> {
  const { connection, ref, dispatch } = input;
  const now = Date.now();
  const recordFor = (record: Parameters<typeof hubAcquisitionFor>[1]): void => {
    const observed = hubAcquisitionFor(want, record, now);
    if (observed) dispatch(resolveWantGet({ ...ref, acquisitions: [observed] }));
  };

  if (acquisition.state === 'submitting' || !acquisition.acquisitionId) {
    const records = await findByClientRequestId(connection, keyOf(acquisition));
    const record = records.find(candidate => candidate.clientRequestId === keyOf(acquisition)) ?? records[0];
    if (record) {
      recordFor(record);
      return;
    }
    // Nothing for the key. The hub never got the Get, so asking once more is a
    // recovery rather than a duplicate - and the schedule below makes sure that
    // asking is not repeated every five seconds if the answer keeps being no.
    if (now - acquisition.updatedAt < RESUBMIT_AFTER_MS) return;
    input.schedule(keyOf(acquisition), RESUBMIT_AFTER_MS);
    await resubmitHubGet(connection, ref, acquisition, dispatch);
    return;
  }

  recordFor(await getAcquisition(connection, acquisition.acquisitionId));
}

/**
 * Keeps a want's Hub Get record honest about what the hub is doing.
 *
 * Mount once, beside the arrival watcher: that one resolves wants that *arrived*,
 * this one resolves gets that are still running. Neither drives a downloader, and
 * neither runs without a bridge configured and capability the hub itself has
 * granted - a bridge that is not the hub has nothing to read back.
 */
export function useHubWants(): void {
  const dispatch = useDispatch();
  const connection = useBridgeConnection();
  const serverId = useSelector(selectActiveServerId);
  const wants = useSelector(selectWantsForActiveServer);
  const isAppActive = useAppActive();
  const isOffline = useIsOffline();
  const { status } = useHubStatus();

  const watching = useMemo(() => wants.filter(want => hubPollIntervalMs(want.get) !== null), [wants]);
  const running = !!connection && !!serverId && isAppActive && !isOffline
    && status.access === 'enabled' && watching.length > 0;
  const tick = usePollWhile(running, TICK_MS);

  /**
   * When each key may next be read.
   *
   * Seeded from the records themselves rather than from a mounted timer, so a
   * process that was killed mid-download resumes on its own schedule: a record
   * last touched an hour ago is due the moment the app is open again.
   */
  const dueAtRef = useRef<Record<string, number>>({});
  const busyRef = useRef(false);
  const lastServerRef = useRef<string | null>(null);
  if (lastServerRef.current !== serverId) {
    lastServerRef.current = serverId;
    dueAtRef.current = {};
  }

  useEffect(() => {
    if (!running || !connection || !serverId || busyRef.current) return;
    const now = Date.now();
    const live = watching.flatMap(want => pendingFor(want).map(acquisition => keyOf(acquisition)));
    const keys = new Set(live);
    for (const stored of Object.keys(dueAtRef.current)) {
      if (!keys.has(stored)) delete dueAtRef.current[stored];
    }

    const due = watching.flatMap(want => pendingFor(want)
      .map(acquisition => ({
        want,
        acquisition,
        at: dueAtRef.current[keyOf(acquisition)] ?? acquisition.updatedAt,
      })))
      .filter(row => row.at <= now)
      .sort((a, b) => a.at - b.at)
      .slice(0, READS_PER_PASS);
    if (due.length === 0) return;

    const schedule = (clientRequestId: string, delayMs: number) => {
      dueAtRef.current[clientRequestId] = Date.now() + delayMs;
    };
    // Scheduled before the first read is awaited: two passes overlapping would be
    // two reads of the same record, which is what this map exists to prevent.
    for (const { acquisition } of due) schedule(keyOf(acquisition), nextReadMs(acquisition));
    busyRef.current = true;
    void Promise.all(due.map(({ want, acquisition }) =>
      readOne(
        { connection, ref: { serverId, localId: want.localId }, schedule, dispatch },
        want,
        acquisition,
      ).catch((error: unknown) => {
        const code = (error as { code?: string })?.code;
        // A closed set of codes and no URLs: a failed read may be logged and
        // exported, and the connection's token must not travel with it.
        log.integration.warn('Hub acquisition read failed', { code: code ?? 'UnknownError' });
        schedule(keyOf(acquisition), BACKOFF_MS);
      })))
      .finally(() => { busyRef.current = false; });
  }, [tick, running, connection, serverId, watching, dispatch]);
}
