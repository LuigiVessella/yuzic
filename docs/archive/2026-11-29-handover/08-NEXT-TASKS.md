# Handover checkpoints

> Stato documentale: studio o snapshot storico; pianificazione e stato di allora superati. Per lo stato corrente: [indice](../../README.md) e [roadmap](../../roadmap/current.md).

## Phase 6A.4-W — Device acceptance

Verify the installed APK hash and match it to the coordinator report. With
external Autoplay enabled, reproduce the Annalisa and Justice cases and
collect the selected-source evidence result, native projection, advancing
sample and Bridge activation. Include manual Next, choosing a pending row,
local-to-external and external-to-local playback, natural end, album and
playlist ordering, and three consecutive transitions with the screen off.
Keep audible confirmation separate from engine events.

The 6A.2 mandate below is preserved as historical acceptance context.

## Phase 6A.2 — Continuous Playback and Recovery

## Windows task

1. Verify baseline against actual tested APK and working tree.
2. Make Next operate on logical PlaybackSession queue.
3. Preserve fast native skip for ready items.
4. Reuse an existing preparation when Next is pressed.
5. Start resolution for unresolved next candidate.
6. Enable tap on pending queue rows using shared coordinator.
7. Preserve queue, session and seed.
8. Support cancellation and Latest Playback Intent Wins.
9. Start prefetch once queue is stable and active audio is safe.
10. Keep one future preparation.
11. Replace fixed late 55-second policy with early/adaptive policy.
12. Continue after a genuine natural end when candidates remain.
13. Distinguish natural end from pause, stop and explicit cancellation.
14. Recover from a rejected candidate without needing a new
    playing=true sample.
15. Bound the total candidate attempts and recovery duration.
16. Investigate multi-artist seed identity.
17. Distinguish artist identity from exact recording identity.
18. Add specific source rejection diagnostics.
19. Keep ambiguous automatic sources rejected.
20. Preserve conservative listening attribution.

Do not silently play another recording when the user explicitly
selected a specific failed queue item.

## Source rejection diagnostics

Differentiate:
missing selectedSource
missing title
missing artist
missing required duration
incompatible title
incompatible artist
incompatible version
incompatible duration
insufficient identity evidence

Use controlled diagnostic values.
No credentials or raw authenticated URLs.

## Hub read-only task

Investigate 28 November 18:55-19:00 CET.

Specific rejected successor:
prefetch start 18:57:58.470
ambiguous source 18:58:49.856

Determine only from available evidence:
- Requested candidate.
- Session creation and ready times.
- Selected source type.
- Presence of sourceArtist/sourceTitle/sourceVersion.
- Presence of durationMs and metadataOrigin.
- GET audio, activate and DELETE.
- Upstream stop.
- Status of the previous active session.
- Whether any history was written for unplayed resource.

Do not invent missing metadata.
If necessary propose minimal redacted diagnostics.
Do not modify Hub services merely for this investigation.

## Acceptance tests

- Next with unresolved successor.
- Next with preparation already running.
- Tap pending row.
- Double tap without duplicate sessions.
- Select different pending item.
- Remove/reorder pending item.
- Pause or stop during recovery.
- New selection while preparation runs.
- Source rejected after final playing sample.
- Natural end while preparation is in flight.
- Retry next candidate after natural end.
- Disable Autoplay during recovery.
- Retiring slot still occupied.
- Multi-credit recordings with coherent main artist.
- Ambiguous artist identity.
- MusicBrainz 503.
- No listening event for prefetch.

## Real-device acceptance

Esibizionista:
Generate four recommendations.
Start early prefetch.
Allow seed to end naturally.
Observe automatic transition.
Continue for at least three transitions.

Next:
Press before successor ready.
Verify preparation status and valid handoff.
Repeat with direct queue tap.

Flower In A Hurricane:
Resolve Justice artist identity without assigning false recording MBID.
Obtain recommendations and attempt continuation.

Repeat with screen off.
Record actual audible gaps, not just player state.
Correlate timestamps with Hub.

## Later tasks

Native autonomous background handling.
Repeat and surviving-service reconstruction.
Complete Unified Listening.
Improve Music Intelligence.
Universal Favorites and Playlists.
Studio UI 2.0.
Release hardening.
