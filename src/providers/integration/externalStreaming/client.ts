import { fetchWithTimeout } from '@/providers/http/fetchWithTimeout';

export interface BridgeConnection {
  url: string;
  token: string;
}

type TrackRequest = { title: string; artist: string; album?: string; durationMs?: number };
type BridgeStatus = { status: 'preparing' | 'ready' | 'failed' | 'cancelled'; progress: number | null; errorCode?: string; audioPath?: string };

export class BridgeError extends Error {
  constructor(readonly code: string) {
    super(code);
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
  const response = await fetchWithTimeout(connection.url + path, {
    ...init,
    redirect: 'error',
    timeoutMs: 10_000,
    headers: { ...bridgeHeaders(connection), Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (!response.ok) {
    throw new BridgeError(response.status === 401 || response.status === 403 ? 'UNAUTHORIZED' : 'UNAVAILABLE');
  }
  return response;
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
  const response = await request(connection, '/v1/sessions', { method: 'POST', body: JSON.stringify(track) });
  const { sessionId } = await response.json();
  if (typeof sessionId !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(sessionId)) throw new BridgeError('INVALID_RESPONSE');
  return sessionId;
}

export async function cancelBridgeTrack(connection: BridgeConnection, id: string) {
  await request(connection, sessionPath(id), { method: 'DELETE' });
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
): Promise<string> {
  const deadline = Date.now() + 95_000;
  const path = sessionPath(id);
  do {
    const response = await request(connection, path, { signal });
    const data: BridgeStatus = await response.json();
    if (signal.aborted) throw new BridgeError('CANCELLED');
    if (data.status === 'ready' && data.audioPath === `${path}/audio`) return connection.url + data.audioPath;
    if (data.status === 'failed') throw new BridgeError(data.errorCode ?? 'UNAVAILABLE');
    if (data.status === 'cancelled') throw new BridgeError('CANCELLED');
    if (data.status !== 'preparing') throw new BridgeError('INVALID_RESPONSE');
    const progress = data.progress;
    onProgress(typeof progress === 'number' && Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : null);
    await waitForStatus(signal);
  } while (Date.now() < deadline);
  throw new BridgeError('TIMEOUT');
}
