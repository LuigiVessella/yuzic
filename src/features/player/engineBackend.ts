import type { MediaItem } from './mediaItem';
import { loudnessFor, type Loudness } from '@/domain/entities/Loudness';
import { followsPreviousInQueue } from './followsPrevious';
import type { EngineEvent, Progress, Track } from 'yuzic-engine';

/**
 * yuzic-engine, wearing the shape the app already talks to.
 *
 * The app has ~40 `TrackPlayer.*` call sites across seven files, and rewriting
 * them to swap engines would be one enormous change that either works or does
 * not. This is the alternative: one module that answers the same calls, so the
 * swap becomes a choice of backend rather than a rewrite, and the two can be
 * compared on the same device by flipping it.
 *
 * **The obstacle this exists to solve is that the two APIs disagree about
 * time.** `TrackPlayer.getProgress()` returns a value; the engine returns a
 * promise, because it has to cross a bridge. Call sites like
 * `Math.floor(TrackPlayer.getProgress().position)` cannot be made async
 * without touching every one of them, which is the change this is avoiding.
 *
 * So the backend keeps a shadow — the last progress the engine reported, the
 * queue as it was last set, the index as of the last track change — and the
 * synchronous getters read from that. It is a cache of things the engine has
 * already said, not a guess: the engine pushes progress about four times a
 * second and pushes every track change, so the shadow is never far behind, and
 * the figures it serves were true when they were sent.
 *
 * What that costs is honesty about staleness, and it is worth stating plainly:
 * a `getProgress()` immediately after `seekTo()` returns the position before
 * the seek, until the next progress event lands. rntp has the same property
 * for the same reason — its "synchronous" getter is reading a cache the native
 * side pushes into — so this is not a regression, but it is a thing to know.
 */

/** The queue as the app hands it over, kept so the sync getters can answer. */
export interface Shadow {
  queue: MediaItem[];
  activeIndex: number;
  progress: Progress;
  /**
   * Where the previous track had got to when the engine moved off it.
   *
   * `progress` resets on a track change, and the app hears about the change
   * only after that reset — so a listener asking "how far into the outgoing
   * track were we?" read the new track's zero. That is what kept a song that
   * played through to its end from ever counting as a listen.
   */
  outgoingProgress: Progress;
  /**
   * How long the engine says the previous track was listened to, where it
   * said.
   *
   * Deliberately beside `outgoingProgress` rather than folded into it: they
   * are different quantities and this app has already been caught treating
   * them as one. The playhead is where the track was left — what decides
   * whether it ran out, and what a resume bookmark is. This is how much was
   * *heard*, which diverges the moment a crossfade is involved, because the
   * outgoing track goes on sounding through the fade while its playhead has
   * stopped being read. Feeding this to a bookmark would file a track someone
   * rewound as finished; feeding the playhead to a scrobble threshold
   * under-counts it. See `listenMeter`, which exists for exactly this
   * distinction.
   *
   * Undefined when the engine sent none — a hard cut, or an older engine —
   * and cleared on every track change so a figure from one transition cannot
   * be read against the next.
   */
  outgoingListenedSec?: number;
  playing: boolean;
}

const EMPTY_PROGRESS: Progress = { positionSec: 0, durationSec: 0, bufferedSec: 0 };

export function createShadow(): Shadow {
  return { queue: [], activeIndex: 0, progress: EMPTY_PROGRESS, outgoingProgress: EMPTY_PROGRESS, playing: false };
}

/**
 * Fold an engine event into the shadow, returning the next one.
 *
 * Pure, and separated from the module that owns a shadow, because this is the
 * part worth testing: every synchronous answer the app gets is derived from
 * whatever this function last decided, so a mistake here is a progress bar
 * that lies rather than an error anyone sees.
 */
export function applyEvent(shadow: Shadow, event: EngineEvent): Shadow {
  switch (event.type) {
    case 'progress':
      if (event.retired || (event.id && shadow.queue[shadow.activeIndex]?.mediaId !== event.id)) return shadow;
      return { ...shadow, progress: event.progress };

    case 'trackChange':
      return applyTrackChange(shadow, event, shadow.progress, event.previousListenedSec);

    case 'stateChange':
      return { ...shadow, playing: event.state === 'playing' };

    default:
      // queueChange carries no payload — what it means for the shadow is
      // `reconcileQueue`, which has to ask the engine and so cannot happen in
      // a pure fold. error/remoteCommand are the host's business.
      return shadow;
  }
}

