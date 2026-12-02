import { observeDiscoveryBatch } from './discoveryStatus';

it.each([
  ['source-disabled', 'source-disabled'],
  ['identity-unresolved', 'identity-unresolved'],
] as const)('reports %s until a provider actually answers', (reason, status) => {
  const batch = observeDiscoveryBatch(jest.fn());
  batch.observe('discovery-limited', { reason });
  expect(batch.limitation()).toBe(status);
  batch.observe('provider-candidates', { returned: 0 });
  expect(batch.limitation()).toBeUndefined();
});

it('distinguishes a disabled external catalog from an empty successful response', () => {
  const batch = observeDiscoveryBatch(jest.fn());
  batch.observe('seed-availability', { externalAutoplay: false });
  expect(batch.limitation()).toBe('external-disabled');
  batch.observe('provider-candidates', { returned: 0 });
  expect(batch.limitation()).toBeUndefined();
});

it('keeps failure telemetry scoped to an individual batch', () => {
  const trace = jest.fn();
  const first = observeDiscoveryBatch(trace);
  const second = observeDiscoveryBatch(trace);
  second.observe('provider-candidates', { returned: 0 });
  first.observe('provider-result', { outcome: 'http-error', status: 503 });
  expect(first.limitation()).toBe('temporarily-unavailable');
  expect(second.limitation()).toBeUndefined();
});
