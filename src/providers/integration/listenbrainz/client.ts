import { ListenBrainzConfig } from '@/providers/integration/listenbrainz/config';
import { fetchWithTimeout } from '@/providers/http/fetchWithTimeout';
import { createRateLimiter } from '@/providers/http/rateLimit';

const BASE_URL = 'https://api.listenbrainz.org/1';

export function requestListenBrainzResponse(path: string, options: Parameters<typeof fetchWithTimeout>[1] = {}) {
  return fetchWithTimeout(`${BASE_URL}${path}`, options);
}

export function listenBrainzRetryAfterMs(headers: Headers): number {
  const quota = headers.get('X-RateLimit-Reset-In');
  const retry = headers.get('Retry-After');
  const quotaMs = Number(quota) * 1000;
  const retryMs = retry && !Number.isFinite(Number(retry)) ? Date.parse(retry) - Date.now() : Number(retry) * 1000;
  return Math.max(60_000, Number.isFinite(quotaMs) ? quotaMs : 0, Number.isFinite(retryMs) ? retryMs : 0);
}

const paceTagDiscovery = createRateLimiter(1000, undefined, undefined, 1);
let tagDiscoveryBlockedUntil = 0;
export class TagDiscoveryCooldown extends Error {
  constructor(readonly remainingMs: number) {
    super('ListenBrainz tag discovery is rate limited');
  }
}

export function requestTagDiscoveryResponse(path: string, options: Parameters<typeof fetchWithTimeout>[1] = {}) {
  return paceTagDiscovery(async () => {
    const remaining = tagDiscoveryBlockedUntil - Date.now();
    if (remaining > 0) throw new TagDiscoveryCooldown(remaining);
    const response = await requestListenBrainzResponse(path, options);
    if (response.status === 429) {
      const delay = listenBrainzRetryAfterMs(response.headers);
      tagDiscoveryBlockedUntil = Date.now() + delay;
      throw new TagDiscoveryCooldown(delay);
    }
    return response;
  }, options?.signal ?? undefined);
}

/**
 * ListenBrainz client
 *
 * Requires:
 *  - username (for user-scoped endpoints)
 *  - token (for authenticated requests)
 */
export function createListenBrainzClient(config: ListenBrainzConfig) {
  const { username, token } = config;

  if (!username || !token) {
    throw new Error('ListenBrainz not configured');
  }

  async function request<T>(
    path: string,
    options?: {
      method?: 'GET' | 'POST';
      body?: any;
      auth?: boolean;
    }
  ): Promise<T> {
    const {
      method = 'GET',
      body,
      auth = true,
    } = options || {};

    const res = await requestListenBrainzResponse(path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(auth && { Authorization: `Token ${token}` }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(
        `ListenBrainz API error (${res.status}): ${text}`
      );
    }

    return res.json();
  }

  return {
    request
  };
}
