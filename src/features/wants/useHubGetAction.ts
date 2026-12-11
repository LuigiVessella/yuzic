/**
 * The Unified Hub as a destination for a confirmed Get.
 *
 * The review sheet already answers "which service should fetch this"; this hook is
 * what makes the hub a possible answer without pretending it is a downloader. It
 * is not one — no queue, no settings, no connection state beyond the bridge the
 * listener configured — so it is offered here rather than added to the downloader
 * registry, and a sheet draws it as one extra row.
 *
 * Three things decide whether that row appears:
 *
 * - the bridge *says* it acquires (`useHubStatus`, read from `/v1/health`, never
 *   inferred from the route existing),
 * - there is a want for the Get record to live on, because an idempotency key that
 *   dies with the app is worse than no key at all,
 * - nothing for this want is already running.
 *
 * The want is saved as part of confirming a hub Get when it isn't already there.
 * That is a deliberate exception to "Get never requires a Want": with a downloader
 * the job belongs to the downloader and a killed app loses a progress bar, whereas
 * here the record *is* the only way the app can say later what it asked for. So
 * confirming a Get with no want creates the want rather than forgetting the key.
 */
import { useCallback, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';

import { notify } from '@/components/toast';
import { log } from '@/features/diagnostics/log';
import { useHubStatus } from '@/features/external-streaming/useHubStatus';
import { useBridgeConnection } from '@/features/external-streaming/useBridgeConnection';
import { UNIFIED_HUB_SERVER_ID } from '@/providers/integration/externalStreaming/acquisitions';
import type { CoverSource } from '@/domain/entities/Cover';
import type { ExternalIds } from '@/domain/identity/ExternalIds';
import type { LocalId } from '@/domain/identity/LocalId';
import { selectActiveServerId } from '@/state/redux/selectors/serversSelectors';
import { selectWantsForActiveServer } from '@/state/redux/selectors/wantsSelectors';
import { addWant } from '@/state/redux/slices/wantsSlice';
import type { WantOrigin, WantUnit } from '@/state/redux/slices/wantsSlice';
import { hubPollIntervalMs } from './jobStatus';
import { sendHubGet, type HubGetItem } from './hubGet';

/** The sheet's selection value for the hub, distinct from any downloader id. */
export const HUB_CHOICE = 'unified-hub';

/** What a confirmed hub Get is for, in the sheet's own terms. */
interface HubGetSubject {
  /** The want this Get's record belongs to. */
  localId: LocalId;
  unit: Exclude<WantUnit, 'artist'>;
  title: string;
  artist: string;
  /** The release the track sits on, carried to the hub as context. */
  album?: string;
  albumId?: string;
  cover?: CoverSource;
  origin: WantOrigin;
  externalIds?: ExternalIds;
  durationMs?: number;
  /**
   * The tracks to ask for, loaded at confirmation.
   *
   * A function rather than a list because an album's tracks are not in memory when
   * its sheet is opened from a shelf, and because an album Get is one acquisition
   * per track — each under its own key — which is the only shape the hub's
   * per-track lifecycle can be read back from.
   */
  tracks?: () => Promise<HubGetItem[]>;
}

/** The one-item payload for a subject that is itself a single track. */
function itemFor(subject: HubGetSubject): HubGetItem {
  return {
    title: subject.title,
    artist: subject.artist,
    ...(subject.album ? { album: subject.album } : {}),
    ...(subject.albumId ? { albumId: subject.albumId } : {}),
    ...(subject.durationMs ? { durationMs: subject.durationMs } : {}),
    externalIds: subject.externalIds,
  };
}

interface HubGetAction {
  /** Whether this sheet may offer the hub at all. */
  available: boolean;
  /** A Get is already recorded and still running for this want. */
  pending: boolean;
  /** The listener confirmed it: record the keys, then ask. */
  confirm: (subject: HubGetSubject) => Promise<void>;
}

/**
 * @param localId the want a hub Get would be attached to, when there is one. The
 * hub is offered only for something that can hold a record, so passing nothing
 * means no row in the sheet rather than a Get that cannot be followed.
 */
export function useHubGetAction(localId: LocalId | undefined): HubGetAction {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const connection = useBridgeConnection();
  const serverId = useSelector(selectActiveServerId);
  const wants = useSelector(selectWantsForActiveServer);
  const { status } = useHubStatus();

  const want = useMemo(
    () => (localId ? wants.find(entry => entry.localId === localId) : undefined),
    [wants, localId]
  );

  const available = !!connection && !!serverId && !!localId && status.access === 'enabled';
  const pending = hubPollIntervalMs(want?.get) !== null;

  const confirm = useCallback(async (subject: HubGetSubject) => {
    if (!connection || !serverId) return;
    try {
      if (!want) {
        dispatch(addWant({
          serverId,
          want: {
            localId: subject.localId,
            unit: subject.unit,
            title: subject.title,
            artist: subject.artist,
            origin: subject.origin,
            ...(subject.externalIds ? { externalIds: subject.externalIds } : {}),
            ...(subject.cover ? { cover: subject.cover } : {}),
          },
        }));
      }
      const items = subject.tracks ? await subject.tracks() : [itemFor(subject)];
      const outcome = await sendHubGet({
        connection,
        serverId,
        localId: subject.localId,
        items,
        dispatch,
        hubServerId: status.serverId ?? UNIFIED_HUB_SERVER_ID,
      });
      if (outcome.accepted + outcome.duplicate + outcome.unresolved === 0) {
        // Nothing was registered: either the hub refused it, or there was no
        // provider id to build a Get from. Both are worth saying, and neither is
        // a reason to pretend the want was lost.
        notify.error(t(outcome.failed > 0 ? 'wants.hub.refused' : 'wants.hub.noIdentity'));
        return;
      }
      notify.success(t('wants.hub.started', { title: subject.title }));
      if (outcome.unresolved > 0) notify.info(t('wants.hub.uncertain'));
    } catch (error) {
      // The code is a closed set from the bridge client; anything else is
      // reported as such rather than as its message, which can carry an address.
      const code = (error as { code?: string })?.code;
      log.integration.warn('Hub Get failed', { code: code ?? 'UnknownError' });
      notify.error(t('wants.hub.refused'));
    }
  }, [connection, dispatch, serverId, status.serverId, t, want]);

  return { available, pending, confirm };
}
