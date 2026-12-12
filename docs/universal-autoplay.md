# Universal Autoplay in Yuzic Test

External autoplay is an experimental Player setting, off by default. It uses the active Bridge connection on the local player. Ordinary albums, playlists and mixes keep their existing queue and transport.

## Queue and identity

`PlaybackSession` owns one ordered queue with a playable prefix and a pending suffix. The same pointer indexes the playable prefix. A pending entry carries a `RecordingReference` and the catalogue song that describes it. Its position is visible before its audio is resolved, with reorder and removal inside the pending suffix. Only a ready resource is projected into the native queue. Moving a ready row across the unresolved boundary is deferred.

A reference identifies the recording and its logical occurrence. A Bridge creation gets a new UUID or process-independent random ID for each intentional preparation. That ID is also used in the external media ID. The ephemeral Bridge session ID is separate. Retrying creation reuses the original serialized body and occurrence ID. An automatic repeat scheduled internally by the native engine still needs an explicit replay policy that obtains a fresh Bridge occurrence.

The seed is retained across batches. The initial pool holds up to 16 recordings and the logical queue aims for four future entries. When experimental external autoplay is enabled and fewer than four usable, distinct candidates remain after ranking, Artist Radio can use a known or unambiguous MusicBrainz artist ID, even when the recording MBID is unresolved. The client enriches the radio's exact recording IDs in a single ListenBrainz metadata request and requires single-artist credits, full duration and a compatible version. It filters interviews, mashups and similar non-music results. The separate Labs opt-in controls Similar Recordings. A public MusicBrainz 503 backs off for 15 seconds and is never cached as a lookup miss. [MusicBrainz recording search](https://musicbrainz.org/doc/MusicBrainz_API/Search#Recording) · [ListenBrainz Artist Radio](https://listenbrainz.readthedocs.io/en/latest/users/api/core.html#lb-radio).

## Preparation and promotion

In-app Next advances the first pending occurrence when the native queue has
no ready item ahead. Tapping a pending row can choose a different occurrence.
Both join an existing preparation of the same occurrence. Selecting a later
row advances to that occurrence once it is ready and preserves the relative
order of the remaining pending rows. An explicit failure leaves that choice
available to retry. The player and queue show a cancellable wait only when
advancing was requested or native playback has ended.

```mermaid
stateDiagram-v2
    [*] --> Unresolved
    Unresolved --> NativeQueued: library resource found
    Unresolved --> Preparing: Bridge slot available
    Preparing --> Ready: ready status and selected source
    Preparing --> Failed: cancelled, expired or error
    Ready --> Failed: inadequate source evidence
    Ready --> NativeQueued: append external resource
    NativeQueued --> Activating: advancing native sample identifies external occurrence
    NativeQueued --> Playing: library audio
    Activating --> Playing: activate acknowledged
    Activating --> Failed: promotion rejected
    Playing --> Waiting: native queue ends with pending references
    Waiting --> NativeQueued: ready result, explicit native skip and play
    Waiting --> Preparing: retry another eligible candidate
    Waiting --> Stopped: pause, stop, new intent, disabled or budget elapsed
    Playing --> Releasing: engine detaches occurrence
    Releasing --> Released: final report attempt and bounded DELETE after detach
```

The single successor slot starts as soon as playback and the logical queue
are stable and no playable successor exists. A current Bridge session must be
active, and a retiring slot must be released before preparing another external
resource. Local copies bypass external preparation. Live observations included
about 23 s for one track and an interval of 51.4 s from prefetch start to source
check for another. Starting eagerly removes the need for a fixed lead-time
estimate when a slot is available. Automatic recovery permits up to three
candidates for the current track and at most 120 s after native exhaustion.
That window can accommodate two preparations near the slower observation.
Next asks for the first eligible successor and shares the automatic budget.
Selecting a queue row requests that occurrence within the same waiting bound.
A failed row selection leaves the current track in place and marks only the
selected occurrence unavailable. Automatic prefetch can resume while the
current track plays, and a valid successor can start at its natural end.
The failed row remains available for an explicit retry and does not count
towards the target number of usable recommendations.
Foreground JavaScript checks active and queued Bridge leases every five minutes
and renews them when ten minutes or less remain.

Source diagnostics distinguish missing metadata, unconfirmed credits and
conflicts across title, artist, version and duration. An exact source title
with matching structured credits or explicitly paired credit text can qualify
an automatic handoff. A matching channel supports compatibility when title,
version and duration independently agree. An unrelated channel alone leaves
the artist unresolved. A legacy display label can supply evidence when it
explicitly pairs title and credit. Compatible audio remains unverified, so
the resolved resource carries no requested recording MBID or ISRC.

