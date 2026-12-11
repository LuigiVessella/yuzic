/**
 * Stopping a hub Get the listener no longer wants.
 *
 * The row already says what the hub is doing; this is the only thing a listener
 * can do back. It lives apart from `useHubGetAction` because the two answer
 * different questions — whether a Get may be *sent* depends on the hub's
 * capability, which a cancel does not need: stopping work you already started is
 * wanted precisely when the connection has become unusable for starting more.
 *
 * Nothing is asserted about the outcome. `cancelHubGet` reads the hub's answer
 * per track and the row's badge is derived from what those answers left, so an
 * album whose third track could not be reached keeps saying what it was doing
 * rather than claiming to have stopped.
 */
import { useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';

import { notify } from '@/components/toast';
import { log } from '@/features/diagnostics/log';
import { useBridgeConnection } from '@/features/external-streaming/useBridgeConnection';
import { selectActiveServerId } from '@/state/redux/selectors/serversSelectors';
import type { Want } from '@/state/redux/slices/wantsSlice';
import { cancelHubGet } from './hubGet';

export function useHubCancel(): (want: Want) => Promise<void> {
  const dispatch = useDispatch();
  const serverId = useSelector(selectActiveServerId);
  const connection = useBridgeConnection();
  const { t } = useTranslation();

  return useCallback(async (want: Want) => {
    if (!connection || !serverId || !want.get) return;
    const settled = await cancelHubGet({
      connection,
      ref: { serverId, localId: want.localId },
      want,
      dispatch,
    });
    log.integration.info('Hub Get cancelled', { settled });
    if (settled === 0) {
      // Nothing could be reached. The record stands, and saying so is the whole
      // point: a row that looked stopped while the hub kept working is worse
      // than one that admits it is still running.
      notify.info(t('wants.hub.cancelUnreachable'));
      return;
    }
    notify.success(t('wants.hub.cancelled'));
  }, [connection, dispatch, serverId, t]);
}
