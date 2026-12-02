# Music First — Implementation Sequence

> Stato documentale: studio o snapshot storico; pianificazione e stato di allora superati. Per lo stato corrente: [indice](../../README.md) e [roadmap](../../roadmap/current.md).

Status: implementation planning only. No application changes, preference
migrations, consent changes, translation edits, commits, pushes or releases are
authorized by this sequence. The active technical priority remains 6A.6.1
Artwork Reliability; 6A.7 is suspended pending playback stabilization and
separate authorization.

The order is a set of gates, not a calendar estimate. A stage advances only
when its acceptance criteria are met. Preserve all unrelated existing work in
the frequently modified checkout.

## Stage 0 — 6A.6.1 Artwork Reliability (active priority)

**Goal:** establish why actual recommendation artwork is absent on-device and
fix only the confirmed cause, without altering playback sessions or unrelated
provider behavior.

| Work item | Impact | Risk | Likely files / systems | Depends on | Acceptance |
|---|---|---|---|---|---|
| Verify installed APK identity against the approved SHA-256, not just Android version; read current Cover Art Archive, ListenBrainz and External Autoplay settings without changing them. | Confirms the device is exercising the intended baseline and settings. | **High** if the wrong build is diagnosed or settings are altered. | APK artifact; `adb`; diagnostics/read-only Settings state; release manifest. | Phone connected and app accessible. | Record exact installed package/build identity and computed hash evidence; record actual preference values without toggling. If package contents cannot be hashed on-device, state the limitation and verify the installed artifact/source by another reproducible route. |
| Trace one real queue recommendation end-to-end: provider response → `RecommendationCandidate` → song/entity → `CoverSubject` → resolution/backups → MMKV → `useResolvedCover` → `MediaImage` → Queue → Player/mini-player/MediaSession. | Finds the exact lost or unresolved reference instead of treating a placeholder as the cause. | **High** if a cover refresh recreates an audio resource or changes queue state. | `src/domain/entities/Cover.ts`; `src/features/artwork/`; candidate and playback files; Queue, Player and media-item call sites; MMKV cover cache. | Verified baseline and consented account/source configuration. | A redacted trace identifies each reference, cache hit/miss, failure boundary and final rendered fallback for at least one real candidate. No title/token/Bridge session leakage in artifacts. |
| Compare actual ListenBrainz recommendation/metadata responses with the fixture contract, including recording MBID, release MBID vs release-group MBID, `caa_release_mbid`, `caa_id`, `archiveFront`, nested JSON shape and batch Metadata Recording request parameters. | Prevents fixture-shaped assumptions and invalid CAA lookups. | **Medium-high** if identifiers of different entity types are interchanged. | `src/providers/integration/listenbrainz/`; `src/providers/registry/coverBackups.ts`; artwork fixtures/tests; API docs. | A few real candidates available under existing consent; no new use enabled. | Sanitized examples and focused deterministic tests match the observed public response contract; no token, account secret or raw private URL in fixtures/logs. |
| Verify each available artwork path and its cache/restart behavior; assess the late-failure recovery without updating the audio session. | Confirms artwork survives Bridge playback and app restart. | **High** if recovery re-prepares or interrupts audio. | `src/features/artwork/`; `src/components/MediaImage.tsx`; Player/Queue/MediaSession artwork mapping; existing diagnostics. | A valid cover reference from the real trace. | Artwork is correct at suggestion, queue, current player and mini-player surfaces; a resolvable reference can repopulate after restart; playback resource/session identity and transitions remain unchanged. Mark MediaSession limitation if real-device evidence shows it retains stale art. |
| Test negative/fallback cases and compare Similar Recordings Labs disabled without changing the owner’s settings. | Separates no-art, temporary failure and feature/source behavior. | **Medium** if test setup mutates real preferences. | Artwork tests; source consent selectors; Labs switch; device diagnostics. | Positive-path trace. | Legitimate no-art and lookup failure fall back safely; disabled Labs does not silently invoke that feature; any live test uses a separately approved test configuration or read-only current state. |