An automatic compatibility rejection releases the prepared session and moves
on to the next eligible occurrence. The rejected occurrence is excluded
from further automatic Bridge preparation in the same queue. A local copy
still takes precedence. A failed prefetch counts towards the automatic
budget even if the user selected its row while it was preparing. A fresh
row selection has its own timeout and consumes no automatic attempts.
Preparation logs distinguish the initiating trigger from the failure's
effect on the automatic budget.

Direct Play and automatic preparation share the Bridge resolver, response
parser and source compatibility evaluation. A compatible source can start in
either context. Generic Next and autoplay skip an ambiguous source. A
specific row selection or Direct Play can ask for confirmation and play an
ambiguous source without sending it to listening history or scrobbling.
Incompatible sources are discarded before native handoff.

Compatibility folds case, diacritics, whitespace and display punctuation.
Recognized credits and edition suffixes are evaluated separately. Other
parenthetical text stays in the title and cannot establish a translated or
alternative title on its own. A co-credit the requested title states in a wording
the parser leaves inside it — `Amica (con Madame)` — corroborates the same guest
spelled `(feat. Madame)` by another catalogue, so repeating a credit is not a
conflict; a guest only the source states still is. A duplicate literal suffix reported as a
title-derived version is ignored only when it is still present in the full
source title. The client's Bridge contract offers one selected source per
session. Under the H1 bridge that one source is chosen after the bridge has tried
up to three ordered candidates within the session deadline and reported the
rejected ones as optional `attemptCount`, `rejectedReasons` and `fallbackLevel`
fields; a pre-H1 session omits them and parses unchanged, and the bridge deployed
on 2026-12-11 carries the patch though the phone-side re-test of a rejected
candidate is still open. The client runs no second resolver and does not re-issue an
identical request merely because the bridge exhausted its candidates; multi-candidate
audio fallback stays a server responsibility. Neither `identityStatus: unverified`
nor a null `playedIdentity` credits the source with the requested recording MBID,
so the resolved resource keeps an empty external-id set for history and scrobbling.
Automatic recovery tries another eligible recording within its
budget.
The logical selection correlates preparation, ready metadata, projection,
advancing native playback, activation, progress and release. Logs keep
monotonic preparation time and wall time separate. After native exhaustion,
the time to the next advancing sample measures the engine transition.

Manual Universal Play uses the Bridge's `onAudio` mode and honors the current ListenBrainz route. Experimental successors use `activationMode:explicit`. Native playback evidence is retained per occurrence while `activate` is pending and sent when confirmed. If the reply is lost, the reporter checks the same session and selection for active or retiring status. On Android the engine reports cumulative audible time using a monotonic clock and tags samples with a sequence. A terminal sample can finish only its own occurrence. Played external prefixes detach after a subsequent resource is observed. The reporter joins the final acknowledged progress before DELETE. If the outcome is uncertain, it can release the retiring slot after detach without retrying the history event. Other unconfirmed final reports fall back to server expiry. A Bridge restart invalidates the current slot, and a later candidate can be tried within the attempt limit.

## Reporting and rollout

Each progress submission uses the current per-server preference. A server change switches a detaching session to history-only. Manual `server` delegates ListenBrainz submission and now-playing to SoulSync. The Bridge records history in all three modes. Yuzic defers direct submissions for unverified audio. Experimental automatic matches share SoulSync history alone until the two systems agree on evidence for external scrobbling. Already accepted submissions cannot be revoked by a later mode change.

The current Bridge moves the previous session to `retiring` at activation and accepts its Range requests and final playback until DELETE or expiry. It can keep one retiring session. The client waits for native detach and confirmed release before starting another external preparation. If DELETE cannot be confirmed it falls back to expiry and probes the lease once after the idle window. Local successors and manual controls remain available. Engine media controls and Android MediaSession can advance a ready native successor; their command availability is recomputed from the native queue after edits and advances. Next uses the pressed-skip target rather than automatic repeat, Previous may restart the current occurrence, and PreviousMediaItem selects only a strict predecessor. Pending candidates expose no native Next: activation, HTTP reporting, lease and candidate generation still need JavaScript. Repeat-one of a compatible Bridge track, or repeat-all with that sole track, reopens it with a new occurrence. Background continuity, reporter reattachment and repeat require device validation, as does Android Auto.

Diagnostics group `autoplay pipeline` records by selection. `bridge-registration` correlates the media, queue, occurrence and Bridge session IDs. The first native observation, activation, reporting acknowledgement and release use that trace. The records omit service addresses, credentials, and audio paths.
