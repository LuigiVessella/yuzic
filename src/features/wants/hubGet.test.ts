import { BridgeError } from '@/providers/integration/externalStreaming/client';
import { cancelAcquisition, findByClientRequestId, requestAcquisition } from '@/providers/integration/externalStreaming/acquisitions';
import {
  cancelHubGet,
  hubAcquisitionFor,
  hubItemsFromSongs,
  hubRefusalFor,
  planHubGet,
  resubmitHubGet,
  sendHubGet,
  type HubGetItem,
} from './hubGet';
import { recordWantGet, resolveWantGet, type WantAcquisition } from '@/state/redux/slices/wantsGet';
import type { BridgeConnection } from '@/providers/integration/externalStreaming/client';
import type { Acquisition } from '@/providers/integration/externalStreaming/acquisitions';
import type { LocalId } from '@/domain/identity/LocalId';

jest.mock('@/providers/integration/externalStreaming/acquisitions', () => ({
  ...jest.requireActual('@/providers/integration/externalStreaming/acquisitions'),
  requestAcquisition: jest.fn(),
  cancelAcquisition: jest.fn(),
  findByClientRequestId: jest.fn(),
}));

const post = jest.mocked(requestAcquisition);
const read = jest.mocked(findByClientRequestId);
const cancel = jest.mocked(cancelAcquisition);

const connection = { url: 'https://bridge.example:8447', token: 't' } as BridgeConnection;
const wantId = 'w1' as LocalId;
const ref = { serverId: 's1', localId: wantId };

const track = (over: Partial<HubGetItem> = {}): HubGetItem => ({
  title: 'Idioteque',
  artist: 'Radiohead',
  externalIds: { deezerId: '12345' },
  ...over,
});

/** The hub's record for a request, in the shape the client hands back. */
const accepted = (at: number, over: Partial<Acquisition> = {}): Acquisition => ({
  acquisitionId: `acq_${at}`,
  clientRequestId: 'krn',
  provider: 'deezer',
  trackId: String(at),
  title: 'Idioteque',
  artists: ['Radiohead'],
  state: 'accepted',
  ...over,
});

const dispatchOf = (timeline?: string[]) => {
  const actions: { type: string; payload: unknown }[] = [];
  const dispatch = jest.fn((action: { type: string; payload: unknown }) => {
    actions.push(action);
    timeline?.push('dispatch');
    return action;
  });
  return { actions, dispatch };
};

beforeEach(() => {
  post.mockReset();
  read.mockReset();
  cancel.mockReset();
});

describe('planHubGet', () => {
  it('gives every track of an album its own key and payload', () => {
    const plan = planHubGet([track(), track({ externalIds: { deezerId: '999' } })], 'arrsuite-hub', 5);

    expect(plan.acquisitions).toHaveLength(2);
    expect(plan.acquisitions.map(entry => entry.state)).toEqual(['submitting', 'submitting']);
    expect(plan.acquisitions.map(entry => entry.updatedAt)).toEqual([5, 5]);
    expect(new Set(plan.acquisitions.map(entry => entry.request.clientRequestId)).size).toBe(2);
    expect(plan.acquisitions.map(entry => entry.request.trackId)).toEqual(['12345', '999']);
  });

  it('counts an item with nothing addressable instead of asking for it by name', () => {
    // §3: a Want with no provider identity must still work as a Want. Building a
    // Get from a title alone is how one confirmation becomes the wrong file.
    const plan = planHubGet([track({ externalIds: undefined }), track({ externalIds: { isrc: 'USUM7100001' } })]);

    expect(plan.acquisitions).toHaveLength(0);
    expect(plan.unaddressable).toBe(2);
  });

  it('splits a credit line into the artists list the hub expects', () => {
    const plan = planHubGet([track({ artist: 'Radiohead, Jonny Greenwood feat. Mos Def' })]);

    expect(plan.acquisitions[0].request.artists).toEqual(['Radiohead', 'Jonny Greenwood', 'Mos Def']);
  });

  it('carries the optional fields the hub can use and omits the ones it cannot', () => {
    const plan = planHubGet([track({
      album: 'Kid A', albumId: 'alb-1', durationMs: 300_000,
      externalIds: { mbid: 'rec-1', isrc: 'USUM7100001' },
    })]);

    expect(plan.acquisitions[0].request).toMatchObject({
      provider: 'musicbrainz',
      trackId: 'rec-1',
      musicBrainzRecordingId: 'rec-1',
      isrc: 'USUM7100001',
      album: 'Kid A',
      albumId: 'alb-1',
      durationMs: 300_000,
    });
    expect(planHubGet([track()]).acquisitions[0].request).not.toHaveProperty('durationMs');
  });
});

