import { hubPollIntervalMs, wantStatus, canGet, JOB_GRACE_MS, type WantQueueSnapshot } from '../jobStatus';
import type { AcquisitionState } from '@/providers/integration/externalStreaming/acquisitions';
import type { WantAcquisition } from '@/state/redux/slices/wantsGet';
import type { Want } from '@/state/redux/slices/wantsSlice';
import type { DownloaderQueueItem } from '@/features/downloaders/queueItem';
import type { LocalId } from '@/domain/identity/LocalId';

const NOW = 1_000_000;

function want(overrides: Partial<Want> = {}): Want {
  return {
    localId: 'local:album:ext:deezer:1' as LocalId,
    unit: 'album',
    title: 'Kid A',
    artist: 'Radiohead',
    origin: 'search',
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

function queueItem(overrides: Partial<DownloaderQueueItem> = {}): DownloaderQueueItem {
  return {
    id: 'q1',
    percentComplete: 40,
    title: 'Kid A',
    artistName: 'Radiohead',
    active: true,
    identity: 'exact',
    transferIds: ['t1'],
    ...overrides,
  };
}

const queue = (items: DownloaderQueueItem[], id: WantQueueSnapshot['id'] = 'lidarr'): WantQueueSnapshot[] =>
  [{ id, items }];

describe('wantStatus', () => {
  it('is saved for a want nothing has been asked for', () => {
    expect(wantStatus(want(), { queues: [], hasArrived: false, now: NOW })).toEqual({ kind: 'saved' });
  });

  it('is arrived once the entity is in the library, whatever the queue says', () => {
    // Presence beats a transfer still being listed — something that landed
    // while its job was in flight is yours, not still coming.
    const status = wantStatus(
      want({ jobRef: { downloader: 'lidarr', requestedAt: NOW } }),
      { queues: queue([queueItem()]), hasArrived: true, now: NOW }
    );

    expect(status).toEqual({ kind: 'arrived' });
  });

  it('is arrived even with no job, because arrival is presence and not a job outcome', () => {
    expect(wantStatus(want(), { queues: [], hasArrived: true, now: NOW })).toEqual({ kind: 'arrived' });
  });

  it('reports progress while the matching transfer is moving', () => {
    const status = wantStatus(
      want({ jobRef: { downloader: 'lidarr', requestedAt: NOW } }),
      { queues: queue([queueItem({ percentComplete: 41.6 })]), hasArrived: false, now: NOW }
    );

    expect(status).toEqual({ kind: 'downloading', progress: 42 });
  });

  it('is queued when the transfer is listed but has not started moving', () => {
    const status = wantStatus(
      want({ jobRef: { downloader: 'lidarr', requestedAt: NOW } }),
      { queues: queue([queueItem({ percentComplete: 0 })]), hasArrived: false, now: NOW }
    );

    expect(status).toEqual({ kind: 'queued' });
  });

  it('waits for library import when the transfer is complete', () => {
    // Transfer completion is not library arrival; only catalog sync
    // can confirm that the requested release is available.
    const status = wantStatus(
      want({ jobRef: { downloader: 'lidarr', requestedAt: NOW } }),
      { queues: queue([queueItem({ active: false, percentComplete: 100 })]), hasArrived: false, now: NOW }
    );

    expect(status).toEqual({ kind: 'processing' });
  });

  it('stays queued while a job the queue has not shown yet is still within the grace window', () => {
    const status = wantStatus(
      want({ jobRef: { downloader: 'lidarr', requestedAt: NOW - JOB_GRACE_MS + 1 } }),
      { queues: queue([]), hasArrived: false, now: NOW }
    );

    expect(status).toEqual({ kind: 'queued' });
  });

  it('fails a job that left the queue without the entity ever arriving', () => {
    const status = wantStatus(
      want({ jobRef: { downloader: 'lidarr', requestedAt: NOW - JOB_GRACE_MS - 1 } }),
      { queues: queue([]), hasArrived: false, now: NOW }
    );

    expect(status).toEqual({ kind: 'failed' });
  });

  it('reads only the downloader that was actually asked', () => {
    // Another downloader fetching something of the same name is not this
    // want's job, and showing its progress here would answer to nothing the
    // listener did.
    const status = wantStatus(
      want({ jobRef: { downloader: 'lidarr', requestedAt: NOW } }),
      { queues: queue([queueItem()], 'slskd'), hasArrived: false, now: NOW }
    );

    expect(status).toEqual({ kind: 'queued' });
  });

  /**
   * 2.4.0 wrote `jobRef` as a `${id}:${Date.now()}` string that nothing read
   * back. A want persisted with one must not read as a failure: it would put
   * a retry under a download that may well have finished.
   */
  it('reads a want carrying the old string jobRef as saved, not as failed', () => {
    const legacy = want();
    // The shape that upgrades off 2.4.0, which the current type cannot spell.
    Object.assign(legacy, { jobRef: 'lidarr:1700000000000' });

    expect(wantStatus(legacy, { queues: [], hasArrived: false, now: NOW })).toEqual({ kind: 'saved' });
  });

  it('still reports arrival for a want carrying an unreadable job', () => {
    const legacy = want();
    Object.assign(legacy, { jobRef: 'lidarr:1700000000000' });

    expect(wantStatus(legacy, { queues: [], hasArrived: true, now: NOW })).toEqual({ kind: 'arrived' });
  });

  it('does not match a queue item for a different release', () => {
    const status = wantStatus(
      want({ jobRef: { downloader: 'lidarr', requestedAt: NOW - JOB_GRACE_MS - 1 } }),
      { queues: queue([queueItem({ title: 'In Rainbows' })]), hasArrived: false, now: NOW }
    );

    expect(status).toEqual({ kind: 'failed' });
  });

  describe('artist wants', () => {
    const artistWant = (overrides: Partial<Want> = {}) =>
      want({ unit: 'artist', title: 'Radiohead', artist: 'Radiohead', ...overrides });

    it('matches a transfer by the artist it is for, since there is no release to compare', () => {
      const status = wantStatus(
        artistWant({ jobRef: { downloader: 'lidarr', requestedAt: NOW } }),
        { queues: queue([queueItem({ title: 'Amnesiac', percentComplete: 10 })]), hasArrived: false, now: NOW }
      );

      expect(status).toEqual({ kind: 'downloading', progress: 10 });
    });

    it('ignores a transfer for a different artist', () => {
      const status = wantStatus(
        artistWant({ jobRef: { downloader: 'lidarr', requestedAt: NOW - JOB_GRACE_MS - 1 } }),
        { queues: queue([queueItem({ artistName: 'Portishead' })]), hasArrived: false, now: NOW }
      );

      expect(status).toEqual({ kind: 'failed' });
    });

    it('is saved with nothing asked for — wanting an artist starts nothing', () => {
      expect(wantStatus(artistWant(), { queues: [], hasArrived: false, now: NOW })).toEqual({ kind: 'saved' });
    });
  });
});

describe('hub acquisitions', () => {
  const acquisition = (state: AcquisitionState | 'submitting', over: Partial<WantAcquisition> = {}): WantAcquisition => ({
    request: {
      clientRequestId: 'krn-1', serverId: 'arrsuite-hub', provider: 'deezer',
      trackId: 't1', title: 'Idioteque', artists: ['Radiohead'],
    },
    state,
    updatedAt: NOW,
    ...over,
  });

  const hubStatus = (...acquisitions: WantAcquisition[]) => wantStatus(
    want({ get: { startedAt: NOW, acquisitions } }),
    { queues: [], hasArrived: false, now: NOW },
  );

  it.each([
    ['accepted', 'queued'],
    ['queued', 'queued'],
    ['searching', 'searching'],
    ['adding', 'searching'],
    ['starting', 'searching'],
    ['importing', 'processing'],
    ['scanning', 'processing'],
    ['available', 'arrived'],
    ['needs_reconciliation', 'reconciling'],
    ['cancelled', 'saved'],
  ] as const)('reads the hub state %s as %s', (state, kind) => {
    expect(hubStatus(acquisition(state))).toEqual({ kind });
  });

  it('reports a download with the progress the hub gave it', () => {
    expect(hubStatus(acquisition('downloading', { progress: 62 }))).toEqual({ kind: 'downloading', progress: 62 });
    // Absent is not zero: a hub that has not said how far along it is has not
    // said it has barely started.
    expect(hubStatus(acquisition('downloading'))).toEqual({ kind: 'downloading', progress: 0 });
  });

  it('keeps a Get that has been sitting unanswered an open question, then a stall', () => {
    expect(hubStatus(acquisition('submitting'))).toEqual({ kind: 'searching' });
    expect(wantStatus(want({
      get: { startedAt: NOW, acquisitions: [acquisition('submitting', { updatedAt: NOW - JOB_GRACE_MS })] },
    }), { queues: [], hasArrived: false, now: NOW })).toEqual({ kind: 'reconciling' });
  });

  it('carries a definitive code into the failure so the row can say why', () => {
    expect(hubStatus(acquisition('failed', { errorCode: 'SOURCE_NOT_FOUND' })))
      .toEqual({ kind: 'failed', errorCode: 'SOURCE_NOT_FOUND' });
  });

  it.each(['ALREADY_OWNED_UNVERIFIED', 'DOWNLOAD_START_UNCERTAIN', 'UPSTREAM_OUTCOME_UNKNOWN', 'JOB_STATE_UNAVAILABLE'] as const)(
    'reads a failure the hub could not settle (%s) as waiting, not as over', errorCode => {
      expect(hubStatus(acquisition('failed', { errorCode }))).toEqual({ kind: 'reconciling' });
    });

  it('offers no retry while a record waits to be reconciled', () => {
    // A second Get of something that may already be on its way is the one
    // response that makes this state worse.
    expect(canGet(hubStatus(acquisition('needs_reconciliation')))).toBe(false);
    expect(canGet(hubStatus(acquisition('failed', { errorCode: 'SOURCE_NOT_FOUND' })))).toBe(true);
  });

  it('ignores a state it has never been told about instead of guessing a failure', () => {
    expect(hubStatus(acquisition('unknown'))).toEqual({ kind: 'reconciling' });
  });

  describe('an album asked for a track at a time', () => {
    type BatchEntry = [AcquisitionState | 'submitting', Partial<WantAcquisition>?];
    const batch = (...states: BatchEntry[]) =>
      hubStatus(...states.map(([state, over], index) =>
        acquisition(state, { request: { ...acquisition(state).request, trackId: `t${index}` }, ...over })));

    it('is in trouble if one track is in trouble', () => {
      expect(batch(['available'], ['available'], ['failed', { errorCode: 'DOWNLOAD_FAILED' }]))
        .toEqual({ kind: 'failed', errorCode: 'DOWNLOAD_FAILED' });
    });

    it('is waiting if one track is waiting, whatever the rest are doing', () => {
      expect(batch(['downloading', { progress: 90 }], ['needs_reconciliation'])).toEqual({ kind: 'reconciling' });
    });

    it('is only arrived when nothing is outstanding', () => {
      expect(batch(['available'], ['available'], ['available'])).toEqual({ kind: 'arrived' });
      expect(batch(['available'], ['downloading', { progress: 99 }])).toEqual({ kind: 'downloading', progress: 99 });
    });

    it('credits finished tracks as whole rather than averaging the running ones', () => {
      // One of two done, the other not started: averaging only what is moving
      // would call this album half gone when it is a quarter of the way there.
      expect(batch(['available'], ['queued'])).toEqual({ kind: 'queued' });
      const three = batch(['available'], ['downloading', { progress: 50 }], ['queued']);
      expect(three).toEqual({ kind: 'downloading', progress: 50 });
    });

    it('says nothing when the batch was recorded empty', () => {
      expect(wantStatus(want({ get: { startedAt: NOW, acquisitions: [] } }),
        { queues: [], hasArrived: false, now: NOW })).toEqual({ kind: 'saved' });
    });
  });

  describe('hubPollIntervalMs', () => {
    const record = (...acquisitions: WantAcquisition[]) => ({ startedAt: NOW, acquisitions });

    it('asks again in five seconds when a Get has no answer, and slowly while a scan runs', () => {
      expect(hubPollIntervalMs(record(acquisition('submitting')))).toBe(5_000);
      expect(hubPollIntervalMs(record(acquisition('downloading'), acquisition('scanning')))).toBe(5_000);
      expect(hubPollIntervalMs(record(acquisition('scanning')))).toBe(20_000);
    });

    it('stops polling a record that can only sit where it is', () => {
      expect(hubPollIntervalMs(record(acquisition('available'), acquisition('cancelled')))).toBeNull();
      expect(hubPollIntervalMs(record())).toBeNull();
      expect(hubPollIntervalMs(undefined)).toBeNull();
    });
  });

  describe('which route a want reports', () => {
    it('follows the more recent of the two, because that is the one being waited on', () => {
      const hubFirst = want({
        jobRef: { downloader: 'lidarr', requestedAt: NOW - 10_000 },
        get: { startedAt: NOW, acquisitions: [acquisition('downloading', { progress: 30 })] },
      });
      expect(wantStatus(hubFirst, { queues: [], hasArrived: false, now: NOW }))
        .toEqual({ kind: 'downloading', progress: 30 });

      const downloaderLater = want({
        jobRef: { downloader: 'lidarr', requestedAt: NOW + 10_000 },
        get: { startedAt: NOW, acquisitions: [acquisition('downloading', { progress: 30 })] },
      });
      expect(wantStatus(downloaderLater, { queues: queue([queueItem()]), hasArrived: false, now: NOW }))
        .toEqual({ kind: 'downloading', progress: 40 });
    });

    it('still lets arrival beat a batch that has not caught up', () => {
      const wanted = want({ get: { startedAt: NOW, acquisitions: [acquisition('downloading', { progress: 10 })] } });

      expect(wantStatus(wanted, { queues: [], hasArrived: true, now: NOW })).toEqual({ kind: 'arrived' });
    });

    it('stands aside for the downloader when a cancelled batch says nothing', () => {
      const wanted = want({
        jobRef: { downloader: 'lidarr', requestedAt: NOW },
        get: { startedAt: NOW + 1, acquisitions: [acquisition('cancelled')] },
      });

      expect(wantStatus(wanted, { queues: queue([queueItem()]), hasArrived: false, now: NOW }))
        .toEqual({ kind: 'downloading', progress: 40 });
    });
  });
});

describe('canGet', () => {
  it('offers a Get on a saved want and a retry on a failed one', () => {
    expect(canGet({ kind: 'saved' })).toBe(true);
    expect(canGet({ kind: 'failed' })).toBe(true);
  });

  it('offers nothing while a job is in flight or already landed', () => {
    expect(canGet({ kind: 'queued' })).toBe(false);
    expect(canGet({ kind: 'downloading', progress: 10 })).toBe(false);
    expect(canGet({ kind: 'arrived' })).toBe(false);
  });
});
