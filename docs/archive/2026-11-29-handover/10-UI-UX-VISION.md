# Studio UI 2.0 — Music First

> Stato documentale: studio o snapshot storico; pianificazione e stato di allora superati. Per lo stato corrente: [indice](../../README.md) e [roadmap](../../roadmap/current.md).

The design should hide infrastructure complexity,
not hide information useful to the listener.

## Existing visual identity

- Preserve Yuzic design system.
- Light and dark themes.
- Coral accent.
- Rounded artwork.
- Persistent mini-player.
- Three main navigation tabs.

## Home

Resume listening.
Recommended for you.
Made for you.
Daily Mix.
Discovery Mix.
New discoveries.
Artists and albums.
New releases where reliable data exists.

Do not create one shelf per provider.
Combine candidates and rank according to musical purpose.

## Search

One logical catalog.
Types: Tracks, Artists, Albums, Playlists.
Genre/mood exploration as appropriate.
One main relevant result.
Merge equivalent copies.
Keep legitimately different recordings and versions separate.
Do not merge by title alone.

## Library

Personal collection.
Albums and artists.
Favorites.
Playlists.
Downloads.
History.
Wishlist/acquisition.

Favorites should eventually include external recordings.

## Artist and album pages

One coherent musical entity page.
Reconciled metadata and available releases.
Primary Play action.
Individual track selection.
Preserve release order and version distinctions.

## Queue

Current track.
User-selected upcoming items.
Recommended upcoming items.
Autoplay toggle.

All logical references should be interactable.
Do not disable a row just because its audio is unresolved.
Show useful progress only when necessary.

Examples:
- Finding similar music.
- Preparing next song.
- Song unavailable.
- No more suggestions.

Do not display HTTP status, MBID, Bridge session ID,
provider labels or internal state machine names in normal UI.

## Settings

Integrations and provider setup.
Privacy and listening sharing.
Autoplay and external playback preferences.
Optional discovery intensity.
Offline and quality settings.
Diagnostics.

## Principles

Do not create a new design system unnecessarily.
Reuse existing components.
Do not sacrifice accessibility.
Do not redesign the app while a playback reliability issue
is the main bottleneck.

Previous Phase 4A mockups are reference material,
not mandatory pixel-perfect designs.