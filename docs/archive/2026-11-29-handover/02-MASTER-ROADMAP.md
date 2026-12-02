# Master Roadmap

> Stato documentale: studio o snapshot storico; pianificazione e stato di allora superati. Per lo stato corrente: [indice](../../README.md) e [roadmap](../../roadmap/current.md).

Status vocabulary:
- IMPLEMENTED: source implementation reported.
- VERIFIED: demonstrated in the stated test scope.
- PARTIAL: implemented incompletely or not fully validated.
- OPEN: outstanding requirement.
- FUTURE: proposed evolution, not yet authorized as implementation.

## A. Universal Music Discovery

IMPLEMENTED:
- Unified Search and result groups by musical entity type.
- Main search result.
- MusicIdentity and conservative deduplication.
- Shared recommendation rank fusion.
- Unified recent tracks and recent queries.
- Home sections organized by musical purpose.

PARTIAL:
- External artist pages and release navigation.
- Artist identity resolution.
- Collaborations and featuring.
- Homonyms.
- Recording versions and release reconciliation.
- Offline search and real-device validation.
- Provider failure isolation.

FUTURE:
- Fully reconciled artist discographies.
- Unified album and release pages.
- Remote pagination beyond the collected result pool.
- Unified genre and mood exploration.
- Per-field metadata enrichment and provenance when useful.

## B. Universal Playback

VERIFIED in earlier device tests:
- Manual full-length SoulSync playback.
- Playback from search.
- Playback with screen off.
- Library-first and external playback paths.

IMPLEMENTED:
- Universal Play / playRecording.
- Download -> library -> Bridge -> unavailable.
- Explicit preview only.
- Application-level Latest Playback Intent Wins.
- Preserve current track while preparing replacement.

PARTIAL / OPEN:
- Full external album and mixed collection playback.
- Universal Next and Previous.
- Selecting unresolved queue items.
- Native command integration.
- Alternative source resolution after failures.
- Audio source identity and quality selection.

## C. Universal Queue and Autoplay

VERIFIED:
- Four unresolved external recommendations added on Android.
- External prefetch attempt started.

IMPLEMENTED / PARTIAL:
- PlaybackSession logical queue.
- RecordingReference.
- QueueSegment and playback context.
- Candidate pool of up to 16.
- Target of four future recordings.
- Shared recommendation collection.
- Stable session seed and batch refill.
- One external successor preparation.
- Bridge explicit activation.
- Logical queue visible before audio resolution.

OPEN:
- Advance to unresolved successor.
- Tap pending queue row.
- Early prefetch rather than fixed late threshold.
- Recover from rejected source.
- Continue after natural native queue exhaustion.
- Reliable consecutive external transitions.
- Repeat and Previous semantics.
- Reorder and removal under concurrent preparation.
- Refill with JavaScript suspended.
- Restore logical session safely.

FUTURE:
- Additional prepared successor if justified by measurements.
- Mixed-source gapless playback.
- Safe crossfade involving temporary resources.
- More advanced radio controls.

## D. Unified Listening

VERIFIED:
- SoulSync associated with Jellyfin user media.
- Library listening imported to SoulSync.
- External manual listening history.
- External server-mode ListenBrainz scrobble demonstrated.

PARTIAL / OPEN:
- Accurate actual listening time independent of seek.
- External Disabled/Direct/Server modes end-to-end.
- Direct external scrobbling with confirmed identity.
- Automatic external scrobbling.
- Repeat and replay occurrence accounting.
- Final reporting before cleanup.
- Avoid duplicate imports across systems.
- Delayed Jellyfin stop investigation.
- Exact audio identity.
- Persistent idempotence across restarts.

FUTURE:
- Unified in-app listening history.
- Unified listening statistics.

## E. Native Engine and Playback Safety

IMPLEMENTED:
- Versioned yuzic-engine 1.3.2 patch.
- Ephemeral native resources.
- Android snapshot exclusion of temporary URL and headers.
- Android/iOS disk cache bypass for ephemeral tracks.
- Historical Bridge ID migration.
- Preserve durable library resume point.
- Native playback samples with media ID and playing state.
- Crossfade disabled for temporary resources.

PARTIAL / OPEN:
- Native occurrence correlation.
- Native repeat and replay.
- MediaSession, lock-screen controls and Android Auto.
- App reattachment to surviving audio service.
- Reporter reconstruction.
- Process-death tests.
- Native autonomous continuation.
- iOS compilation and device tests.
- Verify legacy data removal and native log redaction.

