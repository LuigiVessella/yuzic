# Testing, security and technical debt

> Stato documentale: studio o snapshot storico; pianificazione e stato di allora superati. Per lo stato corrente: [indice](../../README.md) e [roadmap](../../roadmap/current.md).

## Immediate security issue

Earlier diagnostic activity exposed a Bridge device token and
SoulSync API key.

Rotation had not been completed in the latest Hub report
that addressed this issue.

Rotate both credentials through an owner-authorized workflow.
Update the phone configuration.
Confirm new credentials work and old credentials are revoked.
Keep secrets out of logs, reports and archives.

No actual secret values are included in this handover.

## Device and integration matrix

- Local track.
- Downloaded track and offline mode.
- External manual playback.
- Mixed logical queue.
- Completely external queue.
- Local album and playlist.
- External album and mixed collection.
- Autoplay on/off.
- Next/Previous.
- Native notification commands.
- Android Auto.
- Screen-off playback.
- JavaScript suspended.
- Service surviving app recreation.
- Process death.
- Repeat/shuffle.
- Seek forward/backward.
- Pause/resume.
- Audio focus loss.
- Output/sink change.
- Server change.
- Network loss and Bridge restart.
- Expired lease.
- Invalid source.
- Reporting uncertainty.
- Disabled/Direct/Server listening modes.
- Light/dark theme.
- Accessibility and localization.
- iOS compilation and real-device validation.

## Measure

POST -> ready.
Ready -> audio open.
Ready -> native projection.
Activation result.
End A -> audible start B.
Cancelled and unused sessions.
Final reporting result.
Cleanup and residual resources.
Long-session stability.
Candidate quality and diversity.

Playing state alone is not proof of audible continuity.

## Automated tests

Full Jest suite.
Targeted unit/integration tests.
TypeScript.
ESLint.
git diff --check.
Structural architecture gates.
Native JVM tests.
Reproducible engine patch.

Do not reuse previous build test results for a changed working tree.

## Known technical debt

Three structural issues repeatedly reported:
- createEngineBackend.ts above 400 significant lines.
- resolveQueueFillProvider used only by tests.
- mapPreviewTrack used only by tests.

Jest worker shutdown warnings remain.
One QueryClient fixture teardown issue was corrected in Phase 5A.
Do not mask the remaining cause with forceExit.

iOS patch application checked; native build/device verification open.

## Provider and privacy considerations

Do not expand Deezer API usage or cache policy without verifying
authorization and applicable terms.

Maintain necessary attribution.

Do not log private URLs, API keys, cookies, peer names or paths.
Do not include raw credential-bearing config files in archives.

Use authorized audio sources.
Do not poll or download in bulk beyond justified session needs.
Respect rate limits and permission boundaries.