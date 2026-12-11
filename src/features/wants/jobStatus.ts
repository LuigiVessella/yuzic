/**
 * What a want is currently doing, read off the downloader that was asked.
 *
 * A want has no status of its own and deliberately stores none. Presence in
 * the library is the arrival signal (`arrival.ts`), and everything between a
 * Get and that arrival is the downloader's business — it is the only thing
 * that knows whether a transfer is queued, moving, or gone. So this derives
 * the row's state from the shared queue snapshot rather than from a flag
 * somebody has to remember to write.
 *
 * Nothing here polls: the snapshot comes from `DownloadersQueueContext`, the
 * single poller the app already runs. Pure, so the mapping can be tested
 * without a downloader, a queue, or a clock.
 */
import { matchesAlbum, type DownloaderQueueItem } from '@/features/downloaders/queueItem';
import { normalizeName } from '@/domain/identity/matching';
import {
  acquisitionPollIntervalMs,
  isDefinitiveAcquisitionError,
  type AcquisitionErrorCode,
} from '@/providers/integration/externalStreaming/acquisitions';
import type { Want } from '@/state/redux/slices/wantsSlice';
import type { WantAcquisition, WantGetRecord } from '@/state/redux/slices/wantsGet';
import type { DownloaderId } from '@/state/redux/slices/downloadersSlice';

export type WantStatus =
  /** Saved, nothing asked for. The state every want starts in, and stays in
   *  with no downloader connected. */
  | { kind: 'saved' }
  /** A Get was sent and is accepted but not yet moving. */
  | { kind: 'queued' }
  /** The Hub is looking for a copy to acquire. New to the unified wishlist: a
   *  Hub Get is not queued work yet, it is a search, and saying "Queued" while
   *  nothing exists to queue is how a row starts lying. */
  | { kind: 'searching' }
  /** The Hub has stopped moving it and has not said why: it is waiting on a
   *  library scan, or on a fact it could not verify. Not a failure, because a
   *  retry would start a second acquisition of something that may already be
   *  on its way — which is the one thing this record exists to prevent. */
  | { kind: 'reconciling' }
  /** Transfer finished; only the synced catalog can confirm availability. */
  | { kind: 'processing' }
  /** In flight, with whatever progress the downloader reports. */
  | { kind: 'downloading'; progress: number }
  /** Asked for long enough ago that a queue which never showed it is not
   *  going to. Offers a retry rather than sitting silently.
   *
   *  `errorCode` is carried because a refusal has a reason and the reason is the
   *  part a listener can act on: "the source has no such recording" and "the
   *  download failed" are different news under the same badge. Absent is the
   *  downloader's path, which reports no codes. */
  | { kind: 'failed'; errorCode?: AcquisitionErrorCode }
  /** It is in the library. The watcher resolves the want moments later; this
   *  is what the row shows in between. */
  | { kind: 'arrived' };

/** One downloader's queue, as much of the snapshot as this needs. */
export interface WantQueueSnapshot {
  id: DownloaderId;
  items: DownloaderQueueItem[];
}

/**
 * How long a job may be unaccounted for before the row offers a retry.
 *
 * Generous on purpose, and it has to be. The queue is read every 30 seconds,
 * a Lidarr request spends its first minutes resolving metadata before
 * anything is queued at all, and a Soulseek search can sit a while before a
 * peer answers. Calling those failures would put a retry under a job that is
 * working. The opposite error — a genuinely lost request showing as queued a
 * few minutes longer than it had to — costs the user nothing.
 */
export const JOB_GRACE_MS = 10 * 60 * 1000;

/**
 * Whether a queued transfer is the one this want asked for.
 *
 * Album and track wants go through `matchesAlbum`, the same comparison the
 * album screen and the settings card use — strict for a downloader that
 * resolved a real release, fuzzy for one reporting a remote folder name. An
 * artist want has only a name to compare, so it compares that, with the same
 * normalisation the domain matcher uses. No new matching is invented here.
 */
function queueItemMatchesWant(item: DownloaderQueueItem, want: Want): boolean {
  if (want.unit === 'artist') {
    const artist = normalizeName(want.artist || want.title);
    return !!artist && normalizeName(item.artistName) === artist;
  }
  return matchesAlbum(item, { title: want.title, artist: want.artist });
}

