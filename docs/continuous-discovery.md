# Continuous Discovery in Yuzic Test

An explicitly selected song can extend its queue when Autoplay is enabled. Yuzic starts the song using the existing local-first resolver and builds one pool of up to 16 recommendations from its original musical identity. It keeps up to four recommendations after the current track, including unresolved musical references when experimental external autoplay is enabled. Batches keep the original seed and a recent listening window. A low pool can trigger a bounded refresh after a cooldown. The queue labels the current track, user selections and recommendations, and explains when it is searching or has found no further candidates. Turning Autoplay off stops future additions and clears unresolved recommendations.

The Home and player share candidate collection and rank fusion. AudioMuse and the active server receive only usable library seeds. ListenBrainz Similar Recordings uses the seed's recording MBID or one corroborated by local-first matching, with the existing Labs permission. The initial seed works with an empty listener model. When the provider results contain few library tracks, the player can draw from the seed artist or genre in the local catalog. It restricts offline selection to downloaded files. When experimental external autoplay is enabled and a Bridge is configured, Artist Radio can supplement a thin **external** candidate pool. Eligible library and external recordings compete in the same ranking, with a penalty for repeated albums and a library representative preferred for duplicate recordings. The queue still limits an artist to two occurrences in the last five additions or queued tracks. Album and playlist starts keep their existing ordering, initial position, shuffle, repeat and legacy queue extension. Song Radio keeps its explicit command and skips generic library fallback.

## Queue and audio lifecycle

A missing recording MBID can be resolved for a standalone track when both
external autoplay and Similar Recordings are authorized. The Labs permission
alone allows the ID-based call. Identity follows known IDs, corroborated
MusicBrainz evidence, then the active account's separately opted-in
authenticated metadata lookup if needed.

```mermaid
flowchart TD
  A[Explicit playback intent] --> B[Local-first resolution]
  B --> C[Download or library resource]
  B --> D[Manual Bridge preparation]
  C --> E[PlaybackSession queue and native handoff]
  D --> E
  E --> F{Autoplay enabled on local output}
  F -->|Yes| G[Rank up to 16 candidates from the same seed]
  G --> H[Retain stable recording references in the candidate pool]
  H -->|Library resource available| I[Append up to four playable items]
  I -->|Three or fewer remain| H
  H -->|Experimental external autoplay| J[Stage unresolved references in the visible queue]
  J --> M[Resolve next reference and project only real audio]
  D --> K[Native playback progress]
  K --> L[Bridge reporting and release after detach]
```

The queue in `PlaybackSession` remains authoritative for app commands. Its existing segments distinguish collections, explicit or discovery singles, radio, curated mixes, manual additions and automatic fills. Phase 5A adds an optional `RecordingReference` to the single and its recommended occurrences. The reference carries a selection-scoped occurrence ID, the `MusicIdentity` used for matching, context, an optional library ID and resolution state. Only the playable projection carries a stream URL or authorization. The candidate pool has neither a playback pointer nor native resources. Existing collection occurrence and persistence behavior remains in use.

`prepareBridgeRecording` performs the asynchronous preparation independently of queue mutation and progress reporting. The manual play command still serializes session creation, registers Bridge reporting at handoff and cancels its own stale preparation. Without a configured Bridge, standalone Autoplay can still extend the queue from the library. A configured Bridge can fail at preparation time, which is handled by the existing continuation. The experimental successor path in [Universal Autoplay](universal-autoplay.md) uses the same queue and resolver.

Recommended songs retain the catalogue artwork or the typed release reference.
If only a recording MBID is present, visible artwork can trigger a batched lookup.
The resolver keys results by the musical reference and applies the same
cache and settings in Discovery, queue and player. A known library image
can supply the exact release, and a library artist image can serve as a
fallback before initials. Bridge preparation copies the existing cover reference.
Native now-playing metadata receives artwork known at projection time. Late
artwork affects the app surfaces through the resolver subscription.
If an image URL fails, a mounted app image can retry it once after the cache's
30-second backoff. The album fallback or placeholder is visible during backoff.

## Ephemeral resources

Discovery classifies each batch independently. An empty successful search, an exhausted pool, missing identity or source permissions, temporary provider failures and unavailable audio have separate queue messages. An empty temporary batch can get one deferred retry under the existing backoff. The current queue and the separate Bridge preparation budget stay in place. Retry filters both the previously seen recordings and duplicates within the incoming batch.

An explicit preview leaves durable playback state alone and does not request an Autoplay fill, including when Bridge continuation is enabled. If opening it fails, a still-current intent can restore the in-memory queue, index, position and play/pause state when the previous queue used durable resources. A retired Bridge session cannot be restored by replaying its old URL.

If the native engine exhausts its retries after an external occurrence ends early, the continuation can keep its existing successor and recover within the same time and attempt limits as an ordinary queue end. The error must identify the current occurrence. An explicit stop or pause remains authoritative.

The versioned patch for yuzic-engine 1.3.2 treats Bridge tracks as ephemeral. Android excludes them from native resumption, preserves the preceding durable resume point while a Bridge track is current, and uses an uncached upstream for their audio. It recognizes older Bridge media IDs for snapshot migration and cache eviction. iOS uses an ephemeral network session for ranged audio and bypasses the player disk cache, with eviction of legacy cache entries. Yuzic suspends its durable queue, position and mode writes while the current track is external. When it advances to a library recommendation it writes a library-only queue and remaps the active index.

Distinct native occurrence IDs, reconnection to a surviving service after JavaScript recreation, and occurrence-specific lifetime for Bridge replays still need verification before external automatic advancement. A Bridge item remains attached until it leaves the native queue, which can also retain that item as the played prefix. The reporter releases it after detachment and final acknowledgement, with server expiry as fallback. After process death the durable library state can resume. An external recording would need fresh resolution.

## Hub contract required for external autoplay

- Can one active stream and one pending or ready successor coexist through ongoing Range requests and a paused current track? Which action claims the active audio slot?
- What are the preparation and ready expiry rules? Can Yuzic query the remaining lease and refresh it without replacing the active audio? What does cancellation do to in-flight requests?
- Do parallel requests have idempotency, stable device ownership and generation protection across retries? Which status codes identify capacity, expiry, cancellation and retryable failures?
- Can the bridge return corroborated recording identity and source metadata independently of the audio URL? How can an ambiguous match be identified before progress is attributed?
- Can consecutive occurrences or replays use separate reporting keys, and how should Disabled, Direct, and On Server determine delivery to ListenBrainz while preserving SoulSync history?

The documented ListenBrainz artist radio endpoint is a potential fallback. It returns recording and artist identifiers and play counts, so a filtering stage would need corroborated recording metadata for interviews, mashups and unsuitable versions. The existing similarity adapter and local fallback serve the app. A documented, bounded MusicBrainz lookup can corroborate an explicit external seed before calling Similar Recordings. [ListenBrainz Core API](https://listenbrainz.readthedocs.io/en/latest/users/api/core.html#lb-radio).