**Exit gate:** publish an evidence-backed cause and narrow correction (or a
specific unresolved dependency), targeted tests, full relevant checks, and the
requested Test APK/JSON/incremental ZIP/SHA-256 manifest only if source changes
are authorized and built. Real-device artwork collaudo remains open until the
owner verifies the test build. Do not mark 6A.6 finally closed before that
device check.

## Stage 1 — 6A.7 Final Playback Stabilization (suspended)

Do not begin until Stage 0's root-cause work is stable, the playback baseline
is re-tested, and the owner explicitly resumes 6A.7. Its previously approved
scope is retained; this document does not broaden it.

| Work item | Impact | Risk | Likely files | Depends on | Acceptance |
|---|---|---|---|---|---|
| **A. Discovery states and configuration:** map existing pipeline state to search in progress, autoplay disabled, external autoplay disabled, sources not enabled, identity unresolved, temporary service outage, no relevant candidate, candidates exhausted and audio source unavailable. Keep discovery and audio-preparation budgets independent; retain seed and queue during bounded recovery. | Prevents false “no more music” and identity-error messages. | **High**: queue loss, duplicate candidates, consent changes or treating temporary outage as exhaustion. | `src/features/player/components/QueueStatus.tsx`; `src/features/playback/playingTypes.ts`; autoplay coordinator and tests; existing continuous-discovery docs; five locales. | Stage 0 closed; existing state model and recovery behavior mapped; no settings auto-enabled. | Deterministic tests cover each state and recovery; temporary service/prefetch failure never displays exhausted; retained seed/queue and independent budgets are asserted; all five locales pass. |
| **B. Search deep link:** fix `yuzic-test:///search` using the existing Expo Router/tab structure. Cover cold start, running app, navigation from current screen, Search tab focus, incomplete onboarding, unknown route and Back. | Makes a public Search link usable without changing tab architecture. | **Medium-high**: duplicate headers/back controls, wrong tab root or onboarding bypass. | `src/app/(home)/(tabs)/_layout.tsx`; Search route; root/deep-link routing and typed-route tests; navigation tests. | Route behavior and onboarding guards inspected; Stage 0 remains unaffected. | The deep link selects/focuses the existing Search tab on cold/warm paths; onboarding is respected; unknown paths still reach not-found; Back returns to the expected prior/root screen; no duplicate navigation UI. |
| **C. Universal Playback regression set:** consolidate direct play, compatible/ambiguous/incompatible source, explicit confirmation, next-candidate recovery, Next, queue tap, natural end, disabling autoplay during preparation, album/playlist behavior, 6A.5 reporting and 6A.6 artwork. | Protects interactions across playback, reporting and artwork. | **High**: synthetic listens, duplicate reporting, wrong-source playback, lost queue or artwork regression. | Existing playback, Bridge, Queue, reporting and artwork tests; `src/features/playback/`; `src/features/external-streaming/`; `src/features/player/`. | A and B changes isolated; test fixtures use no real account/listen submissions. | Focused deterministic tests cover each listed transition; no synthetic listen reaches the real account; existing suite/typecheck/lint/architecture gates pass; real device checks are separately recorded, not inferred from Jest. |

**Exit gate:** playback state, Search routing and test results reviewed together;
APK artifact built only when source-affecting changes require it and the
owner-authorized build process is available. Do not start Native Autonomous
Playback, alter Bridge/Hub/Jellyfin/VPN, or begin Unified Listener Profile.

## Stage 2 — Small independent UX improvements (require new authorization)

Start only after playback is stable and the owner approves the exact items.
Reuse current components/state and all five locales. Do not create a new
settings store or turn hiding a control into changing its value.

