# Latest verified state

> Stato documentale: studio o snapshot storico; pianificazione e stato di allora superati. Per lo stato corrente: [indice](../../README.md) e [roadmap](../../roadmap/current.md).

## Phase 6A.4-W

The 6A.3 baseline APK and its manifest matched the audited working tree.
On Android, 6A.3 queued four external recommendations and prepared their
successor in 17–29 seconds. Five attempts reached ready and were rejected as
`missing-title`. The Hub 6A.4-H report attributes them to the loss of the
upstream result fields during serialization and a title-only filename.

The supplied Hub contract now supports `sourceResult` and optional
field-level provenance. The Windows client retains them and distinguishes
credit text, descriptive catalogue fields and channel names. Its simulation
of the 6A.4-H example still requires positive artist evidence for an
unrelated channel. Compatible audio remains unverified.

Next and the pending queue were implemented in 6A.2. The older notes below
describe the 6A.1 finding that motivated that work. Use the separate 6A.4-W
coordinator report for the current APK, checks and Android evidence.

## Historical 6A.1 snapshot

Evidence cutoff for this snapshot: Android report of 28 November 2026.

## Important artifact distinction

Earlier 6A.1 APK:
355910da2fa4cb969f8f2a5df84cf4a784e0e1bf8d5b63034f35e48f859490bf

Latest Android-tested build with Artist Radio correction:
c5da8d46e05d04f68dd231fcf0f0c05f3fcc2d52d3bd8374f9ce68020903f1c6

Do not treat these as the same build.

Earlier 6A.1 incremental ZIP hash:
6eb85436e50e50079eae4324c21daae75ee0f4d69902848e132ba253f0f7ae47

The original coordinator could read reports but could not
independently inspect that ZIP because file tools returned errors.

## Real Android test: Esibizionista

18:55:47.262 CET:
External seed selected.
No reconciled library copy.
External Autoplay enabled.

18:55:49.019:
Artist Radio returned 7 reconciled candidates in 1669 ms.
Similar Recordings Labs disabled.

18:55:49.025:
6 external candidates after ranking.
added=4 native=0 unresolved=4 external=4.

18:57:58.470:
Prefetch started.

18:58:49.856:
bridge-source outcome=ambiguous preparationMs=32840.

18:58:49.857:
bridge-preparation outcome=failed attempts=1.

Elapsed time from prefetch diagnostic start to rejection
was approximately 51.4 seconds.
This is not identical to preparationMs.

No subsequent native projection, activation or second attempt
was present in the captured selection diagnostics.

## Confirmed transport issue

skipToNext checks only resolved native prefix.
It returns when no ready successor exists.
It does not request resolution of first pending logical candidate.
Pending queue rows are disabled.

## Natural end issue

Recovery currently needs another native playing=true sample.
If the current song ends before retry, continuation can stop.
Exact ordering of final native end and source rejection was not
captured in the available report.

## Flower In A Hurricane

18:54:52:
Justice external seed.
recordingMbid=false artistMbid=false owned=false.

18:54:53.699:
Artist Radio pathway returned 503 and zero candidates.
Exact failing upstream route not established.

18:55:24.426:
artist-identity outcome=missing-or-ambiguous.

Separate public test using corroborated Justice artist MBID:
Artist Radio returned 12 recordings across 3 groups.
Metadata returned 12 rows.
10 passed preliminary single-credit and duration filtering.

This was not a successful phone playback test.

Likely issue:
Current artist resolver can reject plausible multi-credit recordings.
Specific response details were not captured.

## Hub evidence from earlier 17:04-17:35 test

Three manual-like sessions observed:
Two Esibizionista and one Flower In A Hurricane.

Creation -> audio open:
20 seconds, 80 seconds and 19 seconds.

These are not necessarily pure preparation durations.

No activate or lease observed.
No proof of explicit automatic successor preparation.
SoulSync declared successful reporting.
Independent final delivery not checked for every session.

## Latest progress assessment

VERIFIED:
Discovery can populate four external queue items.
Manual full-length external streaming works.
Earlier server-mode ListenBrainz delivery works.
Automatic prefetch request can start.

NOT VERIFIED:
Successful external automatic transition.
Three consecutive automatic transitions.
Reliable screen-off autonomous Autoplay.
Native repeat and surviving-service reconstruction.
Final external audio identity.
Complete automatic scrobbling.

## Current decision

Phase 6A.2 proposed to address the demonstrated failures.
No completion report has been received in this context.
Do not begin unrelated Studio UI changes before stabilizing playback.
