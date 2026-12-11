/**
 * Whether the Bridge in front of this listener is the Unified Hub.
 *
 * Asked once per connection, cached, and re-read on the schedule the health
 * endpoint deserves rather than per screen: two surfaces reading capability on
 * their own means two `/v1/health` calls and, worse, two answers — the Wishlist
 * screen can be open while a phone moves from Wi-Fi to cellular, and a Get that
 * disappears and reappears under a finger is worse than one that stays honest
 * about being uncertain.
 *
 * The value is read from the bridge's own `capabilities.acquisitions`, never
 * inferred from a route answering. `/v1/acquisitions` exists on the staging
 * bridge too, and on that one a POST would be refused; presence is not
 * permission, which is the entire reason the field is in the health response.
 *
 * `serverId` is checked as well as read. Another bridge speaking the same
 * protocol is not the hub, and offering a Get through something that has no
 * SoulSync behind it would fail in a way this app has no business causing.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';

import { log } from '@/features/diagnostics/log';
import { checkBridge, type BridgeCapabilities } from '@/providers/integration/externalStreaming/client';
import { UNIFIED_HUB_SERVER_ID } from '@/providers/integration/externalStreaming/acquisitions';
import { useBridgeConnection } from './useBridgeConnection';
import { useAppActive } from '@/features/connectivity/useAppActive';
import { useIsOffline } from '@/features/connectivity/useIsOffline';
import { usePollWhile } from '@/state/query/usePollWhile';

/**
 * What this device currently knows about acquiring through the bridge.
 *
 * `unchecked` covers both no connection and no attempt yet: the difference does
 * not matter to a caller, since neither offers a Get. `unauthorized` and
 * `unreachable` are kept apart from `unavailable` because the row's advice
 * differs — one says the token needs sorting out, one says wait, one says this
 * bridge simply does not do acquisitions.
 */
type HubAcquisitionAccess =
  | 'unchecked'
  | 'checking'
  | 'enabled'
  | 'readOnly'
  | 'unavailable'
  | 'unauthorized'
  | 'unreachable';

interface HubStatus extends BridgeCapabilities {
  access: HubAcquisitionAccess;
  serverId: string | null;
}

const NOT_HUB: HubStatus = { access: 'unchecked', acquisitions: 'unavailable', serverId: null };

const listeners = new Set<() => void>();
let current: HubStatus = NOT_HUB;
let inFlight: Promise<void> | undefined;
let lastCheckedAt = 0;
let lastConnection: string | null = null;

/** Health is cheap and rarely wrong inside a minute; a screen change is not a
 * reason to ask the bridge what it just said. */
const FRESH_MS = 60_000;
/** A bridge that refused or timed out is asked again slowly: it is either
 * genuinely down, in which case asking often buys nothing, or a token that
 * needs the listener's attention, which no amount of polling fixes. */
const RETRY_MS = 5 * 60_000;

function publish(next: HubStatus) {
  current = next;
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * Ask the bridge what it can do.
 *
 * Returns the same settled value to every concurrent caller rather than making
 * each of them its own request, so a screen mounting under a list of rows costs
 * one health read instead of one per row.
 */
function refreshHubStatus(
  connection: { url: string; token: string } | null, force = false
): Promise<void> {
  if (!connection) {
    lastCheckedAt = 0;
    publish(NOT_HUB);
    return Promise.resolve();
  }
  const age = Date.now() - lastCheckedAt;
  const patience = current.access === 'unreachable' || current.access === 'unauthorized' ? RETRY_MS : FRESH_MS;
  if (!force && lastConnection === connection.url && age < patience) return Promise.resolve();
  if (inFlight) return inFlight;

  inFlight = (async () => {
    if (current.access !== 'enabled' && current.access !== 'readOnly') publish({ ...current, access: 'checking' });
    try {
      const capabilities = await checkBridge(connection);
      lastCheckedAt = Date.now();
      lastConnection = connection.url;
      const isHub = capabilities.serverId === UNIFIED_HUB_SERVER_ID;
      publish({
        serverId: capabilities.serverId,
        // A bridge that is not the hub has no acquisitions to offer here whatever
        // it reports about its own capabilities, and it must not be presented as
        // a Get that would work.
        acquisitions: isHub ? capabilities.acquisitions : 'unavailable',
        access: isHub ? capabilities.acquisitions : 'unavailable',
      });
    } catch (error) {
      lastCheckedAt = Date.now();
      lastConnection = connection.url;
      const code = (error as { code?: string })?.code;
      const access: HubAcquisitionAccess = code === 'UNAUTHORIZED' ? 'unauthorized'
        : ['NETWORK_ERROR', 'REQUEST_TIMEOUT', 'TEMPORARY'].includes(code ?? '') ? 'unreachable'
        : 'unavailable';
      // The code is a closed set and the token is never in it.
      log.downloads.warn('Hub capability check failed', { code: code ?? 'UnknownError', access });
      publish({ access, acquisitions: 'unavailable', serverId: null });
    } finally {
      inFlight = undefined;
    }
  })();
  return inFlight;
}

/**
 * The hub's acquisition capability, for anything that offers a Get.
 *
 * A component reading this sees `enabled` only for a bridge that is the hub and
 * says it will acquire. Everything else — an older bridge without the capability
 * block, a staging bridge, a bridge that is simply down — reads as no Get, which
 * is the failure direction the contract asks for: a missing affordance costs one
 * health read, an offered one costs a request the server will refuse.
 */
export function useHubStatus(): { status: HubStatus; refresh: () => void } {
  const connection = useBridgeConnection();
  const isAppActive = useAppActive();
  const isOffline = useIsOffline();
  const status = useSyncExternalStore(subscribe, () => current);
  // A new token or a new address is a new bridge, whatever the cache says.
  const key = connection?.url ?? null;
  useEffect(() => {
    if (!connection || !isAppActive || isOffline) return;
    void refreshHubStatus(connection);
  }, [connection, key, isAppActive, isOffline]);
  // A long-lived session re-reads capability on the hour, so a bridge that gets
  // upgraded while the app is open eventually says so.
  const tick = usePollWhile(Boolean(connection) && isAppActive && !isOffline, 60 * 60_000);
  useEffect(() => {
    if (tick === 0 || !connection) return;
    void refreshHubStatus(connection, true);
  }, [tick, connection]);

  const refresh = useCallback(() => { void refreshHubStatus(connection, true); }, [connection]);
  return { status, refresh };
}