/**
 * The fold behind a `trackChange`, with the outgoing figures handed in.
 *
 * `applyEvent` passes the shadow's current progress — the playhead of the
 * track being left, true at the moment the event is folded. A change deferred
 * behind pending transport is folded later, when the playhead has moved on,
 * so it captures the figures at arrival and passes them here instead: the
 * outgoing track's listen is settled from where it was left, not from where
 * the fold happened to run.
 *
 * Position resets with the track. Carrying the old one forward would show the
 * new track starting wherever the last one ended, for the fraction of a
 * second until the next progress event corrects it — visible as a jump
 * backwards on every track change. `outgoingListenedSec` is taken as sent,
 * including absent: assigning unconditionally is what keeps a hard cut from
 * reading the previous fade's figure.
 */
export function applyTrackChange(
  shadow: Shadow,
  event: Extract<EngineEvent, { type: 'trackChange' }>,
  outgoingProgress: Progress,
  outgoingListenedSec: number | undefined
): Shadow {
  return {
    ...shadow,
    activeIndex: event.index,
    outgoingProgress,
    outgoingListenedSec,
    progress: { ...EMPTY_PROGRESS, durationSec: shadow.queue[event.index]?.duration ?? 0 },
  };
}

/**
 * Replace the shadow's queue with the engine's, keeping the app's own items.
 *
 * Two things know what is in the queue, and they are not equals. The engine
 * owns membership and order: it is what actually plays, it applies an insert
 * or a move itself, and it resolves the cases the app cannot see — a remote
 * command from the lock screen, a track dropped because it could not be
 * opened, a queue restored into a fresh JavaScript context. The app owns what
 * each item *is*: it built the `MediaItem`, with the URL it resolved and the
 * headers it attached, and the engine cannot hand any of that back.
 *
 * So this takes order and membership from `engineIds` and looks each one up in
 * what the app already has. Before it existed, both sides did the splice
 * arithmetic separately and were expected to agree — and a disagreement did
 * not announce itself, it showed up later as the wrong song playing after a
 * remove, or an index pointing one track off.
 *
 * A track the app has never seen is taken from the engine's own record — its
 * URL, title, artist, artwork and headers, which is everything it was handed
 * when it was queued. That is a normal case, not a corner: a CarPlay or
 * Android Auto selection queues the tracks under the chosen row natively,
 * without the app, and a queue can outlive the JavaScript context that set
 * it. It used to become a stub carrying only its id, which nothing downstream
 * could play or name, so the app went on showing its old queue while the car
 * played another. Dropping it would be worse still: the two queues would be
 * different lengths, which makes every index after it wrong.
 */
export function reconcileQueue(
  shadow: Shadow,
  engineTracks: Track[],
  activeIndex: number
): Shadow {
  const known = new Map<string, MediaItem>();
  for (const item of shadow.queue) {
    if (item.mediaId != null && !known.has(item.mediaId)) known.set(item.mediaId, item);
  }

  const queue = engineTracks.map(track => known.get(track.id) ?? toMediaItem(track));
  // Clamped rather than trusted: an index past the end would make
  // `getActiveMediaItem` undefined and every caller of it wrong at once.
  const clamped = queue.length === 0
    ? 0
    : Math.min(Math.max(activeIndex, 0), queue.length - 1);

  return { ...shadow, queue, activeIndex: clamped };
}

/**
 * Whether the shadow already names the track the engine says just started.
 *
 * When it does not, the queue changed under the app — a car selection plays
 * natively and announces the new queue only after the track has started — and
 * the backend has to re-read the engine before telling the app, or the app
 * looks the index up in its old queue and shows another song. An event with
 * no id cannot be checked and is taken at its index, as before.
 */
export function shadowNamesTrack(shadow: Shadow, index: number, id: string | null | undefined): boolean {
  return !id || shadow.queue[index]?.mediaId === id;
}

/**
 * The URL, as a string the engine can open.
 *
 * rntp's `MediaUrl` is three things: a string, `{ uri }` (which
 * `buildTrackItem` produces for local files), or a **number** — a bundled
 * asset from `require('./sound.mp3')`. The engine fetches over HTTP or reads
 * `file://` and has no notion of the bundle, so a numeric asset has no
 * translation.
 *
 * Empty string rather than a throw: yuzic never builds one, so this is a
 * shape the type permits and the app does not use, and failing the whole
 * queue over an item that cannot occur would be the worse trade. It surfaces
 * as a playback error on that track if it ever does.
 */
function engineUri(url: MediaItem['url'] | undefined): string {
  if (typeof url === 'string') return url;
  if (typeof url === 'number') return '';
  if (url && typeof url.uri === 'string') return url.uri;
  return '';
}

/** The subset of `MediaItem` this needs, shared with `BrowseItem` (see
 * `engineBrowseNode`) so a browse-tree row converts to a wire `Track`
 * through this exact function rather than a second hand-rolled copy of it —
 * which is how the browse tree's `playable` track used to lose the
 * `artworkUri` that the queue's version always carried. */