describe('hubItemsFromSongs', () => {
  const album = { title: 'Kid A', artist: { name: 'Radiohead' } };

  it('keeps the length out of the payload when the catalogue does not know it', () => {
    const items = hubItemsFromSongs(album, [
      { title: 'Anything Can Happen in the Next Three Seconds', artist: { name: '' }, durationSeconds: 0 },
      { title: 'How to Disappear Completely', artist: { name: 'Radiohead' }, durationSeconds: 342 },
    ] as never);

    expect(items[0]).toEqual({ title: 'Anything Can Happen in the Next Three Seconds', artist: 'Radiohead', album: 'Kid A' });
    expect(items[1]).toMatchObject({ durationMs: 342_000 });
  });
});

describe('hubRefusalFor', () => {
  const request = planHubGet([track()]).acquisitions[0].request;

  it('records a hub verdict as a failure carrying its code', () => {
    expect(hubRefusalFor(request, new BridgeError('SOURCE_NOT_FOUND', 422), 9))
      .toEqual({ request, state: 'failed', errorCode: 'SOURCE_NOT_FOUND', updatedAt: 9 });
  });

  it('records a route that does not exist as a failure that will not fix itself', () => {
    expect(hubRefusalFor(request, new BridgeError('NOT_FOUND', 404), 9)?.state).toBe('failed');
  });

  it.each(['NETWORK_ERROR', 'REQUEST_TIMEOUT', 'TEMPORARY', 'UNAUTHORIZED'])(
    'leaves %s as an open question rather than a verdict', code => {
      // A Get that may have landed is exactly the case a `failed` badge invites a
      // second one into, which is the duplication the whole record exists to avoid.
      expect(hubRefusalFor(request, new BridgeError(code, 503), 9)).toBeNull();
    });

  it('leaves anything that is not a typed bridge error submitting too', () => {
    expect(hubRefusalFor(request, new Error('socket hang up'), 9)).toBeNull();
  });
});

