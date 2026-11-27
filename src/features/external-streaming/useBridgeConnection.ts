import { useEffect, useSyncExternalStore } from 'react';
import { bridgeConnection, type BridgeConnection } from '@/providers/integration/externalStreaming/client';
import { readCredential, writeCredential } from '@/state/credentials';

const scope = { kind: 'integration', providerId: 'externalStreaming' } as const;
const listeners = new Set<() => void>();
let current: BridgeConnection | null | undefined;
let restoring: Promise<void> | undefined;

function publish(connection: BridgeConnection | null) {
  current = connection;
  listeners.forEach(listener => listener());
}

function restore() {
  if (current !== undefined) return;
  restoring ??= readCredential(scope, 'token').then(raw => {
    if (current !== undefined) return;
    try {
      const value = raw ? JSON.parse(raw) : null;
      publish(value ? bridgeConnection(value.url, value.token) : null);
    } catch {
      publish(null);
    }
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useBridgeConnection() {
  useEffect(restore, []);
  return useSyncExternalStore(subscribe, () => current ?? null);
}

export async function saveBridgeConnection(connection: BridgeConnection | null) {
  // Bind the token to its verified origin in one keystore write.
  await writeCredential(scope, 'token', connection ? JSON.stringify(connection) : '');
  publish(connection);
}