interface StatusInput {
  /** Every connected downloader's queue, from `useDownloadersQueue()`. */
  queues: readonly WantQueueSnapshot[];
  /** Whether the want's entity is now findable in the synced library. */
  hasArrived: boolean;
  /** Unix ms. Injected so the grace window is testable. */
  now?: number;
}

/** The one local state, never reported by the Hub: recorded, not yet answered. */
const SUBMITTING = 'submitting';

/**
 * What one Hub acquisition means for a row.
 *
 * Twelve states in, six out, because a wishlist row is not a log. The two
 * reductions worth naming: `importing` and `scanning` both read as *processing*
 * — the file is down and something is still standing between it and being
 * playable, which is exactly what the existing label says — and `submitting`
 * reads as `reconciling` rather than as queued or failed. A Get recorded before
 * its request left the phone has an outcome nobody knows; calling that "Queued"
 * implies the Hub has the request, and calling it "Didn't arrive" invites a
 * second one, which is the failure this whole record was built to avoid.
 */
function hubStateStatus(acquisition: WantAcquisition, now: number): WantStatus {
  switch (acquisition.state) {
    case SUBMITTING:
      // The intent has been sitting unanswered. Past the grace window it is a
      // failure the row can act on; inside it, it is still an open question.
      return now - acquisition.updatedAt < JOB_GRACE_MS ? { kind: 'searching' } : { kind: 'reconciling' };
    case 'accepted':
    case 'queued':
      return { kind: 'queued' };
    case 'searching':
    case 'adding':
    case 'starting':
      return { kind: 'searching' };
    case 'downloading':
      return { kind: 'downloading', progress: acquisition.progress ?? 0 };
    case 'importing':
    case 'scanning':
      return { kind: 'processing' };
    case 'available':
      return { kind: 'arrived' };
    case 'needs_reconciliation':
      return { kind: 'reconciling' };
    case 'failed':
      // An error the Hub could not settle is a question, not a verdict:
      // `ALREADY_OWNED_UNVERIFIED` says it may have nothing to do, not that it
      // failed to do it. Only a definitive code offers a retry.
      return isDefinitiveAcquisitionError(acquisition.errorCode) || acquisition.errorCode === undefined
        ? { kind: 'failed', errorCode: acquisition.errorCode }
        : { kind: 'reconciling' };
    case 'cancelled':
      return { kind: 'saved' };
    default:
      return { kind: 'reconciling' };
  }
}

/**
 * One album's worth of acquisitions, as the state of the album.
 *
 * An album is asked for one track at a time, so nothing the Hub says is about
 * the album and this is where that reading comes from. What is in trouble wins
 * over what is merely working — a batch with one definitive failure is a Get the
 * listener has to look at, not one that is eleven-twelfths fine — and `arrived`
 * is reserved for a batch with nothing left outstanding, because an album whose
 * twelfth track is still downloading is not in the library yet.
 *
 * Progress is the honest fraction of the album accounted for: finished tracks
 * count as whole, running ones at what the Hub reported, unstarted ones at
 * nothing. Averaging only the running tracks would report an album as half gone
 * when one track of two had finished and the other had not started.
 */
function hubWantStatus(record: WantGetRecord, now: number): WantStatus {
  const acquisitions = record.acquisitions;
  if (acquisitions.length === 0) return { kind: 'saved' };
  const statuses = acquisitions.map(acquisition => hubStateStatus(acquisition, now));
  const failing = statuses.findIndex(status => status.kind === 'failed');
  if (failing !== -1) return statuses[failing];
  if (statuses.some(status => status.kind === 'reconciling')) return { kind: 'reconciling' };
  if (statuses.every(status => status.kind === 'arrived')) return { kind: 'arrived' };
  if (statuses.some(status => status.kind === 'saved')) return { kind: 'saved' };

  const settled = statuses.filter(status => status.kind === 'arrived').length;
  const moving = statuses.filter(status => status.kind === 'downloading');
  if (moving.length > 0) {
    const credit = settled + moving.reduce((sum, status) => sum + status.progress / 100, 0);
    return { kind: 'downloading', progress: Math.min(99, Math.round((credit / acquisitions.length) * 100)) };
  }
  for (const kind of ['processing', 'queued', 'searching'] as const) {
    if (statuses.some(status => status.kind === kind)) return { kind };
  }
  return { kind: 'arrived' };
}

