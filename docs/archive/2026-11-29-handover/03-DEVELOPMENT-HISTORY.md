# Development history

> Stato documentale: studio o snapshot storico; pianificazione e stato di allora superati. Per lo stato corrente: [indice](../../README.md) e [roadmap](../../roadmap/current.md).

## Phase 1 — SoulSync streaming

Manual external full-length streaming introduced.
Test package: com.arinora.rawarr.test.
Version family: 2.19.1-lv.1, Android versionCode 59.

Initial Bridge tests demonstrated full audio and Range responses.
Stronger by Kanye West reached ready in approximately 23.1 seconds.

External playback was excluded from normal Jellyfin reporting
because temporary IDs are not valid Jellyfin item IDs.

## Phase 2 — Playback Safety and Music Intelligence

PlaybackSession generations and serialized transport commands.
Global preparation and cancellation.
Current audio preserved during preparation.
RecommendationCandidate contract.
ListenBrainz Similar Recordings adapter with caching and rate limits.
Stable local Song Radio.
679 tests in 55 suites reported.

Native MediaSession bypass and ephemeral persistence remained open.

## Phase 3 — Unified Listening

Root cause of missing Jellyfin listens:
SoulSync was associated with admin instead of media.

Association corrected.
55 historical listens imported without resending.
Facil facil reported successfully to ListenBrainz.

Bridge reporting separated from audio GET/Range requests.
Audio requests alone are not evidence of listening.

## Phase 3A — Universal Play

Shared playRecording command and local-first selection.
Full playback from search, recent items, Home and more surfaces.
Explicit previews retained.
250 targeted tests reported.

Android demonstrated full playback and screen-off operation.
Esibizionista appeared in the public ListenBrainz account API
after server-mode delivery on 28 November.

External routing modes and native persistence still incomplete.

## Phase 4A — Unified Music Discovery

Single search pool, type groups and main result.
MusicIdentity and conservative reconciliation.
Shared rank fusion.
Home reorganized around musical purpose.
Daft Punk artist ranked ahead of unrelated homonymous tracks.

3628 tests in 431 suites and 52 additional targeted tests reported.
Physical device tested Home, search and recent items in light theme.
Live recommendation quality remained unverified.

APK SHA-256:
6ecab223ab11e3661752b7052b77e000595f40542e41d34103bd874f9aa7ccf8

## Phase 5A — Continuous Discovery foundations

Shared candidate collector for Home and player.
Explicit seed works without 20 prior listening events.
Pool up to 16, four local future recommendations.
RecordingReference separates music from resources.
prepareBridgeRecording separated from immediate handoff.
Versioned ephemeral native resource patch.

3633 tests in 431 suites reported.
External automatic progression remained disabled.
Android UI test blocked by locked phone.

## Phase 5B — Bridge lifecycle

Bridge supports current stream and future pending/ready stream.
Explicit activation, lease and occurrenceId.
SelectedSource metadata.
ListenBrainz modes.
Later correction preserves previous stream in retiring state.

12 simulated Hub tests reported.
Real continuity across three external streams not established.

## Phase 6A — Experimental Universal Autoplay

Logical queue holds unresolved external references.
Experimental external Autoplay default disabled.
New Bridge contract integrated.
55-second initial prefetch margin.
Native occurrence-related samples and crossfade guard.

3644 tests in 434 suites reported.

Device test initially showed only the seed in the queue.
No evidence of explicit prefetch in that test.
Artist Radio fallback missing in installed APK.
Recording MBID and Labs dependency could block discovery.

## Phase 6A.1 — Reliability and Discovery Recovery

Artist Radio fallback separated from Labs.
Discovery separated from audio availability.
Four unresolved references can enter logical queue.
Diagnostics of provider, ranking, commit and prefetch.
Retiring lifecycle aligned with Hub contract.
Uncertain final reporting handled without duplicate event retry.
120 targeted tests in 13 suites reported.

Latest Android test confirmed four external recommendations
for Esibizionista.

Prefetch started but source was rejected as ambiguous.
Next command saw only resolved native prefix.
Natural-end recovery remained insufficient.

Flower In A Hurricane failed artist identity resolution.
Separate Artist Radio test using Justice artist MBID succeeded.

## Phase 6A.2 — Proposed next implementation

Universal Next and queue tap.
Early prefetch.
Continuation after natural end.
Bounded candidate recovery.
Multi-artist credit resolution.
Specific rejection diagnostics.

Completion has not been established in the available context.