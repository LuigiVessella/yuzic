# Yuzic 6B — Native Autonomous Playback · Increment Report

Canonical report for phase 6B. **Current status (2026-12-04): closed for the
implemented scope, with the limitations listed in the reconciliation below.**
The first increment is preserved below as
history; the second increment follows it. Both live uncommitted in the working
tree of `feature/6b-native-autonomous-playback` (HEAD `d8213e9f`); the first
increment was originally written on `feature/soulsync-streaming` and carried
over to the dedicated branch without Git consolidation yet.

---

## First increment — Native Session & Queue Ownership

Date: 2026-12-02 · Branch at the time: `feature/soulsync-streaming` · Scope: Native Session & Queue Ownership, first increment · No APK, no device, no real playback, no commits.

## 1. Real gap found

In `createEngineBackend`'s engine listener, a `trackChange` that arrives while a transport command of the app's is still in flight (the MediaSession / Bluetooth / car-selection case racing a UI command) is **deferred until the transport settles — and then never folded into the shadow with its own figures**. `applyEvent` was skipped on that path, so:

- `outgoingProgress` / `outgoingListenedSec` — the quantities the outgoing track's listen checkpoint and scrobble are settled from — stayed at the *previous* transition's values (or empty), losing the native transition entirely;
- when the shadow did not yet name the track (engine-originated queue), the reconcile path replaced the queue but preserved the stale outgoing figures as well.

A second, related defect: a **duplicated `trackChange`** (the bridge re-emits one on a native retry of a truncated file) was folded and re-emitted to the app as a brand-new transition — resetting outgoing figures and risking one listen becoming two reports.

## 2. Previous behaviour

Deferred native transition: `getOutgoingProgress()` returned the previous transition's playhead (0 in a fresh session) and `getOutgoingListenedSec()` the previous event's figure; the app heard one `trackChange` but settled the outgoing track from wrong numbers. Duplicate event: the app heard two `trackChange` events for one transition.

## 3. Test that failed first

`src/features/player/createEngineBackend.test.ts`:
- *folds a native track change deferred behind pending transport with the progress it arrived with* — failed with `expected 42, received 0` on outgoing position;
- *ignores a duplicated track change until progress proves a new occurrence* — failed with two emitted `trackChange` where one was expected.

Both written before the fix, against the existing mocked-engine harness; the other 46 tests in the file passed unchanged.

## 4. Fix implemented

- `engineBackend.ts`: new pure `applyTrackChange(shadow, event, outgoingProgress, outgoingListenedSec)`; `applyEvent`'s `trackChange` case now delegates to it passing the shadow's current progress (identical behaviour to before).
- `createEngineBackend.ts`: the deferred branch captures `shadow.progress` and `event.previousListenedSec` **at event time** and folds them after the transport settles (full fold when the shadow then names the track, outgoing-only update when the reconcile path adopts the queue); duplicate guard — an identical `index`+`id` announcement with no `progress` in between is dropped, while progress between two identical announcements (a repeat-one restart) proves a real new occurrence.
- `engineBrowseNode.ts` (new): `toBrowseNode` moved out of `engineBackend.ts` purely to satisfy the `file-shape` gate (402 > 400 lines) without touching the allowlist; behaviour byte-identical, single conversion path preserved.

## 5. Files changed

- `src/features/player/engineBackend.ts` (applyTrackChange extracted; browse conversion moved out)
- `src/features/player/engineBrowseNode.ts` (new, moved code)
- `src/features/player/createEngineBackend.ts` (deferred fold with captured figures; duplicate guard; import update)
- `src/features/player/createEngineBackend.test.ts` (two new regression tests)

## 6. Behaviour after the fix

A native transition deferred behind pending transport settles the outgoing track from the playhead and listened seconds the event carried; a re-emitted identical transition is invisible to the app; a repeat-one restart still reports as a new occurrence because progress flows between the two announcements. UI-originated Next/Queue-tap paths are untouched (same fold as before, now through `applyTrackChange`).

## 7. Automated tests

- Targeted (player/playback/external-streaming): 71 suites / 817 tests PASS, then post-split player 29 / 244 PASS.
- Full Jest: 447 suites / 3 801 tests PASS pre-split. **Post-split re-run completed** at the start of the second increment (2026-12-02, before any second-increment edit): 447 suites / 3 801 tests PASS, exit 0 — log `build/6b-gates/jest-full-first-increment.log`. The first increment's final state is certified.
- `tsc --noEmit`: clean. `npm run lint` (expo lint): exit 0. Architecture checks: 8/8 ok, no allowlist edits. `git diff --check`: clean.
- No Kotlin/native change in this increment, so no native compile gate was required.

## 8. Limits that remain

- The reconcile path (engine-originated queue adopted after transport) still carries the outgoing track's last `progress` as the new track's until the next progress event (~1 s): a cosmetic bar staleness, same class as the documented seek staleness.
- A late `stateChange('ended')` belonging to an outgoing occurrence is still attributed to the current `activeId` in `enginePlaybackSamples` (no id/sequence on stateChange events); suppressed only by the duration/position tolerance. Candidate for the next increment.
- `adoptEngineQueue` still only fills an empty shadow: a JS reconnect onto a non-empty shadow relies on the next `queueChange`/`trackChange` to correct the active index.
- MediaSession/Android Auto paths verified only at the JS reconciliation layer; no DHU or device validation in this increment.