FUTURE:
- Upstream submission or sustainable engine integration.

## F. Music Intelligence

IMPLEMENTED:
- Original ListenerModel.
- Shared rank fusion.
- Similar Recordings Labs integration.
- Artist Radio fallback.
- Jellyfin / AudioMuse candidate collection where suitable.
- Initial local-first Song Radio improvements.

PARTIAL / OPEN:
- Live recommendation quality and latency evaluation.
- Artist variety over multiple batches.
- Stable seed and resistance to musical drift.
- Robust fallback when recording and artist MBIDs are unavailable.
- Profile data from external listens.
- Deduplication of imported listening events.
- Distinguish skips, completion, failures and explicit dislikes.
- Smart Shuffle modernization.
- Compare AudioMuse and Jellyfin coverage.

FUTURE:
- Unified Listener Profile.
- Familiarity vs discovery controls.
- Daily Mix improvements.
- Weekly Discovery.
- Contextual and mood-based mixes.
- Artist and album discovery.
- Better explanation of recommendations.
- Long-term taste adaptation.

## G. Universal Music Collection

FUTURE:
- Stable external favorites.
- Universal favorites for songs, artists and albums.
- Mixed local/external persistent playlists.
- Playlist import/export and synchronization.
- Saved Song Radio and discovery sessions.
- Wishlist and acquisition workflow.
- Preserve Want/Get functionality.
- Reconcile favorites when a track enters the local library.
- Offline availability indicators.
- Optional offline acquisition where authorized.

Do not confuse a favorite with a file owned in the library.

## H. Studio UI 2.0

PARTIAL:
- Unified Home and search from Phase 4A.
- Existing style retained.
- Source-independent logical queue.

FUTURE:
- Refined Home organized by musical purpose.
- Resume listening.
- Daily Mix and Discovery Mix.
- Personalized recommendations.
- New releases and artists.
- Universal artist and album pages.
- Unified player and queue interaction.
- Integrated listening history and collection.
- Consistent empty/loading/error states.
- Accessibility, translations and dark-theme polish.
- Responsive layouts and tablet review.

No provider-specific recommendation shelves in the primary UI,
unless explicitly required by the owner or provider terms.

## I. SoulSync Bridge and Hub

IMPLEMENTED:
- Private authenticated Bridge.
- Independent cookies per session.
- Device ownership.
- Session preparation and Range streaming.
- Reporting of actual listening.
- Explicit activation.
- Active, pending and retiring lifecycle.
- Lease inspection and renewal.
- Occurrence-based create idempotence in memory.
- Three ListenBrainz modes.
- Selected source filename metadata hints.

OPEN:
- Real consecutive A -> B -> C transitions.
- Source identity stronger than filename heuristics.
- Persistent idempotence if required.
- Safe retry after uncertain reporting.
- Cleanup and reconciliation after process restart.
- More complete diagnostics.
- Performance measurements.
- Credential rotation.
- Check whether existing upstream APIs can expose stronger identity.

## J. Security, Performance and Quality

OPEN:
- Rotate previously exposed Bridge token and SoulSync API key.
- Update device credentials safely.
- Confirm old credentials are revoked.
- Safe diagnostic logs.
- Ensure no secret leakage in artifacts.
- Network timeout and backoff policies.
- Provider request budgets.
- Preparation latency and resource usage.
- Native persistence and cache audits.
- Real-device offline and dark-theme tests.
- Remaining Jest worker shutdown warning.
- Existing structural gate issues.

FUTURE:
- Performance regression suite.
- Long-session stress testing.
- More systematic music recommendation evaluation.

## K. Release and Upstream

FUTURE:
- Final regression matrix.
- Signed production/release APK.
- Versioning policy and changelog.
- Backup, migration and rollback.
- Upstream compatibility.
- Engine patch maintenance.
- Possible upstream contributions.
- Long-term fork maintenance.
- License and provider authorization review.

No commit, push or publication without permission.

## Recommended sequence

1. Rotate exposed credentials as a separate security task.
2. Phase 6A.2: Next, early prefetch and continuation recovery.
3. Real external A -> B -> C playback and further transitions.
4. Native autonomous background continuation.
5. Complete Unified Listening and audio identity handling.
6. Unified Listener Profile and recommendation quality.
7. Universal Favorites and Playlists.
8. Studio UI 2.0 refinement.
9. Final hardening, release and upstream strategy.

This sequence is a coordination proposal. It is not evidence that
later tasks have been implemented or authorized.