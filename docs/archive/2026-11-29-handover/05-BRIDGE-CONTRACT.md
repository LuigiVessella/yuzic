# SoulSync Bridge contract

> Stato documentale: studio o snapshot storico; pianificazione e stato di allora superati. Per lo stato corrente: [indice](../../README.md) e [roadmap](../../roadmap/current.md).

Source of truth:
Hub docs/YUZIC-SOULSYNC-BRIDGE.md and deployed bridge.py.

This document summarizes the contract reported on 28 November.
Verify current code and revision before implementation.

SoulSync version reported: 3.6.9.

Bridge image revision reported:
sha256:0f578a9670260548e0daaf1122147fd583cb660b2bde8d833068d26443dc0226

## Security

Private authenticated HTTPS via Tailscale Serve.
No Funnel.
Every route requires the device Bearer token.
SoulSync credentials stay server-side.
Device isolation enforced.
Unknown, expired or foreign session IDs return 404.

## Routes

GET /v1/health
POST /v1/sessions
GET /v1/sessions/{id}
GET /v1/sessions/{id}/audio
POST /v1/sessions/{id}/activate
GET /v1/sessions/{id}/lease
POST /v1/sessions/{id}/lease
POST /v1/sessions/{id}/playback
DELETE /v1/sessions/{id}

## Create example

{
  "title": "Song",
  "artist": "Artist",
  "album": "Album",
  "durationMs": 210000,
  "occurrenceId": "unique-occurrence",
  "activationMode": "explicit",
  "listenBrainzMode": "server"
}

Create response:
202 {"sessionId":"..."}

occurrenceId:
1-128 ASCII letters, digits, dot, hyphen, underscore or colon.
Same normalized request and occurrenceId: same session.
Different request under same occurrenceId: 409.
Guarantee exists only while session survives in Bridge process.
Repeat requires a new occurrence and session under current contract.

## Ready state

Includes:
- sessionId
- status
- progress
- errorCode
- audioPath
- selectedSource
- active
- retiring

selectedSource:
- selectionId
- sourceType
- displayTitle
- durationMs
- sizeBytes
- sourceArtist
- sourceTitle
- sourceVersion
- metadataOrigin
- identityStatus

Source fields may be absent or null.

metadataOrigin: filenameHeuristic
identityStatus: unverified

These are hints, not verified recording identifiers.
The installed upstream route does not return corroborated MBID/ISRC.
Compatible title, artist and duration do not prove audio identity.

## Lifecycle

Legacy mode onAudio:
First successful audio GET activates new session and replaces old.

Explicit mode:
A is active.
Prepare B without replacing A.
Open B audio with successful 200/206.
POST activate with B selectionId.
B becomes active; A becomes retiring.
A may continue new Range reads and final playback reporting.
After native detach and final reporting handling, DELETE A.
Then prepare the next successor as permitted.

Activation body:
{"selectionId":"..."}

A third activation can eliminate the oldest retiring session.
Do not allow this to interrupt a resource still used by the engine.

After DELETE, new Range requests fail with 409.
Already-open reads may finish.
416 does not open or activate audio.

New pending request replaces prior pending request.
Initial policy: one active stream, one future preparation,
with retiring lifecycle accounted for separately.

## Expiry

Preparation: 90 seconds from creation, not extended by lease.
Ready: 30 minutes idle, with active audio requests considered.

GET lease returns:
idleRemainingMs
preparationRemainingMs
audioInFlight

GET lease does not renew expiry.
POST lease renews inactivity period for supported states.
GET state and audio also update inactivity under current contract.
Restart loses sessions, cookies and in-memory idempotence.

## Reporting

POST playback example:

{
  "listenedMs": 12000,
  "durationMs": 210000,
  "listenBrainzMode": "server"
}

listenedMs is cumulative actual listening, not playhead position.
Exclude pause, seek and buffering.
Do not report prefetch or opened-but-unplayed resources.

Thresholds reported:
- 1 second: now-playing in server mode.
- 10 seconds: SoulSync history.
- min(half duration, 4 minutes): scrobble eligibility.
- Unknown duration: 4 minutes.
- Known duration <=30 seconds and previews excluded by Bridge.

Modes:
disabled: history only.
direct: history only at Bridge; Yuzic owns direct scrobble.
server: history and SoulSync now-playing/scrobble promotion.

scrobbleEligible does not prove final ListenBrainz delivery.

An uncertain log-play response is not retried blindly.
Eligibility errors may be retried with same cumulative progress.
Do not block playback forever on failed reporting.

## Error examples

UNAUTHORIZED
INVALID_REQUEST
NOT_FOUND
NOT_READY
OCCURRENCE_CONFLICT
SELECTION_MISMATCH
ACTIVATION_MODE_MISMATCH
NOT_RENEWABLE
CANCELLED
NOT_PLAYING
INVALID_PROGRESS
UPSTREAM_PLAYBACK_FAILED
UPSTREAM_PLAYBACK_UNCERTAIN
NO_MATCH
PREVIEW_UNAVAILABLE
PREPARATION_TIMEOUT

Check exact schemas in the original Hub document.

## Remaining questions

Stronger audio identity.
Persistent idempotence if necessary.
Real-world consecutive transitions.
Cleanup after crash.
Security credential rotation.