export interface EngineTrackInput {
  mediaId?: string;
  url: MediaItem['url'];
  title?: string;
  artist?: string;
  albumTitle?: string;
  artworkUrl?: string;
  duration?: number;
  continuous?: boolean;
  ephemeral?: boolean;
  headers?: Record<string, string>;
  artworkHeaders?: Record<string, string>;
  loudness?: Loudness;
  albumId?: string;
  discNumber?: number;
  trackNumber?: number;
}

/**
 * The app's `MediaItem` (or a `BrowseItem` row) as the engine's `Track`.
 *
 * `previous` is the item this one sits behind in the queue, where there is
 * one, and it exists only to answer `followsPrevious` — a track has no way to
 * know it continues an album join by looking at itself. A caller that has no
 * neighbour to offer (a browse row, a lone insert at the head of the queue)
 * leaves it out and gets exactly the `Track` it got before.
 */
export function toEngineTrack(item: EngineTrackInput, previous?: EngineTrackInput): Track {
  const uri = engineUri(item.url);
  return {
    // `mediaId` is optional to rntp and always set by `buildTrackItem`, but the
    // engine keys its disk cache on this — so falling back to the URL keeps a
    // track that omits one cacheable under *something* stable, rather than
    // every such track sharing the empty-string entry.
    id: item.mediaId ?? uri,
    uri,
    title: item.title ?? '',
    artist: item.artist,
    album: item.albumTitle || undefined,
    artworkUri: engineUri(item.artworkUrl) || undefined,
    // Absent, not zero: the engine treats an unknown duration differently from
    // a zero one when it clamps a crossfade.
    durationSec: item.duration,
    // A radio station. The engine reads it with a stream parser; told nothing,
    // it waits for the end of a broadcast and the station never starts.
    ...(item.continuous ? { continuous: true } : {}),
    ...(item.ephemeral ? { ephemeral: true } : {}),
    // Ephemeral request headers for a header-authenticated server (Plex behind
    // a Basic-auth proxy). Two distinct fields: the engine fetches the stream
    // and the artwork independently. Set only when present, so an unprotected
    // server's Track is byte-for-byte what it was.
    ...(item.headers ? { headers: item.headers } : {}),
    ...(item.artworkHeaders ? { artworkHeaders: item.artworkHeaders } : {}),
    // The measurement, not the decision. `Track` holds one gain figure, so the
    // track figure is what it gets; whether to apply it at all is the engine's
    // own `setReplayGain` policy, which it re-reads live — including for the
    // track already playing. Sending the album figure instead would mean
    // rebuilding the queue whenever the setting changed, which is why album
    // mode waits on the engine carrying both.
    ...engineGain(item.loudness),
    // A join the record was mastered with, which a gapless-aware crossfade
    // hard-cuts instead of fading across. Set only when true, so a track with
    // no neighbour or no album numbering is byte-for-byte what it was.
    ...(followsPreviousInQueue(previous, item) ? { followsPrevious: true } : {}),
  };
}

/** The gain fields, present only for a track the origin actually measured. */
function engineGain(loudness: Loudness | undefined): {
  replayGainDb?: number;
  replayGainPeak?: number;
} {
  const { gainDb, peak } = loudnessFor(loudness, 'track');
  return {
    ...(gainDb === undefined ? {} : { replayGainDb: gainDb }),
    ...(peak === undefined ? {} : { replayGainPeak: peak }),
  };
}

/** And back, for the queue getter the app reads synchronously. */
export function toMediaItem(track: Track): MediaItem {
  return {
    mediaId: track.id,
    title: track.title,
    artist: track.artist,
    albumTitle: track.album ?? '',
    duration: track.durationSec,
    url: track.uri,
    artworkUrl: track.artworkUri,
    ...(track.continuous ? { continuous: true } : {}),
    ...(track.ephemeral ? { ephemeral: true } : {}),
    ...(track.headers ? { headers: track.headers } : {}),
    ...(track.artworkHeaders ? { artworkHeaders: track.artworkHeaders } : {}),
  };
}

/**
 * The progress shape the app expects, from the engine's.
 *
 * Two renames and one semantic difference. The engine reports `bufferedSec` on
 * the same timeline as the position — 14 means "buffered up to 0:14" — whereas
 * a caller asking "how much runway is left" wants the difference. Converted
 * here rather than changed in the engine, because absolute is the right answer
 * for drawing a buffering bar and this is the one caller that wants otherwise.
 */
export function toPlaybackProgress(progress: Progress): {
  position: number;
  duration: number;
  buffered: number;
} {
  return {
    position: progress.positionSec,
    duration: progress.durationSec,
    buffered: Math.max(0, progress.bufferedSec - progress.positionSec),
  };
}