## 9. Recommended next increment

Attribute transport-state events to an occurrence: carry the engine's occurrence/sequence into `stateChange` (engine contract addition, JS-compatible) or guard `queueEnded` in `enginePlaybackSamples` against a transition that happened after the ended was emitted; then reconcile the active index on JS reconnect with a non-empty shadow (index-only adoption after transport settles).

**6B FIRST INCREMENT — PASS**

---

## Second increment — Occurrence-safe Native Events & Reconciliation

Date: 2026-12-02 · Branch: `feature/6b-native-autonomous-playback` · HEAD `d8213e9f` + working tree · No APK, no device, no ADB, no DHU, no real playback, no commits. SoulSync, Bridge, Jellyfin, Hub, accounts, scrobbling routes, UI, versioning untouched.

### 1. Bugs demonstrated (fixtures failed before the patch)

**A. Late `ended` attributed to the wrong occurrence.** `stateChange('ended')` carries no occurrence id, and `enginePlaybackSamples` attributed it to whatever `activeId` was at processing time. After a transition `moveTo` resets `duration` to 0, so the tolerance check (`!duration`) passed vacuously: an `ended` belonging to the outgoing track emitted `queueEnded` for the track that had just started — a false end that drives `bridgeContinuation.recoverEnd` / `bridgeRepeat` into a premature continuation over playing music. The same held for a **repeat-one restart** (same-id `trackChange`): `moveTo` early-returned, keeping the previous occurrence's near-end position, so the previous occurrence's late ended passed the tolerance.

**B. No reconciliation when JavaScript returns over a non-empty shadow.** `adoptEngineQueue` only fills an empty shadow at setup. The engine plays on while JS is suspended and its events reach no listener; on return, a populated shadow kept a stale active index (and, if the car had replaced the queue, stale membership) until the next transition — the app showed the wrong song over the engine's music.

### 2. Real event path reconstructed (read-only engine sources in the npm pin)

- `node_modules/yuzic-engine/src/types.ts` (1.3.2): `stateChange` has **no** id/sequence; only `progress` carries `sequence`. A native contract extension would need an engine release on both platforms — out of scope here, so the guard is JS-side, as the handover permits.
- `EngineCore.kt` `emitStateIfChanged`: `ended` is emitted only when the queue is exhausted (`queue.nextIndex == null`); `lastState` deliberately not updated on suppression. `handleTrackFinished` retries truncated files (the duplicate-`trackChange` source the first increment guarded).
- Events reach JS through Expo `sendEvent` (`YuzicEngineModule.kt`): **lost while JS is suspended, not buffered** — only up to three final retired progress samples are retained natively (`detachedFinalProgress`). Hence a return-time read is the only way to learn what the engine did.

### 3. Tests that failed first

12 failures / 54 passes on the pre-patch run (log `build/6b-gates/jest-targeted-failing-first.log`):
- `enginePlaybackSamples.test.ts` (2): late ended after an id change, and after a same-id restart, emitted `queueEnded` — `expected false, received true`.
- `createEngineBackend.test.ts` (9): false `queueEnded` through the full listener path (late ended after transition; repeat-one restart); `backend.reconcileAfterResume is not a function` for the seven reconciliation fixtures.
- `usePlayerSetup.test.tsx` (1): foreground return made no reconciliation call (0 vs 1).

### 4. Fix implemented (minimal delta, no native change)

- **`enginePlaybackSamples.ts`** — occurrence guard: `sampledCurrent` (the active occurrence has produced an accepted progress sample, including a retired final one) and `hadPreviousOccurrence`. `ended` emits `queueEnded` only when `(sampledCurrent || !hadPreviousOccurrence)` plus the existing duration/position tolerance. A same-id announcement that reaches the module is a proven new occurrence (the backend drops re-emissions with no progress between): it re-arms the guard and resets position/duration **without** a retired bridge emit — the outgoing figures belong to the shadow's transition, and a second retirement would flush one listen twice. The first occurrence of a session has no outgoing one to own a late ended, so it is taken as sent (preserves the existing exhaustion behaviour).
- **`engineQueueSync.ts`** — new `reconcileAfterResume()`: reads `getQueue`/`getActiveIndex`; ignores the snapshot if a queue edit or a live transition landed during the read (queue-reference + active-index generation guard); never takes an empty answer as a clear; `reconcileQueue` keeps the app's items by id (URLs, headers, ephemeral Bridge resources never re-resolved). Emits `queueChange` only when membership/order changed and `trackChange` only when the index changed — nothing when the engine has not moved, so no double settle. On an index move the outgoing figures become the left track's **own last-known playhead** with `outgoingListenedSec: undefined`: the true figures went with the suspended events, and reusing the previous transition's would file one track's listen against another.
- **`createEngineBackend.ts`** — `reconcileAfterResume()` gated on `engineQueueKnown()` and wrapped in `afterTransport`, so in-flight commands settle first.
- **`backend.ts`** — optional `reconcileAfterResume?(): void` on `PlayerBackend` (a backend with no native life of its own has nothing to realign).
- **`usePlayerSetup.ts`** — `AppState.change` background/inactive → active calls it, the same foreground seam HomeLayout uses for the catalog.