| Work item | Impact | Risk | Likely files | Depends on | Acceptance |
|---|---|---|---|---|---|
| Make current ListenBrainz Identity Lookup consent purpose, data scope, and independence from scrobbling clear in its existing row; expose current enabled state and a revoke path. | User understands and can control authenticated metadata lookups. | **High** if consent is broadened or disconnect semantics change accidentally. | ListenBrainz integration screen/slice/selectors; five locale files; settings tests. | Owner decides whether consent persists on disconnect; request payload reviewed. | Consent defaults and storage remain unchanged; scrobbling stays independently controlled; no lookup without consent; all localized copy accurately matches payload. |
| Correct onboarding and provider disclosures from measured request payloads; clarify the specific source uses enabled by the existing opt-in. | Informed, purpose-specific sharing. | **High** if copy understates identifiers or action enables more than described. | Onboarding discovery; source registry/sheets; locale files; consent tests. | Payload audit and owner review. | Copy matches exact request fields in five languages; no new use toggled; existing per-source use values round-trip unchanged. |
| Resolve the two Home visibility inconsistencies: legacy `homeServerSectionsEnabled` and `homeShelfVisibility.unifiedRecommendations`. | Users can understand or restore hidden sections. | **Medium-high** if legacy false values are lost or a mandatory shelf is changed without approval. | Home settings state/selectors, Home settings screen, `Explore`, tests. | Owner decides expose/retire behavior for each; storage/migration review. | Existing absent/true/false values preserved; one existing setting/action is used; source consent is unaffected; Home shelves render according to the agreed policy. |
| Clarify Autoplay vs External Autoplay in place, showing effective prerequisites rather than another switch. | Prevents confusing playback permission with data consent. | **High** if defaults or external source consent change. | Player settings; playback selectors; Queue/status presentation; locales/tests. | Stage 1A accepted; owner confirms wording and Labs treatment. | Same two persisted values/defaults; Queue and Settings reflect one general key; external playback remains off unless explicitly enabled and all source gates pass. |
| Add a contextual route from an empty local Library to the existing Local File Import action, if approved. | Helps listeners add local music from where the empty state occurs. | **Low-medium**: unintended permission prompt or duplicate import flow. | Local Library empty state; existing import component; navigation/locale tests. | Owner approves entry point; active local-server state handled. | Uses the existing picker and permission behavior; no new scan/store; dismissal and empty-state accessibility work. |
| Review and correct Offline versus server-unreachable language using existing connectivity signals. | Gives actionable recovery guidance. | **Low-medium** if network reachability is inferred from the wrong signal. | Home, Library, Player status components; connectivity helpers; locales. | Existing offline/unreachable signals confirmed. | Deterministic tests separate device offline from server unavailable; no labels change the actual connection state. |

**Stage gate:** each item has its own approval and tests. Do not batch consent,
Home persistence and playback behavior into one UX cleanup.

## Stage 3 — Studio UI 2.0 (roadmap work; separate approval)

These are product-structure changes, not prerequisites for fixing 6A.6.1.
Use the existing design system and the Music First vision; do not make a new
provider-specific shelf or second preference system.

