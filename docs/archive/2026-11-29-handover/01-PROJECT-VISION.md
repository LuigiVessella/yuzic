# Project vision — Music First, Provider Agnostic

> Stato documentale: studio o snapshot storico; pianificazione e stato di allora superati. Per lo stato corrente: [indice](../../README.md) e [roadmap](../../roadmap/current.md).

The application must behave like a personal music platform,
not like a Jellyfin client with disconnected external integrations.

The user thinks in terms of:
- Songs.
- Artists.
- Albums.
- Playlists.
- Genres and moods.
- Favorites.
- Listening sessions.
- Musical recommendations.

The infrastructure is an implementation detail.

## Main user scenario

1. Search for Esibizionista by Annalisa.
2. Press Play.
3. Resolve a downloaded copy, library copy or external stream.
4. Generate three or four related songs automatically.
5. Check each candidate against the local library.
6. Keep external candidates as logical recording references.
7. Prepare the next external stream while the current song plays.
8. Transition automatically.
9. Refill the queue progressively.
10. Continue listening with the phone screen off.

No manual radio command should be required for an individual song
when the appropriate Autoplay options are enabled.

## Contextual playback

Album:
Preserve album order, initial position, shuffle and repeat.

Playlist:
Preserve the user's selected collection and ordering.

Curated mix:
Preserve the mix.

Single selected from search, recommendations or recent items:
Create a discovery session when Autoplay is enabled.

End of a collection:
Continue with related music only if Autoplay permits it.

Manual queue:
Never replace explicitly queued items with automatic recommendations.

## Permanent product requirements

- One search experience.
- One musical identity model.
- One recommendation pipeline with appropriate context policies.
- One authoritative logical queue.
- One playback experience.
- One listening profile.
- One personal collection of favorites and playlists.
- Local-first audio resolution.
- External streaming is a fallback, not a separate user experience.
- Explicit previews only.
- Musical relevance is more important than provider preference.
- Provider provenance remains available internally.
- Mandatory source attribution must remain visible where required.

Ownership of music and preference for music are different concepts.
A liked external recording should eventually remain a favorite even
if the user does not own it in Jellyfin.