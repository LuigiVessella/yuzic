import type { PendingRecording, RecordingReference } from './recordingReference';
import type { AlbumDetail, PlaylistDetail } from '@/domain/entities/Detail';
import type { Song } from '@/domain/entities/Song';
import type { ExternalIds } from '@/domain/identity/ExternalIds';
import type { RepeatModeState, ShuffleMode } from '@/domain/playback/PlaybackModes';
import type { PlayableResource } from './playableResource';
import type { PlaybackIntent } from './playbackSession';

export interface PlaybackProgress {
  position: number;
  duration: number;
  buffered: number;
}

/** An album or playlist together with the tracks to queue from it. */
export type PlayableCollection = AlbumDetail | PlaylistDetail;

/** A catalogue row can defer its metadata lookup until the user presses Play. */
export type RecordingToPlay = Song | {
  key: string;
  recordingIds?: ExternalIds;
  loadSong: () => Promise<Song | null>;
};

export interface PlayingStateType {
  currentSong: Song | null;
  isPlaying: boolean;
  isBuffering: boolean;
  connectionInterrupted: boolean;
  currentIndex: number;
  /** @deprecated use repeatMode instead */
  repeatOn: boolean;
  repeatMode: RepeatModeState;
  shuffleMode: ShuffleMode;
  playbackSpeed: number;
  /** Player volume 0..1 (independent of the device's system volume). */
  volume: number;
  discoveryStatus?: import('./discoveryStatus').DiscoveryStatus;
  continuationStatus?: import('./playbackSession').PlaybackSnapshot['continuationStatus'];
}

export interface PlayingActionsType {
  pauseSong(): Promise<void>;
  resumeSong(): Promise<void>;
  seekSong(positionSeconds: number): void;
  /**
   * Seeks by `deltaSeconds` from the current position, clamped into the track.
   * Positive jumps forward, negative jumps back. Runs against the live
   * player position rather than any subscribed state, so callers stay
   * unsubscribed from the per-second progress ticks.
   */
  jumpBy(deltaSeconds: number): void;
  beginPlaybackIntent(): PlaybackIntent;
  playSong(song: Song, intent?: PlaybackIntent, selection?: import('./playingQueue').SingleTrackContext): Promise<void>;
  playRecording(recording: RecordingToPlay, selection?: import('./playingQueue').SingleTrackContext): Promise<void>;
  playExternalResource(resource: PlayableResource, intent: PlaybackIntent, seed?: Song, selection?: import('./playingQueue').SingleTrackContext): Promise<boolean>;
  playSongInCollection(
    selectedSong: Song,
    collection: PlayableCollection,
    shuffle?: boolean,
    intent?: PlaybackIntent,
  ): Promise<void>;
  /** Plays an arbitrary list of songs — a library screen, a genre, a filter —
   * rather than an album or playlist. */
  playSongs(
    songs: Song[],
    options?: { startIndex?: number; shuffle?: boolean; contextId?: string; selection?: 'radio' | 'curated-mix' },
    intent?: PlaybackIntent,
  ): Promise<void>;
  addCollectionToQueue(collection: PlayableCollection): void;
  shuffleCollectionToQueue(collection: PlayableCollection): void;
  skipTo(index: number): Promise<void>;
  skipToNext(): Promise<void>;
  playPending(occurrenceId: string): void;
  cancelContinuation(): void;
  skipToPrevious(): Promise<void>;
  getQueue(): Song[];
  getQueueReferences(): (RecordingReference | undefined)[];
  getPendingQueue(): readonly PendingRecording[];
  removePending(occurrenceId: string): void;
  resetQueue(): Promise<void>;
  moveTrack(fromIndex: number, toIndex: number): void;
  addToQueue(song: Song): void;
  playNext(song: Song): void;
  playSimilar(song: Song, intent?: PlaybackIntent): Promise<void>;
  startSongRadio(song: Song): Promise<void>;
  cycleShuffleMode(): Promise<void>;
  toggleRepeat(): void;
  setPlaybackSpeed(speed: number): void;
  /** Sets the in-app player volume 0..1. Clamped; doesn't touch device volume. */
  setVolume(volume: number): void;
}