| Work item | Impact | Risk | Likely files | Depends on | Acceptance |
|---|---|---|---|---|---|
| Progressive Settings navigation: Normal, Advanced, Labs and Developer Diagnostics are display levels only. Keep security/privacy controls reachable and visibly active; hidden controls retain their values. | Less infrastructure in the everyday path without deleting user choices. | **High** if a hidden consent, destructive action, or safety setting cannot be inspected/revoked. | `docs/design/Music-First-Settings-Architecture.md`; Settings home and section routes; existing slices/selectors; route/accessibility tests. | Owner approves level placement; inventory and compatibility tests complete. | No new persisted visibility level; all existing keys survive hide/show and upgrade; consent remains inspectable; deep links reach advanced controls; all locales and typed routes pass. |
| Recommendation/Home hierarchy: make Quick Picks, personalized candidates and optional external Discovery legible by source/purpose; provide intentional empty states for no local music/history without enabling external sources. | Home makes sense for new and existing listeners. | **Medium-high** if labels claim personalization or external data use starts automatically. | Home `Explore`, Quick Picks, recommendation sections/hooks, source shelves, Library empty states; locales. | Recommendation provenance and Home legacy preference decisions; Stage 0 artwork path stable. | Each shelf has an accurate provenance/eligibility description; no external request without its existing purpose consent; no empty-state action changes server/source settings. |
| Universal Search roadmap: decide and implement Tracks, Artists, Albums and Playlists semantics across local and external legs; preserve local playlist results and distinguish provider capability. | One comprehensible catalogue search. | **High** if local results disappear or unsupported remote playlist search is implied. | Search screen, filters, policy, local index, provider search contracts; typed routes/locales/tests. | Owner decides filter scope and provider capability representation; existing source-consent rules. | Tests prove the agreed local/external matrix; local playlists remain findable; unavailable providers are not represented as empty results; no provider endpoint is invented. |
| Coherent artist/album pages, queue and empty/loading/error patterns. Keep actual recordings/versions distinct; expose progress only when useful; preserve accessibility and current actions. | Reduces infrastructure burden across listening surfaces. | **High** for entity conflation or playback changes; **medium** for layout/accessibility regressions. | Artist/album screens; Queue; shared rows/tiles; `MediaImage`; existing navigation and design tokens. | Identity/artwork and playback stability; design review; no title-only merge. | Equivalent copies reconcile only with corroborated identity; versions remain distinct; TalkBack, large text, narrow window and all states pass device review. |
| Settings without a connected server; decide the device-settings path during onboarding/disconnection. | Appearance, language and accessibility remain reachable. | **Medium**: can disrupt onboarding, account removal or root navigation. | Settings root/layout; onboarding; account sheet; typed route/deep-link tests. | Owner approves route/entry behavior and privacy boundary. | Device-only settings reachable without server; server operations remain gated; Back/onboarding behavior and unknown links pass tests. |

## Stage 4 — Labs and Developer Diagnostics boundaries

| Keep here | Must remain visible/available | Acceptance boundary |
|---|---|---|
| Experimental External Autoplay and Similar Recordings Labs; developer diagnostics, request outcomes, event traces and explicit diagnostic export. | Active data consents, account connection status, enabled external playback state when relevant, playback failure/retry status, and a way to revoke sharing. | Labs is not a master consent or a way to bypass source gates. Diagnostics are opt-in to share, redact secrets, and can be cleared; normal playback screens never display HTTP status, MBID, Bridge session ID or internal state names. |

Do not use Labs placement to silently disable a persisted feature. A visibility
change affects presentation only; activation and consent continue to use their
current independent controls.

## Cross-stage validation and release discipline

- Read [CONTRIBUTING.md](../../../CONTRIBUTING.md) and current project instructions
  before implementation; use the documented targeted tests, then required
  suite/typecheck/lint/architecture gates for the changed area.
- Every new translation key is added to English, Italian, French, Japanese and
  Chinese in the same change; run locale completeness checks.
- Add focused tests for behavior introduced or fixed: state transitions,
  preference rehydration, privacy gating, routing and user-visible outcomes.
- Preserve the current server/provider contracts and avoid changes to
  SoulSync Bridge, Jellyfin, VPN or Hub unless separately authorized.
- Never generate real listening activity for verification. Keep account tokens,
  private URLs and Bridge credentials out of tests, logs and artifacts.
- Build and distribute APK/JSON/ZIP/hash artifacts only when the change affects
  the APK and the owner has authorized that build. No commit, push, tag or
  release without explicit authorization.

## Owner decisions required

1. Whether ListenBrainz metadata consent survives disconnect/reconnect.
2. Whether `homeServerSectionsEnabled` should be exposed or retired, and
   whether `unifiedRecommendations` is intentionally always visible.
3. Exact Search playlist filter scope: local, external, or both.
4. Whether Settings must be reachable without an active server, and the
   onboarding/back-navigation behavior.
5. Exact data-sharing disclosure after request-payload verification.
6. Labs placement and user-facing state for External Autoplay and Similar
   Recordings.
7. Whether any new artwork failure UI is needed beyond the existing fallback
   and diagnostic evidence.
