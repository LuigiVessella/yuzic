# Studio UI

The `feature/studio-ui` branch applies the visual direction reviewed in
`outputs/ui-prototypes/yuzic-studio.html` to the existing React Native UI.
The prototype remains a design reference, not app code or sample data.

Phase 4A uses the same components and tokens for its discovery changes.
Search shows entity-type tabs and one result list with a partial retry.
Home puts recommendations and actual mixes directly after resumption.
Downloaded and library labels describe availability, and album-level play
for a browsed release explicitly identifies the library subset.

## 6C.1 Home and Settings

Home now uses the same quiet eyebrow for library and discovery groups; shelf
titles remain the content headings. Settings root groups rows around listening,
appearance, connections, permissions and developer diagnostics. The server
profile opens Server settings. Advanced options in Player and Search expand
locally, with no persisted visibility preference. See
[implementation](design/6C.1-Home-Settings-Implementation.md) and
[integration gates](phases/Yuzic-6B-6C-Reconciliation-20261204.md).
On-device visual/accessibility validation remains pending.

## 6C.2A Search and Library

Search keeps the localized hint within one line using `numberOfLines={1}`;
Library group labels share Home’s vertical eyebrow spacing. Browse/results,
routes, provider gates and persisted preferences are unchanged.
[6C.2 implementation](design/6C.2-Search-Library-Details-Implementation.md)
retains the original evidence; Artist/Album refinements remain pending.

## Presentation

- Home coordinates its preview shelves before rendering. Quick Picks uses four
  compact tiles in two columns, with a single column for narrow windows or
  increased text size. Playback and the options button retain their handlers.
  The artwork and the menu share the tile's top row and the title and credit
  span the tile beneath it; held in a column of its own the menu cost 44pt of
  a 160pt card and truncated those labels on a 360pt phone.
  Artwork falls back to the library album and resolves missing album-cover
  subjects; recovery of a failed image is shared with other mounted views.
- Context chips open external discovery views with explicit musical tag
  evidence and availability states. An intent with no source switched on is
  dimmed like a disabled control and says so to a screen reader, but stays
  pressable: its feed states the reason, which an inert chip cannot. The mix hero
  uses the selected recordings and their existing artwork. See
  [6C.3 implementation and verification](design/6C.3-Home-Feed-Reconstruction.md).
- The Home header uses the existing fork logo. Other tab titles and account
  controls retain their current content and actions.
- Artist pages use a compact, unblurred portrait with the shared `MediaImage`
  artwork resolution and error fallback. Names and metadata align left;
  a library label makes provenance visible. Wallpaper still suppresses the
  backdrop and leaves the artist's circular photo visible.
- Album and playlist heroes use smaller covers and left-aligned titles and
  metadata. Album headers label library versus external content using the
  existing translated strings. Shuffle, play, download and request actions
  retain their original availability and behavior.
- Shared tiles, rows and shelf headings have a consistent title weight and
  spacing. Artist grid captions are centered beneath circular portraits.
  Lists continue to respect density settings and scroll clearance.
- The mini player is an inset surface in the existing dock. Its artwork,
  expansion gestures, progress source and configurable action are preserved.
  The full player uses clearer title hierarchy and spacing; transport and
  queue operations are unchanged.
- Downloads, requests, search results, settings and option sheets inherit
  the shared row typography, spacing and surfaces. Download queues gain
  subtle separators; search retains its current filters and results.

## Boundaries

The visual restyling introduces no provider, query, catalogue matcher,
persistence field, endpoint, playback backend, navigation destination or
request/download workflow. The subsequent artwork correction retains an
independent album-cover reference and observes image recovery, as documented
in `architecture.md` and `integrations.md`.
The prototype's simulated statuses, content, switches and local
search behaviors are not copied into production. The existing source gates,
offline states, disabled actions and loading/error views remain in place.

Colors, corners, density, backgrounds and text scaling use the existing theme
hooks and design tokens. This change does not reset appearance preferences
or replace a user's palette with the colors shown in the prototype. No
external mockup images or new icon packages are bundled with the app.

Validate with typed routes, TypeScript, lint, Jest and architecture checks.
On a test APK, check Quick Picks, album and artist headers, missing cover art
and the mini player with a narrow window, large system text and a custom
background. Verify TalkBack focus, button labels and clearance below the last
scrollable item.