### 5. Files changed

- `src/features/player/enginePlaybackSamples.ts` (occurrence guard)
- `src/features/player/engineQueueSync.ts` (`reconcileAfterResume`)
- `src/features/player/createEngineBackend.ts` (gated method)
- `src/features/player/backend.ts` (optional interface method)
- `src/features/playback/usePlayerSetup.ts` (AppState seam)
- Tests: `enginePlaybackSamples.test.ts` (+2), `createEngineBackend.test.ts` (+9), `usePlayerSetup.test.tsx` (+1)
- Docs: `docs/architecture.md` (both patterns, same change), this report.

### 6. Automated gates (logs in `build/6b-gates/`, gitignored)

- Targeted (3 suites): **66/66 PASS** after the fix — `jest-targeted-after-fix.log`.
- Wide targeted (player + playback + external-streaming): **71 suites / 829 tests PASS** — `jest-targeted-wide.log`.
- Full Jest: **447 suites / 3 813 tests PASS**, exit 0 — `jest-full-second-increment.log`.
- `tsc --noEmit`: clean — `tsc-second-increment.log`.
- `npm run lint` (expo lint): exit 0 — `lint-second-increment.log`.
- `npm run architecture:check`: **8/8 ok**, no allowlist edits — `architecture-second-increment.log`.
- `git diff --check`: clean (pre-existing LF→CRLF warnings only).
- No Kotlin/native change, so no native compile gate was required.

### 7. Verification coverage requested by the handover

- **Next / Queue tap after reconcile**: fixture folds both normally after a resume realign.
- **Repeat One**: same-id restart is a new occurrence; the previous late ended cannot end it; the first increment's duplicate guard is unchanged.
- **Ephemeral Bridge resources**: the resume reconcile keeps the app's own Bridge item (id, URL, headers, `ephemeral`) — no re-resolution, no expired-URL replay; the retired-sample path still marks the occurrence sampled.
- **Transport protection**: the resume read waits behind a pending `skipToNext`; a snapshot superseded by a live transition is ignored.
- **No double reporting**: no events when nothing moved; `trackChange` only on a real index move; the coordinator settles the outgoing listen once, from the left track's own figures.

### 8. Limits that remain