/**
 * How soon a want's Hub record should be read again, or never.
 *
 * Terminal records are not polled. `submitting` polls at the fast rate: a Get
 * whose response never arrived is the one case the `clientRequestId` lookup
 * exists for, and waiting will not resolve it — only going and looking will.
 */
export function hubPollIntervalMs(record: WantGetRecord | undefined): number | null {
  if (!record || record.acquisitions.length === 0) return null;
  const intervals = record.acquisitions.map(acquisition =>
    acquisition.state === SUBMITTING ? 5_000 : acquisitionPollIntervalMs(acquisition.state));
  const live = intervals.filter((interval): interval is number => interval > 0);
  return live.length ? Math.min(...live) : null;
}

/**
 * The live state of one want, from whichever route it was sent down.
 *
 * A want can have been handed to a downloader, asked of the Hub, or both. The
 * more recent of the two is what the row reports: a listener who confirmed a
 * Hub Get after an earlier Lidarr request is watching the Hub. The ordering is
 * by when it was asked rather than by which system is newer, because neither
 * answer contains the other and the last thing the listener did is the one they
 * are waiting on.
 *
 * Arrival still beats both, and it arrives from the library rather than from
 * either service: something that landed while its transfer was still listed
 * reads as yours, not as still coming — the same precedence
 * `useExternalAlbumStatus` applies to a browsed album.
 */
export function wantStatus(want: Want, input: StatusInput): WantStatus {
  if (input.hasArrived) return { kind: 'arrived' };

  const now = input.now ?? Date.now();
  const job = want.jobRef;
  const hub = want.get ? hubWantStatus(want.get, now) : null;
  const askedHub = want.get?.startedAt ?? 0;
  // A job this version cannot read is not a job that failed. 2.4.0 wrote
  // `jobRef` as a `${id}:${Date.now()}` string that nothing ever read back; a
  // want persisted with one would otherwise report as "didn't arrive" and offer
  // a retry for a download that may well have completed. Absent is the honest
  // reading — it says only what is known.
  const askedDownloader = job && typeof job.requestedAt === 'number' && job.downloader ? job.requestedAt : null;

  // A cancelled batch is a saved want, not an answer about a job: it stands
  // aside for whatever the downloader is doing instead of reporting nothing.
  if (hub && hub.kind !== 'saved' && (askedDownloader === null || askedHub >= askedDownloader)) return hub;
  if (!job || askedDownloader === null) return hub ?? { kind: 'saved' };

  // Only the downloader that was asked. Another downloader fetching something
  // with the same name is not this want's job, and reading it as one would
  // show a progress bar that answers to nothing the user did here.
  const queue = input.queues.find(q => q.id === job.downloader);
  const item = queue?.items.find(candidate => queueItemMatchesWant(candidate, want));

  if (item) {
    // A finished-but-not-yet-departed item is not progress any more: it has
    // done its work, but the library still has to import and sync it.
    if (!item.active) return { kind: item.percentComplete >= 100 ? 'processing' : 'queued' };
    const progress = Math.max(0, Math.min(100, Math.round(item.percentComplete)));
    return progress > 0 ? { kind: 'downloading', progress } : { kind: 'queued' };
  }

  // Nothing in the queue. Either it has not been picked up yet, or it left
  // without the entity ever reaching the library — the second is a failure,
  // and the only thing separating them is how long it has been.
  return now - job.requestedAt < JOB_GRACE_MS ? { kind: 'queued' } : { kind: 'failed' };
}

/**
 * Whether a row in this state should offer a Get.
 *
 * `reconciling` is deliberately absent. A row in that state has an outcome the
 * Hub could not settle, and the one response that makes it worse is a second
 * acquisition of the same track: the row offers a re-read instead. A cancelled
 * batch is already `saved`, which is where asking again belongs.
 */
export const canGet = (status: WantStatus): boolean =>
  status.kind === 'saved' || status.kind === 'failed';