describe('sendHubGet', () => {
  it('persists the record before the first request leaves the phone', async () => {
    const timeline: string[] = [];
    post.mockImplementation(async () => { timeline.push('post'); return { kind: 'accepted', acquisition: accepted(1) }; });
    const { dispatch } = dispatchOf(timeline);

    await sendHubGet({ connection, serverId: 's1', localId: wantId, items: [track()], dispatch });

    // The write is dispatched, *then* the request goes out; the resolve that
    // follows the answer is the second half of the record's life, not this claim.
    expect(timeline.slice(0, 2)).toEqual(['dispatch', 'post']);
  });

  it('sends one request per addressable track and counts what came back', async () => {
    post
      .mockResolvedValueOnce({ kind: 'accepted', acquisition: accepted(1) })
      .mockResolvedValueOnce({ kind: 'duplicate', acquisition: accepted(2, { state: 'queued' }) });
    const { actions, dispatch } = dispatchOf();

    const outcome = await sendHubGet({
      connection, serverId: 's1', localId: wantId,
      items: [track(), track({ externalIds: { deezerId: '999' } }), track({ externalIds: undefined })],
      dispatch,
    });

    expect(outcome).toEqual({ accepted: 1, duplicate: 1, unresolved: 0, unaddressable: 1, failed: 0 });
    expect(post).toHaveBeenCalledTimes(2);
    expect(actions[0].type).toBe('wants/recordWantGet');
    // Each answer lands as its own merge rather than a rewrite of the batch.
    expect(actions.slice(1).every(action => action.type === 'wants/resolveWantGet')).toBe(true);
  });

  it('records a refusal against the key it was sent under', async () => {
    post.mockRejectedValueOnce(new BridgeError('SOURCE_MISMATCH', 422));
    const { actions, dispatch } = dispatchOf();

    const outcome = await sendHubGet({ connection, serverId: 's1', localId: wantId, items: [track()], dispatch });
    const payload = actions[1].payload as { acquisitions: WantAcquisition[] };

    expect(outcome.failed).toBe(1);
    expect(payload.acquisitions[0]).toMatchObject({ state: 'failed', errorCode: 'SOURCE_MISMATCH' });
    expect(payload.acquisitions[0].request).toEqual((actions[0].payload as { acquisitions: WantAcquisition[] }).acquisitions[0].request);
  });

  it('leaves an unanswered attempt as unresolved and moves to the next track', async () => {
    post
      .mockRejectedValueOnce(new BridgeError('NETWORK_ERROR'))
      .mockResolvedValueOnce({ kind: 'accepted', acquisition: accepted(2) });
    const { dispatch } = dispatchOf();

    const outcome = await sendHubGet({
      connection, serverId: 's1', localId: wantId,
      items: [track(), track({ externalIds: { deezerId: '999' } })],
      dispatch,
    });

    expect(outcome).toMatchObject({ accepted: 1, unresolved: 1, failed: 0 });
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('sends nothing and records nothing when no track can be addressed', async () => {
    const { actions, dispatch } = dispatchOf();

    const outcome = await sendHubGet({ connection, serverId: 's1', localId: wantId, items: [track({ externalIds: undefined })], dispatch });

    expect(outcome).toEqual({ accepted: 0, duplicate: 0, unresolved: 0, unaddressable: 1, failed: 0 });
    expect(actions).toHaveLength(0);
    expect(post).not.toHaveBeenCalled();
  });
});

describe('resubmitHubGet', () => {
  it('re-sends the stored payload byte for byte, not a fresh reading of the entity', async () => {
    const acquisition = planHubGet([track({ title: 'Idioteque' })]).acquisitions[0];
    post.mockResolvedValueOnce({ kind: 'accepted', acquisition: accepted(1) });
    const { dispatch } = dispatchOf();

    await resubmitHubGet(connection, ref, acquisition, dispatch, 42);

    expect(post).toHaveBeenCalledWith(connection, acquisition.request);
    expect((dispatch.mock.calls[0][0] as ReturnType<typeof resolveWantGet>).payload).toMatchObject({
      ...ref, acquisitions: [expect.objectContaining({ state: 'accepted', updatedAt: 42 })],
    });
  });

  it('keeps the record submitting when the hub cannot be reached again', async () => {
    const acquisition = planHubGet([track()]).acquisitions[0];
    post.mockRejectedValueOnce(new BridgeError('NETWORK_ERROR'));
    const { dispatch } = dispatchOf();

    await resubmitHubGet(connection, ref, acquisition, dispatch);

    expect(dispatch).not.toHaveBeenCalled();
  });
});

describe('cancelHubGet', () => {
  const wantWith = (acquisitions: WantAcquisition[]) => ({ get: { startedAt: 1, acquisitions } });

  it('cancels each track the hub has an id for', async () => {
    const acquisitions = planHubGet([track(), track({ externalIds: { deezerId: '999' } })]).acquisitions
      .map((entry, index) => ({ ...entry, acquisitionId: `acq_${index}`, state: 'downloading' as const }));
    cancel.mockResolvedValue(accepted(1, { state: 'cancelled' }));
    const { dispatch } = dispatchOf();

    const settled = await cancelHubGet({ connection, ref, want: wantWith(acquisitions), dispatch });

    expect(settled).toBe(2);
    expect(cancel.mock.calls.map(([, id]) => id)).toEqual(['acq_0', 'acq_1']);
  });

  it('looks a submitting Get up before deciding there is nothing to stop', async () => {
    // Cancelling the idea of a request is how a stopped row ends up with a file
    // arriving anyway: the hub has to say whether it ever got it.
    const acquisitions = planHubGet([track()]).acquisitions;
    read.mockResolvedValueOnce([accepted(1, { state: 'downloading' })]);
    cancel.mockResolvedValueOnce(accepted(1, { state: 'cancelled' }));
    const { dispatch } = dispatchOf();

    const settled = await cancelHubGet({ connection, ref, want: wantWith(acquisitions), dispatch });

    expect(settled).toBe(1);
    expect(read).toHaveBeenCalledWith(connection, acquisitions[0].request.clientRequestId);
    expect(cancel).toHaveBeenCalledWith(connection, 'acq_1');
  });

  it('settles a Get the hub never received without calling cancel for it', async () => {
    const acquisitions = planHubGet([track()]).acquisitions;
    read.mockResolvedValueOnce([]);
    const { actions, dispatch } = dispatchOf();

    const settled = await cancelHubGet({ connection, ref, want: wantWith(acquisitions), dispatch });
    const payload = actions[0].payload as { acquisitions: WantAcquisition[] };

    expect(settled).toBe(1);
    expect(cancel).not.toHaveBeenCalled();
    expect(payload.acquisitions[0].state).toBe('cancelled');
    expect(payload.acquisitions[0].request).toEqual(acquisitions[0].request);
  });

  it('leaves a Get alone when the hub cannot be reached, because unreachable is not stopped', async () => {
    const acquisitions = planHubGet([track()]).acquisitions;
    read.mockRejectedValueOnce(new BridgeError('NETWORK_ERROR'));
    const { actions, dispatch } = dispatchOf();

    const settled = await cancelHubGet({ connection, ref, want: wantWith(acquisitions), dispatch });

    expect(settled).toBe(0);
    expect(actions).toHaveLength(0);
  });

  it('does not offer to stop work that is already over', async () => {
    const acquisitions: WantAcquisition[] = [
      { request: planHubGet([track()]).acquisitions[0].request, acquisitionId: 'acq_1', state: 'available', updatedAt: 2 },
      { request: planHubGet([track()]).acquisitions[0].request, acquisitionId: 'acq_2', state: 'failed', updatedAt: 2 },
    ];
    const { dispatch } = dispatchOf();

    await expect(cancelHubGet({ connection, ref, want: wantWith(acquisitions), dispatch })).resolves.toBe(0);
    expect(cancel).not.toHaveBeenCalled();
  });

  it('accepts a hub that answers the cancel with nothing to stop', async () => {
    const acquisitions = planHubGet([track()]).acquisitions
      .map(entry => ({ ...entry, acquisitionId: 'acq_1', state: 'downloading' as const }));
    cancel.mockResolvedValueOnce(null);
    const { actions, dispatch } = dispatchOf();

    await expect(cancelHubGet({ connection, ref, want: wantWith(acquisitions), dispatch })).resolves.toBe(1);
    expect((actions[0].payload as { acquisitions: WantAcquisition[] }).acquisitions[0].state).toBe('cancelled');
  });
});

describe('hubAcquisitionFor', () => {
  const recorded = planHubGet([track()]).acquisitions;
  const want = { get: { startedAt: 1, acquisitions: recorded } };

  it('adopts an observation that names this want\'s track', () => {
    const entry = hubAcquisitionFor(want, accepted(1, { clientRequestId: recorded[0].request.clientRequestId, state: 'importing' }), 8);

    expect(entry).toMatchObject({ state: 'importing', acquisitionId: 'acq_1', updatedAt: 8 });
    expect(entry?.request).toEqual(recorded[0].request);
  });

  it('drops an observation about something this want never asked for', () => {
    // A want is the listener\'s note, not a log of everything the hub knows.
    expect(hubAcquisitionFor(want, accepted(1, { clientRequestId: 'other-key', trackId: 'nope' }), 8)).toBeNull();
  });
});

describe('record action shape', () => {
  it('types the batch as one want in one server\'s list', () => {
    const acquisition = planHubGet([track()]).acquisitions[0];

    expect(recordWantGet({ ...ref, startedAt: 1, acquisitions: [acquisition] })).toEqual({
      type: 'wants/recordWantGet',
      payload: { ...ref, startedAt: 1, acquisitions: [acquisition] },
    });
  });
});
