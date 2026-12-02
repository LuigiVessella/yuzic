import { RequestTimeoutError } from '@/providers/http/fetchWithTimeout';
import { log } from './log';
import type { Fields } from './record';

export type AutoplayTrace = (stage: string, fields?: Fields) => void;

export function autoplayTrace(selectionId: string, occurrence?: string): AutoplayTrace {
  return (stage, fields) => log.playback.info('autoplay pipeline', { selectionId, occurrence, stage, ...fields });
}

export function autoplayFailure(error: unknown): Fields {
  // Only extract a status code. Integration messages can contain request URLs.
  if (error instanceof RequestTimeoutError) return { outcome: 'timeout' };
  if (error instanceof Error) {
    if ('code' in error && (error.code === 'timeout' || error.code === 'TIMEOUT' || error.code === 'REQUEST_TIMEOUT' ||
      error.code === 'PREPARATION_TIMEOUT')) return { outcome: 'timeout' };
    const status = 'status' in error && typeof error.status === 'number' ? error.status
      : Number(error.message.match(/^(?:MusicBrainz |ListenBrainz HTTP )(\d{3})\b/)?.[1]);
    if (status >= 400 && status <= 599) return { outcome: 'http-error', status };
  }
  return { outcome: 'failed' };
}
