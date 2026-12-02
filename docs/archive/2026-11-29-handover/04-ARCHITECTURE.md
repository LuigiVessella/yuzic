# Architecture

> Stato documentale: studio o snapshot storico; pianificazione e stato di allora superati. Per lo stato corrente: [indice](../../README.md) e [roadmap](../../roadmap/current.md).

## Environment

Windows project:
C:/Users/vesse/Progetti/yuzic

Branch:
feature/soulsync-streaming

Known base:
c272454b4398a9cbad548982824939eb02c5216f

Hub project:
 /home/luigi/Scrivania/MultimediaHub

Native engine:
yuzic-engine 1.3.2 with versioned patch.

## Core flow

Provider adapters
 -> MusicIdentity
 -> RecommendationCandidate
 -> Candidate collection
 -> Rank fusion
 -> PlaybackSession logical queue
 -> Local-first resolver
 -> Native playable projection
 -> Listening reporter

## Relevant source components

Names are historical references; inspect current paths before editing.

- musicIdentity.ts
- RecommendationCandidate.ts
- rankRecommendations.ts
- useDiscoveryRecommendations.ts
- useRecommendationCandidates.ts
- usePlaybackResources.ts
- playbackSession.ts
- autoplayCoordinator.ts
- autoplayFill.ts
- usePlayingCommands.ts
- transportController.ts
- PlayingContext.tsx
- Queue.tsx
- useBridgePlayback.ts
- prepareBridgeRecording
- bridgeContinuation.ts
- bridgeSourceEvidence.ts
- bridgePlaybackReporter.ts
- external streaming client.ts
- recommendationSources.ts
- diagnostics/autoplay.ts
- createEngineBackend.ts
- ContentKind.ts
- listenMeter.ts
- useScrobbling.ts
- scrobbleRoutingSelectors.ts
- yuzic-engine+1.3.2.patch

## Important identities

Do not conflate:

1. Recording identity.
2. Artist identity.
3. Release identity and release group.
4. Queue occurrence.
5. Listening occurrence.
6. Native media ID.
7. Playback intent generation.
8. Preparation attempt.
9. Bridge occurrenceId.
10. Bridge sessionId.
11. Bridge selectionId.
12. Diagnostic selection ID.

A repeated recording may have multiple intentional queue occurrences.
An audio resource may be temporary even when the musical identity
is durable.

## Queue design

PlaybackSession remains the authoritative musical ordering.
Logical queue may include unresolved references.
Native engine receives only valid, resolved playable resources.
Do not create a second independently advancing queue.

Keep the existing collection behavior.

The native prefix is not sufficient for deciding logical Next.
Transport commands must consult the authoritative musical queue.

## Playback safety

Register explicit user intent before asynchronous operations.
Revalidate generation after awaits.
A stale result must not replace the current track.
A stale prefetch must not cancel an active resource.
Preserve current audio until valid handoff when possible.

Never persist ephemeral audio URL or Bearer headers.
Persist durable recording references separately.
Restore external audio by fresh resolution, not expired session URL.

## Background architecture

Native playback may continue when the JS environment is suspended.
Do not infer that timers, activation, lease renewal, reporting
or refills remain reliable in that condition.

A minimal native-service coordinator may eventually be needed.
Investigate and test before selecting an architecture.

## Listening isolation

External tracks must not be sent to Jellyfin using synthetic
Bridge item IDs.

Do not simply flip ContentKind.isScrobbleable for externalStream.
Separate source-specific history, local listening model updates,
Jellyfin reporting and ListenBrainz routing.