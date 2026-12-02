# Music intelligence and recommendation design

> Stato documentale: studio o snapshot storico; pianificazione e stato di allora superati. Per lo stato corrente: [indice](../../README.md) e [roadmap](../../roadmap/current.md).

## Provider roles

MusicBrainz:
Identity, recording and release metadata.

ListenBrainz:
Behavioral similarity, Similar Recordings, Artist Radio and mixes.

AudioMuse:
Acoustic similarity for usable library seeds.

Jellyfin:
Library, local history and server-supported recommendations.

Deezer:
Existing authorized catalog/discovery paths.
Do not expand caching or background API use without verifying rights.

SoulSync:
Audio resolution, not the primary music identity authority.

ListenerModel:
User preferences and local listening signals.

## Shared pipeline

Collect candidates independently.
Isolate each provider error.
Reconcile compatible identities.
Preserve distinct musical versions.
Fuse rank positions rather than raw incompatible provider scores.
Add limited consensus and preference contributions.
Apply diversity and recent-track exclusions.
Resolve downloaded/library copies without changing recording identity.

Phase 4A rank contribution:
1 / (1 + 0.18 * position), plus other bounded adjustments.
Current implementation must be inspected before retuning.

## Discovery

Explicit seed must work without the ListenerModel's original
20-event threshold.

Similar Recordings requires a usable recording MBID and Labs opt-in.
Artist Radio requires usable artist identity, not recording identity.
Artist Radio permission must be independent of Labs where configured.

Use local library seed for AudioMuse and Jellyfin when available.
Do not invent a library item for an external seed.

For recording ambiguity:
Do not assign arbitrary recording MBID.

For artist radio:
If multiple plausible recordings share a corroborated main artist,
that artist may be suitable even when version identity is unresolved.

Do not automatically treat the first credit as main artist.
Handle featuring, collaborations and artist homonyms.

## Error handling

Provider errors must not block other sources.
Cache successful metadata according to allowed terms.
Do not permanently negative-cache transient 503 responses.
Bound requests, concurrency, retries and enrichment.
Use cancellation and cooldown.
Avoid repeated empty queries.

## Autoplay ranking

Keep the original seed as musical anchor.
Also consider recent listening context.
Avoid repeated artists and recordings across batches.
Replenish progressively without unbounded growth.
Do not replace user-selected items.
Prefer a usable local audio copy for a recording.

Initial proposed target:
16 candidates in a pool.
Four future logical queue items.
One future external audio preparation.

Values are tuning parameters, not eternal product requirements.

## Audio identity

Separate identity for recommendation from identity for attribution.

An artist-level match may be sufficient for Artist Radio.
A recording reference may be sufficient for queue display.
Filename compatibility is not verified audio identity.

Reject incompatible or ambiguous automatic sources.
Do not attach uncorroborated MBID or ISRC to audio.
Keep manual and automatic reporting policies explicit.

## Unified Listener Profile — unfinished

Include confirmed external listening events eventually.
Deduplicate imported Jellyfin and SoulSync events.
Stable event identity is mandatory.
Separate completion, skip, explicit dislike and technical failure.
Never infer dislike from an unavailable stream.

Do not silently enable duplicate ListenBrainz channels.

## Evaluation seeds

Roads — Portishead
Teardrop — Massive Attack
Get Lucky — Daft Punk
Everything in Its Right Place — Radiohead
Money Trees — Kendrick Lamar
Napule e — Pino Daniele (verify exact version)
Nuvole Bianche — Ludovico Einaudi
Nothing Else Matters — Metallica
Esibizionista — Annalisa
Flower In A Hurricane — Justice and credited collaborators

Earlier API checks and fixtures do not establish live ranking quality.
Evaluate relevance, artist diversity, versions, duplicate rate,
latency, library matches and actual playback availability.