- A last track shorter than the ~1 s progress tick, ending immediately after a transition with no sample of its own, will not emit `queueEnded` (the guard's deliberate trade: a false end is worse than a missed sub-second one). The definitive fix is an occurrence/sequence id on `stateChange` in the engine contract — both platforms, `Tools/parity.py` — which needs an engine release and a pin bump.
- The resume outgoing playhead is the last figure JS saw before suspension: it understates what was heard while suspended (those events are lost natively). An undercount, never a double report; the listened figure is deliberately absent.
- An engine that answers empty at resume is not taken as a clear; a real native clear during suspension is still learned at the next `queueChange`.
- MediaSession / Android Auto paths verified only at the JS reconciliation layer. **No APK, no device, no DHU validation in this increment** — 6A.7's on-device validation and 6B's remain pending together.

### 9. Recommended next increment

Engine contract addition: carry the occurrence/sequence into `stateChange` (JS-compatible, both native platforms, parity-checked), replacing the heuristic guard with exact attribution; then a combined 6A.7 + 6B device/DHU validation pass on a fork test APK.

**6B SECOND INCREMENT — PASS** (sources and automated gates; device validation outstanding)

---

## Third increment — Native Occurrence Identity Contract

Date: 2026-12-02 · Branch: `feature/6b-native-autonomous-playback` · HEAD `d8213e9f` + working tree · No APK, no device, no ADB, no DHU, no real playback, no commits/push/tag/release. SoulSync, Bridge, Jellyfin, consents, UI, app version untouched.

### 1. Contract verified, and the meaning of `sequence`

The installed pin is `yuzic-engine@1.3.2` **plus the fork patch** `patches/yuzic-engine+1.3.2.patch`, which had already added `id/playing/sequence/listenedMs/retired` to `progress`. `sequence` is a **per-emission sample counter** (`++progressSequence` in `EngineCore.emitProgress`), not an occurrence identity: it advances on every progress tick, so it cannot pair a `stateChange` with the track instance it belongs to. `stateChange` and `trackChange` carried **no** occurrence tag. The second increment's sampling guard was therefore a heuristic.

### 2. Path chosen for the engine change

There is no local engine repo checkout (the engine is consumed from npm). The repo's established, persistent mechanism for engine deltas is **patch-package**: `node_modules/yuzic-engine` was edited only as the working step, then `npx patch-package yuzic-engine` regenerated `patches/yuzic-engine+1.3.2.patch` (the definitive artifact, applied by the mandatory postinstall). The native build caches `.cxx`/`build` inside the package were parked aside during regeneration and **restored byte-for-byte** afterwards. No direct `node_modules` edit is the solution.

### 3. Contract delta (both platforms + TypeScript)

- **Types**: `occurrence?: number` added to `stateChange` and `trackChange` in `src/types.ts` and `lib/types.d.ts`; `toEvent` passes it through with a `typeof number` guard in `src/YuzicEngine.ts` and `lib/YuzicEngine.js` (absent → `undefined`, so old payloads stay compatible).
- **Android** (`EngineCore.kt`): `private var occurrence` incremented in `loadActiveTrack` and at the crossover midpoint (after `swapVoices`), so it always names the active voice's track instance — advance, repeat-one restart, truncated-file retry of the same id, crossfade. Attached to `onStateChange` and both `onTrackChange` emission sites.
- **iOS** (`PlaybackEngine.swift` + `YuzicEngineModule.swift`): `private(set) public var occurrence` incremented in `move(to:)`, in `beginTrack` when `!announced`, and at the crossover midpoint; `forward` attaches `engine?.occurrence` to `onStateChange`/`onTrackChange`. Same points as Android.
- **Host JS**: `enginePlaybackSamples` accepts an `ended` that names the active occurrence even with zero samples, rejects any other, and keeps the second increment's sampling guard as the **fallback for events without the tag**. The backend duplicate guard becomes exact when both announcements carry the tag (same occurrence = one transition whatever progress flowed; new occurrence of the same id = a real restart), heuristic otherwise. Queue, Next, ephemeral Bridge items, pending candidates and reporting are unchanged; no double settle.

### 4. Fixtures that failed first

6 red before the host logic (log `build/6b-gates/jest-third-failing-first.log`): 3 in `enginePlaybackSamples.test.ts` (current-occurrence ended with zero samples; superseded-occurrence ended after a repeat-one restart sampled near its end; same-occurrence re-emission must not reset the playhead) and 3 in `createEngineBackend.test.ts` (same-occurrence re-emission dropped despite progress between; new-occurrence restart folded with no progress between; late ended judged by its tag through the full listener path). All green after the logic; the second increment's tag-less fixtures stay green (backward compatibility).

### 5. Patch integrity

- `git apply --check -R patches/yuzic-engine+1.3.2.patch`: OK (patch matches `node_modules` exactly).
- `npx patch-package --error-on-fail` (the repo's postinstall gate): OK.
- Fork markers preserved (ephemeral audio/resumption, Windows FFmpeg build, media-session activity): 26 references intact; 19 files in the patch.
- Normalized to LF per `.gitattributes` (`patches/*.patch text eol=lf`).

### 6. Gates (logs in `build/6b-gates/`)

- Targeted (samples + backend): **70/70 PASS** — `jest-third-after-logic.log`.
- Wide (player + playback + external-streaming): **71 suites / 835 tests PASS** — `jest-third-wide.log`.
- Full Jest: **447 suites / 3 819 tests PASS**, exit 0 — `jest-full-third-increment.log`.
- `tsc --noEmit`: clean — `tsc-third-increment.log`. `npm run lint`: exit 0 — `lint-third-increment.log`.
- `npm run architecture:check`: **8/8 ok**, no allowlist edits — `architecture-third-increment.log`.
- `git diff --check -- src docs`: **clean**. Full-tree `git diff --check` flags 18 lines, **all** intrinsic blank-context whitespace in the regenerated patch (HEAD already carries 42 of the same class); the patch is validated by patch-package instead. No source regression.

### 7. Native gate — precise block

- **Kotlin compile attempted**: `:yuzic-engine:compileDebugKotlin --offline` with the portable JDK 17 + Android SDK + Node on PATH. It **failed before reaching the engine task**, on `:react-native-worklets:compileDebugJavaWithJavac` — a third-party module that does not depend on yuzic-engine and fails on its own javac in this offline environment. Unrelated to the engine delta; not reproduced as an engine compile error.
- **Swift compile**: unavailable (no Xcode on Windows).
- **`Tools/parity.py`**: unavailable (lives in the engine repo, absent from the checkout and the npm package). Parity verified **manually**: both platforms increment at the same three start points and emit `occurrence` on the same two events; the TS contract and `toEvent` cover both.

### 8. Limits that remain

- The native emission is **implemented in source on both platforms but not compiled or run here**. The installed `6A.7-test-r4` APK does **not** carry the contract: at runtime today the host still uses the heuristic fallback. The tag reaches a device only with the next fork APK build carrying the patch (or an upstream engine release + pin bump). The zero-sample sub-second limitation is lifted **only once the tag is present at runtime**.
- No APK, device or DHU validation in this increment; 6A.7 + 6B on-device validation remain pending together.

### 9. Next gate

A fork test APK build carrying the regenerated patch, then device/DHU validation of occurrence-tagged `ended` (late ended, repeat-one, retry) and the 6A.7 recovery paths; upstream, an engine release of the occurrence contract with `Tools/parity.py` and a pin bump.

**6B THIRD INCREMENT — PARTIAL** (contract delta complete and JS-verified on both platforms in source; native compile/run blocked by an unrelated worklets build failure and unavailable Swift toolchain; device validation outstanding)

---

## Runtime Stabilization r2 — device defects from 6B-test-r1

Date: 2026-12-03 · Branch: `feature/6b-native-autonomous-playback` · HEAD `d8213e9f` + working tree · Evidence: `build/6b-native-gate-20261203/phone-check/` (Mi MIX 2S, `6B-test-r1` installed). No phone/ADB/DHU/real audio used here, no APK, no commits. All three 6B increments preserved.

### 1. Repeat One — FAIL → corrected on sources

**Demonstrated** (`media-observations.txt`): with Repeat One on Jellyfin, PARTIRE DA TE reached its end (position 221057 ms) and stayed paused — `state=2, speed=0.0`, `updated` frozen at 415684 across repeat-3…repeat-settle. The position never reset and no track change fired.

**Precise cause**: each voice holds ONE media item and `setPauseAtEndOfMediaItems(true)` stops it at the end; the engine advances by hand from `handleTrackFinished`, which is triggered **only** by `onPlaybackStateChanged(STATE_ENDED)`. `applyPlayerRepeat` set Media3's own `REPEAT_MODE_ONE`/`ALL` on that single-item player, giving Media3 a "next" period — so it paused at the item boundary in `STATE_READY` (via `onPlayWhenReadyChanged(END_OF_MEDIA_ITEM)`) and **never reached `STATE_ENDED`**. The manual advance never ran. Repeat Off worked because a single item with no repeat does reach `STATE_ENDED`.

**Fix** (engine patch): new pure `playerRepeatMode()` returns `Player.REPEAT_MODE_OFF` unconditionally; `applyPlayerRepeat` uses it. Repeat is solely the engine queue's decision (`queue.nextIndex` already honours one/all, ephemeral, crossfade). Regression: `android/src/test/.../PlayerRepeatModeTest.kt` asserts the players stay OFF (the pre-fix mapping returned ONE/ALL, which it forbids). Repeat Off/All, Next, crossfade, occurrence identity, Queue and reporting are unchanged — the advance path they use is the same `STATE_ENDED → nextIndex` one, now reachable for every mode.

### 2. Black screen — FAIL → rendering cause demonstrated, nulling sequence unproven (no invented fix)

**Demonstrated rendering path**: `PlayingScreen.tsx` returns a bare `<View backgroundColor={onDark.background}/>` when `currentSong` is null; `PlayerHost.tsx` paints the cover-wash `LinearGradient` behind it. Player open + `currentSong` null = exactly `user-black-screen.png` (full-screen gradient, no header/controls/bar) while MediaSession played Esibizionista at 96.129 s.

**Uncertainty**: *why* `currentSong` became null on foreground is **not captured** in the evidence. The logcat shows only ReactHost pause/resume (no JS reload, no error); Esibizionista is a Bridge external stream excluded from Redux queue persistence, so a lost in-memory mapping would not be restorable — but that mechanism is plausible, not proven here. Per the mandate, no correction is invented and the player is not restarted as a workaround. **Next device pass must capture** the session `currentResource`/queue and the engine queue/index at the foreground transition (and whether a `trackChange` fired) to pin the nulling sequence.

### 3. External Next — investigated, no safe contract (no fix)

**Demonstrated** (`media-observations.txt`): the external session's actions bitmask is 257938 vs 257970 for library playback — a difference of **32 = `ACTION_SKIP_TO_NEXT`**, i.e. Next is absent. `PlaybackService.getAvailableCommands` offers Next iff `queue.nextIndex != null`; for an ephemeral Bridge track `nextIndex`/`skipNextIndex` are null, and `seekToNext` routes only to `core.skipToNext()` (the native queue). The JS Bridge continuation prepares successors from in-app commands and `queueEnded`/`endedEarly`, **not** from a MediaSession Next — there is no existing contract routing session Next to a JS prepare. Exposing Next would be a dead button. Per the mandate it is not exposed artificially; a real fix needs a new session→JS prepare contract (a new cross-layer system), out of scope here. The distinction is documented: native prepared successors (`queue.nextIndex`) vs JS pending candidates (Bridge continuation).

### 4. Gates (logs in `build/6b-gates/`)

- Full Jest: **447 suites / 3 819 tests PASS** — `jest-full-r2.log`. `tsc --noEmit` clean, `npm run lint` exit 0, architecture **8/8** (no allowlist edits), `git diff --check -- src docs` clean.
- Patch integrity: `git apply --check -R --ignore-whitespace` OK and `npx patch-package --error-on-fail` OK (the CRLF in the working `node_modules` copy is a Windows apply artifact; the patch file is LF per `.gitattributes`). Repeat One fix + test present in the patch.
- Kotlin: the earlier `--offline` block was an **offline cache miss** (`react-android`/`hermes` debug AARs absent from the Gradle cache), not a Worklets incompatibility — the same classification the Native Build Integration Gate below reached. Without `--offline`, `:yuzic-engine:compileDebugKotlin` **PASS** (deprecation warnings only) and `:yuzic-engine:testDebugUnitTest --tests dev.yuzic.engine.PlayerRepeatModeTest` **PASS** (1 test, 0 failures, 0 errors — `kotlin-test-r2-online.log`, `BUILD SUCCESSFUL`). The regression is executed, not merely written. On-device confirmation of the restart still required (the installed `6B-test-r1` predates this fix).

### 5. Environment note

Regenerating the patch pruned the dev dependencies (`@types/jest`, `jest`); restored with `npm install --include=dev --ignore-scripts` (AGENTS' cache-preserving form). The engine patch in `node_modules` survived; the native `.cxx`/`build` caches were parked during regeneration and restored.

**6B RUNTIME STABILIZATION — PARTIAL** (Repeat One corrected on sources, Kotlin compile + `PlayerRepeatModeTest` executed PASS, on-device confirmation pending; black-screen nulling sequence unproven and external Next lacking a safe contract — both documented, no invented fixes)

## Native Build Integration Gate — 3 December 2026

**Android native compile and APK integration: PASS. Runtime: NOT TESTED.**
Branch `feature/6b-native-autonomous-playback`, HEAD `d8213e9f` with the
three existing increments uncommitted. No application/native source fix,
dependency upgrade, version change, installation, actual listening, commit,
push, tag or publication was performed in this gate.

### Cause of the previous block

The complete `build/6b-gates/kotlin-compile.log` identifies dependency
resolution, not a Java source/compiler error: `--offline` could not find
`react-android-0.83.4-debug.aar` and `hermes-android-0.14.1-debug.aar` in the
Gradle cache. The task named `compileDebugJavaWithJavac` failed while
resolving `debugCompileClasspath`, before javac compiled Worklets.
Classification: **environmental offline cache miss**, not a demonstrated
Worklets incompatibility or engine regression. Removing `--offline` let
Gradle fetch those exact pinned Maven artifacts. No workaround or version
update was necessary.

### Native compilation and actual packaged contract

- `:react-native-worklets:compileDebugJavaWithJavac` and
  `:yuzic-engine:compileDebugKotlin`: **PASS**, build exit 0.
- Official `tools/fork/build-apk.ps1 -Channel Test -Phase 6B-test-r1`:
  **PASS**, including `:yuzic-engine:compileReleaseKotlin`, JS bundling and
  `:app:assembleRelease`. This is a standalone Release-variant Test APK,
  not a published release.
- `yuzic-engine` remains exactly **1.3.2**. The fork patch passes
  `git apply --reverse --check` before compilation, after pruning and
  after the APK build. Native/source/distributed-JS hashes stayed identical
  throughout these steps; the patch itself was not edited.
- Android `EngineCore.kt`, iOS `PlaybackEngine.swift`/`YuzicEngineModule.swift`,
  source TS and distributed `lib/YuzicEngine.js`/`lib/types.d.ts` carry the
  `occurrence` contract. Both distributed JS event mappings preserve the
  numeric tag. Swift source inspection is not an iOS compile result.
- `javap` verifies the compiled Debug and Release `EngineCore.class` field
  and payload literals. Independent **DEX disassembly from the signed APK**
  verifies `occurrence:J`, `onStateChange`, `onTrackChange` and three
  `const-string "occurrence"` payload sites. The packaged JS bundle also
  contains the occurrence property. This proves packaging, not runtime
  event delivery or correct behaviour on a phone.

### Candidate APK and identity

- [6B-test-r1 APK](../../build/Yuzic-Test-2.19.1-lv.1-fase-6B-test-r1-arm64.apk)
- [Official build metadata](../../build/Yuzic-Test-2.19.1-lv.1-fase-6B-test-r1-arm64.json)
- SHA-256: `2306df4bbe12963bcd4b94e01e38a6cb937b47a58905ccb18debaaa9996d76f2`.
- Package `com.arinora.rawarr.test`, version `2.19.1-lv.1-test`, code **59**;
  ARM64 only, min SDK 24, target SDK 36, not debuggable.
- APK signature v2 verified with the existing Test certificate:
  `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`.
  No expo-dev-client/dev-launcher classes found in the packaged DEX.
  The APK hash remained identical after read-only inspection.

### State protection and checks

`build/6b-native-gate-20261203/` contains the initial Git state/delta,
byte-preserved `.snapshot` copies of 22 relevant files, 75 pre-existing
artifact hashes, compiled/source evidence and build-input hashes. The
previous generated `android/app/build/outputs/apk/release/app-release.apk`
was copied before the builder replaced its normal output; the saved copy
matches its original hash. All existing distribution artifacts and their
manifests remain unchanged. The four temporary native/configuration edits
made by the builder were restored byte for byte. Package, lockfile and
fork configuration are unchanged. Existing uncommitted increments survive.

Only `npm prune --omit=dev --ignore-scripts` was needed to remove development
packages for the standalone build, preserving the production native caches;
there were no install/postinstall or dependency-version changes. Java
apkanalyzer initially hit a sandbox access denial; the authorized read-only
inspection outside that sandbox succeeded, with the APK hash checked again.

The prior JS gate is reused: **447 suites / 3,819 tests PASS**, TypeScript,
lint and architecture **8/8 PASS**. No JS/application source changed in this
gate, so those suites were not rerun. Existing Gradle deprecation and
third-party compiler warnings did not fail compilation.

Evidence: [Debug compile](../../build/6b-native-gate-20261203/debug-native-compile.log),
[official builder](../../build/6b-native-gate-20261203/official-release-build.log),
[APK verification](../../build/6b-native-gate-20261203/apk-verification.json),
[source contract](../../build/6b-native-gate-20261203/contract-source-evidence.json),
[DEX disassembly](../../build/6b-native-gate-20261203/apk-EngineCore-smali.txt),
[state preservation](../../build/6b-native-gate-20261203/originals-verification.json).
These are local ignored artifacts, not added to Git.

### Next gate: Android runtime, explicitly authorized

The [targeted acceptance plan](../../build/6b-native-gate-20261203/ANDROID-TARGETED-PLAN.md)
covers Next, Repeat One, foreground resume/reconciliation and recovery 6A.7,
including occurrence attribution, bounded recovery and no duplicate reporting.
It requires explicit authorization before installation (`adb install -r`,
never uninstall/clear data) or real playback. Source availability is a separate
prerequisite for the external-audio cases; no consent/reporting/service change
is authorized by this build gate. No device or ADB action was performed.

**NATIVE BUILD INTEGRATION — PASS.** Phone runtime remains **NOT TESTED**;
Swift compilation is unavailable on Windows; **Android Auto DHU is a separate
pending gate**. The 6B phase is not declared runtime-complete.

## Android runtime acceptance — 3 December 2026

**Installation PASS; runtime acceptance FAIL / investigation open.**
The owner explicitly authorized installation and then real-listening tests.
`adb install -r` succeeded on the existing Mi MIX 2S, Android 33. Reading
the installed base.apk SHA-256 confirmed the exact `6B-test-r1` candidate
`2306df4bbe12963bcd4b94e01e38a6cb937b47a58905ccb18debaaa9996d76f2`.
The existing session, library and paused current track survived the update.

### Observed tests

- **Next, library: PASS for the observed path.** Album Taxi Driver, Rkomi:
  INTRO advanced to PARTIRE DA TE; native playhead subsequently reached
  12.861 s. The app queue showed the album order and remaining tracks.
- **Repeat One, library: FAIL.** The UI explicitly read “Repeat one track”.
  With PARTIRE DA TE paused, a real seek placed it at 212.886 s; real
  playback advanced through 215.785 and 218.787 s, then stopped at
  221.057 s at 21:39:44 and remained paused through 21:39:57 instead of
  restarting. No synthetic audible-time/scrobble events were injected.
  The owner independently reports repeat failing on library tracks.
- **Foreground resume: PASS for the basic observed path.** With Repeat
  restored to Off, an Android media Next command while the Activity was
  in the background changed PARTIRE DA TE to the expected HO SPENTO IL
  CIELO. On return, MediaSession was playing at 6.532 s and the UI matched.
  Reopening Queue showed the remaining album entries. This does not prove
  hard JS suspension, process death, numeric occurrence delivery or absence
  of duplicate server records.
- The owner then took over testing. Agent-driven playback/actions stopped;
  playback was paused and Repeat/Shuffle were both restored to their
  initial Off values. No further tap, transport or playback command was
  sent while investigating the subsequent owner feedback.

### Owner feedback and read-only capture

The owner reports library playback otherwise working, missing Next in the
external player commands, and a black-screen glitch. Read-only capture at
**21:48:34 Europe/Rome** confirms an empty dark gradient while MediaSession
is **playing Esibizionista, Annalisa at 96.129 s**, speed 1, error=null.
The app remains foreground and no matching native fatal/playback exception
appears in the retained process logcat. This is a real presentation failure
with audio still running; it is not evidence that the audio stream failed.

The external session's action mask is `257938`, without the skip-to-next
action available in the library samples (`257970`). In the current native
code `getAvailableCommands()` exposes Next only when
`PlaybackService.queue.nextIndex != null`. Pending musical candidates live
in the JS logical queue until prepared; the captured evidence does not
establish whether an eligible pending successor existed at that instant.
Do not silently enable a native command that has no functioning successor
or preparation route.

For Repeat, source inspection finds `setPauseAtEndOfMediaItems(true)` on
each one-item voice, while `applyPlayerRepeat()` also sets Media3 repeat
ONE/ALL. The engine advances in `handleTrackFinished()` only following
`STATE_ENDED`; its `onPlayWhenReadyChanged` currently only emits state.
Media3 documents the end-of-item pause through
[`onPlayWhenReadyChanged` with the end-of-item reason](https://developer.android.com/reference/androidx/media3/exoplayer/ExoPlayer.Builder#setPauseAtEndOfMediaItems(boolean)).
This is a supported **candidate mechanism**, not yet a traced native
callback sequence or a validated correction. No blind patch was applied.

The precise gesture preceding the black screen has been requested from
the owner. Player/queue animation, empty-current-song and transition paths
remain hypotheses until that sequence is reproduced. No UI, consent,
reporting, Bridge/SoulSync, dependency or native source modification was
made during this read-only investigation. No additional APK was built.

Evidence is local in `build/6b-native-gate-20261203/phone-check/`:
installation hashes/log, `media-observations.txt`, initial/final option
captures, repeat/Next/resume screenshots, `user-black-screen.png` and
`logcat-user-black-screen.txt`. Recovery 6A.7 is still not exercised on
this candidate; the previous deterministic fixture result is separate.
Android Auto DHU and iOS compile/runtime remain pending. The native build
PASS above is unchanged; it does not override the failed runtime repeat
test or the newly observed black-screen issue.

## Runtime stabilization r2 — 2026-12-04

**Build/package/install: PASS. Repeat runtime: PASS per owner feedback below.**
Per the owner's corrected destination, r2 was installed on **Samsung
SM-S9420**, not Mi MIX 2S. No playback or transport command was issued.

- Protected the dirty checkout with byte snapshots, the Git delta and hashes
  of 77 existing artifacts in `build/6b-r2-gate-20261204/`. Compared with r1,
  the application JS sources are unchanged; changes concern the engine patch
  and documentation. No commit, dependency/version upgrade or UI fix.
- Verified the persistent `yuzic-engine+1.3.2.patch` and applied native source:
  `playerRepeatMode()` returns Media3 `REPEAT_MODE_OFF`, called for both
  voices; the engine queue owns Repeat One/All. Reverse patch check PASS.
  Reused the existing `PlayerRepeatModeTest` result (1 test, 0 failures),
  Kotlin debug PASS and JS gates (447 suites / 3,819 tests, TypeScript,
  lint and architecture 8/8 PASS); these gates were not rerun here.
- Official builder `tools/fork/build-apk.ps1 -Channel Test -Phase 6B-test-r2`:
  **BUILD SUCCESSFUL in 5m 27s**, including `:yuzic-engine:compileReleaseKotlin`.
  Independent DEX inspection confirms the compiled zero/OFF return and its
  engine call, plus three native `occurrence` payload sites and the bundled
  JS contract. Manifest/signature PASS, standalone ARM64, no dev launcher.
- Artifact: `build/Yuzic-Test-2.19.1-lv.1-fase-6B-test-r2-arm64.apk`;
  package `com.arinora.rawarr.test`, version `2.19.1-lv.1-test`, code **59**.
  APK SHA-256:
  `3f2c62e4b8530f8af015f75b0b9fed0e0f1efa2e6df290546e09b32304487ce6`.
  Test signer SHA-256:
  `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`,
  matching the previously installed APK. Builder inputs restored byte for
  byte; existing distribution artifacts unchanged. The regenerated Gradle
  output APK's previous copy is retained locally.
- Authorized `adb install -r`: **Success**. Re-read installed package/version
  and device-side APK SHA-256: exact match. First installation remains
  `2026-11-14 16:22:51`; MediaSession UID remains 10408. No uninstall or
  app-data clear was performed.
- Main Activity launch returned `Status: ok`; process remained alive and the
  retained process logcat showed no matching immediate native fatal error.
  MediaSession stayed `NONE`, speed 0, empty queue. **Visual startup remains
  unverified**: the Samsung display was off with keyguard showing; the black
  screenshot is not evidence of the previously reported UI glitch. No unlock
  or playback was attempted.

Evidence: `official-build.log`, `repeat-fix-evidence.json`,
`apk-verification.json`, DEX/javap captures, `originals-verification.json`,
`install.log`, installed-before/after metadata and hash, `launch.txt`, scrubbed
`logcat-startup.txt`, `media-observations.txt`, and display/keyguard captures,
all under `build/6b-r2-gate-20261204/` (ignored local evidence).

Next gate: owner unlocks the Samsung and verifies Repeat One across a real
library-track ending. Next/resume and recovery 6A.7 remain runtime gates;
external Next and the previously observed black-screen issue remain open.
Android Auto DHU and iOS compilation/runtime are separate pending gates.
At installation time, no runtime playback PASS was assigned to r2.

### Owner validation — 2026-12-04

After testing r2 on the Samsung, the owner reported repeat working when
the icon shows `1`. Source inspection confirms the intended tap cycle:
Off → All → One → Off; two successive taps from Off select Repeat One,
without a double-click gesture requirement. After clarification and the
request to verify Repeat All at the end of the queue, the owner confirmed
“funziona tutto”. **Repeat One/All: manual owner PASS.** No additional
agent-driven playback, build or source change accompanied this confirmation.

The general positive feedback does not provide scenario-specific evidence
for external Next, reproduction of the historical black-screen glitch,
resume/recovery 6A.7, Android Auto DHU or iOS. Those gates retain their
previous evidence status; this confirmation does not close the whole 6B.

## Reconciliation 6B → 6C — 2026-12-04

Owner instruction closes **6B for its current scope, with known limitations**:
three native-playback increments, occurrence contract on both native sources,
JS reconciliation/regressions, and the r2 Repeat One/All fix are consolidated
together. Android r2 build/package/install PASS and manual owner repeat PASS
remain the supporting evidence. This administrative closure does not certify
new runtime scenarios or turn the historical r1 failure into a PASS.

External Next, the earlier black-screen glitch, stronger suspend/process-death
and recovery coverage, iOS compile/runtime and Android Auto DHU retain their
documented limits. No ADB, playback or APK build is part of reconciliation.
The 6B checkout remains the historical reference. Further development belongs
exclusively in the existing `C:/Users/vesse/Progetti/yuzic-6c-studio-ui`
worktree, branch `feature/6c-studio-ui`; 6C remains in development. Source
snapshots and hashes precede both commits and the traceable merge; see the
6C reconciliation report and handoff for final commit IDs and integration gates.
