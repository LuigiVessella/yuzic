import type { AutoplayTrace } from '@/features/diagnostics/autoplay';

export type DiscoveryStatus = 'loading' | 'temporarily-unavailable' | 'identity-unresolved'
  | 'source-disabled' | 'external-disabled' | 'no-candidates' | 'exhausted' | 'audio-unavailable';

export function observeDiscoveryBatch(trace: AutoplayTrace) {
  let temporary = false;
  let missingIdentity = false;
  let consentMissing = false;
  let externalDisabled = false;
  let queried = false;
  const observe: AutoplayTrace = (stage, fields) => {
    trace(stage, fields);
    if (stage === 'provider-result' && ['http-error', 'timeout', 'failed'].includes(String(fields?.outcome))) temporary = true;
    if (stage === 'provider-skipped' && fields?.reason === 'server-unreachable') temporary = true;
    if (stage === 'identity-resolver' && fields?.outcome === 'temporarily-unavailable') temporary = true;
    if (stage === 'discovery-limited' && fields?.reason === 'identity-unresolved') missingIdentity = true;
    if (stage === 'discovery-limited' && fields?.reason === 'source-disabled') consentMissing = true;
    if (stage === 'seed-availability' && fields?.externalAutoplay === false) externalDisabled = true;
    if (stage === 'provider-candidates') queried = true;
  };
  const limitation = (): DiscoveryStatus | undefined => {
    // Order matters: the message must name the *residual* blocker. A disabled or
    // consent-less source is the real reason nothing ran even when the recording
    // MBID is also unresolved, so "identity unresolved" only wins when no other
    // authorized explanation applies and no provider produced candidates.
    if (temporary) return 'temporarily-unavailable';
    if (externalDisabled && !queried) return 'external-disabled';
    if (consentMissing && !queried) return 'source-disabled';
    if (missingIdentity && !queried) return 'identity-unresolved';
    return undefined;
  };
  return { observe, limitation };
}
