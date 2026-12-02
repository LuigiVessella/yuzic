import type { PlayerBackend } from '@/features/player/backend';
import type { MediaItem } from '@/features/player/mediaItem';
import { log } from '@/features/diagnostics/log';
import type { PlaybackSession } from '@/features/playback/playbackSession';
import type { PlayableResource } from '@/features/playback/playableResource';
import { retainQueueSegments, segmentAt, tagSegment } from '@/features/playback/playingQueue';
import type { PendingRecording } from '@/features/playback/recordingReference';
import type { BridgePlaybackReporter } from './bridgePlaybackReporter';
import { BridgeError, cancelBridgeTrack, getBridgeLease, renewBridgeLease, type BridgeConnection } from '@/providers/integration/externalStreaming/client';
import { autoplayTrace, type AutoplayTrace } from '@/features/diagnostics/autoplay';

const IDLE_LEASE_MS = 30 * 60_000;
const BRIDGE_LEASE_CHECK_MS = 5 * 60_000;

export function releaseUnplayedBridge(connection: BridgeConnection, sessionId: string, trace: AutoplayTrace) {
  void cancelBridgeTrack(connection, sessionId).then(
    () => trace('bridge-release', { outcome: 'released-unused' }),
    () => trace('bridge-release', { outcome: 'unconfirmed' }),
  );
}

async function maintainFutureBridgeLease(connection: BridgeConnection, sessionId: string, signal: AbortSignal, onExpired: () => void) {
  try {
    const lease = await getBridgeLease(connection, sessionId, signal);
    if (!signal.aborted && lease.idleRemainingMs <= 2 * BRIDGE_LEASE_CHECK_MS) await renewBridgeLease(connection, sessionId, signal);
  } catch (error) {
    if (!signal.aborted && error instanceof BridgeError && error.code === 'NOT_FOUND') onExpired();
  }
}

export function watchFutureBridgeLease(connection: BridgeConnection, sessionId: string, signal: AbortSignal, onExpired: () => void) {
  return setInterval(() => void maintainFutureBridgeLease(connection, sessionId, signal, onExpired), BRIDGE_LEASE_CHECK_MS);
}

export function projectBridgeSuccessor(
  session: PlaybackSession, backend: PlayerBackend, buildItem: (resource: PlayableResource) => MediaItem,
  entry: PendingRecording, resource: PlayableResource,
) {
  if (!session.takePending(entry.reference.occurrenceId)) return false;
  const index = session.queue().length;
  const playable = { ...resource, reference: { ...entry.reference, state: 'ready' as const } };
  session.setQueue([...session.queue(), playable]);
  session.setSegments(tagSegment(session.segments(), index, 1, { kind: 'autoplay-fill', contextId: entry.contextId }));
  backend.addMediaItems([buildItem(playable)]);
  session.bumpQueue();
  return true;
}

export function bridgeRecoveryTrace(session: PlaybackSession, index: number, id: string, endedAt: number) {
  const context = segmentAt(session.segments(), index);
  if (context && 'contextId' in context.source) {
    return { id: session.queue()[index].song.localId, trace: autoplayTrace(context.source.contextId, id), endedAt };
  }
}

function detachBridgeResource(session: PlaybackSession, backend: PlayerBackend, index: number) {
  const resources = session.queue();
  const currentIndex = session.currentIndex();
  if (!resources[index] || index === currentIndex) return false;
  const kept = resources.map((_, position) => position).filter(position => position !== index);
  session.setQueue(kept.map(position => resources[position]));
  session.setSegments(retainQueueSegments(session.segments(), kept));
  if (index < currentIndex) session.setCurrentIndex(currentIndex - 1);
  backend.removeMediaItem(index);
  session.bumpQueue();
  return true;
}

export function discardProjectedSuccessor(
  session: PlaybackSession, backend: PlayerBackend, reporter: BridgePlaybackReporter,
  mediaId: string, restore?: { entry: PendingRecording; index: number },
) {
  if (backend.getActiveMediaItem()?.mediaId === mediaId) return;
  const index = session.queue().findIndex(item => item.song.localId === mediaId);
  if (!detachBridgeResource(session, backend, index)) return;
  if (restore) {
    session.restorePending(restore.entry, restore.index);
    session.bumpQueue();
  }
  void Promise.resolve(backend.whenTransportSettles?.()).then(() => reporter.reconcileQueue(backend.getQueue())).catch(() => {});
}

export function createBridgeRetirement(
  session: PlaybackSession, backend: PlayerBackend, reporter: BridgePlaybackReporter, onRelease: () => void,
) {
  let release: { id: string; checking: boolean; expiryCheckAt?: number } | undefined;

  function check() {
    const retiring = release;
    if (!retiring || retiring.checking || (retiring.expiryCheckAt !== undefined && Date.now() < retiring.expiryCheckAt) ||
      backend.getQueue().some(item => item.mediaId === retiring.id)) return;
    retiring.checking = true;
    const result = retiring.expiryCheckAt === undefined ? reporter.waitForRelease(retiring.id, backend.getQueue())
      : reporter.hasExpired(retiring.id);
    void result.catch(() => false).then(confirmed => {
      log.integration.info('bridge retiring cleanup', { outcome: confirmed ? 'released' : 'awaiting-server-expiry' });
      if (confirmed) {
        release = undefined;
        onRelease();
      } else {
        retiring.expiryCheckAt = retiring.expiryCheckAt === undefined ? Date.now() + IDLE_LEASE_MS : Infinity;
        retiring.checking = false;
      }
    });
  }

  return {
    check,
    occupied: () => Boolean(release),
    observeCurrent(mediaId: string, formerMediaId?: string) {
      const current = session.currentIndex();
      const index = formerMediaId ? session.queue().findIndex(item => item.song.localId === formerMediaId) : current - 1;
      const previous = session.queue()[index];
      if (index >= current || previous?.song.contentKind !== 'externalStream' ||
        session.currentResource()?.song.localId !== mediaId || backend.getActiveMediaItem()?.mediaId !== mediaId) return;
      if (detachBridgeResource(session, backend, index)) {
        release ??= { id: previous.song.localId, checking: false };
        void Promise.resolve(backend.whenTransportSettles?.()).then(check, check);
      }
    },
  };
}
