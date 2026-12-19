# Yuzic — Ricognizione finale UX: Preferiti, Desideri, Artwork

**Data:** 2026-12-16
**Branch:** `feature/6c.2b-details-visual`
**Checkout:** `C:\Users\vesse\Progetti\yuzic`
**Commit Preferiti Universali:** `ba7d503e`, `93f233df`, `d1ea88c7` (già presenti nel checkout)
**Stato:** Ricognizione — nessuna implementazione, nessuna modifica al codice.

---

## A. VERDETTO

I problemi segnalati sul Samsung sono **reali e rilevabili nel codice**, ma con cause diverse:

1. **Azioni duplicate nel Preferiti**: il pulsante `+` nella shelf «Il tuo mix» / raccomandazioni (`LocalRow`, `Rows.tsx`) aggiunge alla playlist corrente (`useAddSongToPlaylist` → `api.playlists.addSong`), mentre il cuore aggiunge ai Preferiti (`useSongFavorite`). Nella playlist sintetica Preferiti (`usePlaylistScreenModel.ts` riga 157-158) il conteggio `songCount` somma `songs.length + albums.length + artists.length`, mentre l'header mostra `${songs.length} song(s)` (Header/index.tsx righe 69-75): il conteggio può dichiarare più brani di quelli effettivamente visibili come tracce, perché album e artisti salvati contano come canzoni ma non compaiono nelle righe `songs`.

2. **Destinazione Desideri ancora presente**: `LibraryEntryRows.tsx` righe 116-120 espone l'entry `wants` (icona cuore) che apre `/wantsView` → `WantsScreen`. Esiste ancora accanto a Playlist → Preferiti. La migrazione (`useFavoritesMigration.ts`) è già presente, ma la voce di navigazione Desideri non è stata rimossa.

3. **Artwork mancanti**: cause plausibili nel codice, non ancora verificate sui dati del dispositivo:
   - `favoriteExternalToSong.ts` righe 56-80 costruisce una `Song` con `cover` da `favorite.cover ?? { kind: 'none' }` e `album.title = ''`, `album.nativeId = ''`: un Preferito esterno (es. `Sintetico — Kid Yugi`) senza cover salvata non ha artwork e non può fare local-first match sulla copia Jellyfin (album privo di id/titolo).
   - `coverResolution.ts` passo 2 (riga 193-246 circa) matcha la copia di libreria su `matchAlbumToLibrary` / `matchArtistToLibrary` usando mbid poi nome; se l'entity esterna non ha identificativi condivisi con la copia Jellyfin, non risolve la cover della libreria.
   - `MediaListRow.tsx` righe 112-124 renderizza `MediaImage cover={cover} fallbackCover={fallbackCover}`: se entrambi sono `{ kind: 'none' }`, la riga mostra vuoto. Il riciclo delle righe (`FlashList`, `key={song.localId}`) non è in sé colpevole: la chiave è stabile per `localId`.

4. **Riproduzione mix**: `useMixPlayback.ts` righe 10, 21-23: `playLibrary` esegue solo brani `provenance.origin === 'server'`; `playFrom` per brani esterni usa `playRecording` (Bridge). È un limite **deliberato del mix** (solo libreria in coda), non un bug del playback nativo.

---

## B. MAPPA DEI PERCORSI

| Superficie | Azione mostrata | Handler | Destinazione | Stato modificato | Problema | Modifica consigliata |
|---|---|---|---|---|---|---|
| `LocalRow` (mix/raccomandazioni biblioteca) | `+` CirclePlus «Aggiungi a playlist» | `useAddSongToPlaylist` → `api.playlists.addSong(playlistId, songId)` (Rows.tsx righe 56-68) | Playlist corrente (o Preferiti se si è lì dentro) | Membresia playlist server | Nella schermata Preferiti, `+` aggiunge alla raccolta stessa: ridondante con il cuore. | Nella schermata Preferiti, nascondere `+` e usare solo cuore; altrove `+` resta «Aggiungi a playlist» per vere playlist. |
| `ExternalRow` (suggerimenti Deezer) | Cuore | `useSongFavorite` → `toggleFavorite` (useSongFavorite.ts righe 72-133) | Preferiti esterni (`favoritesExternalSlice`) o server starred | `favoritesExternalSlice` / `api.starred` | Nessuno: cuore = solo Preferiti, corretto. | Mantenere. |
| `ExternalRow` | Cloud/download | `onDownload` → `GetReviewSheet` (Rows.tsx riga 201) | GetReviewSheet con conferma esplicita | `wantsSlice.want.get` + downloader/Hub | Nessuno. | Mantenere. |
| `ExternalRow` | `⋯` | `openSongOptions` → `SongOptions` → `ExternalSongOptionsSheet` | Opzioni esterne | — | Nessuno. | Mantenere. |
| `LibraryEntryRows` | Entry `wants` (cuore) | `router.push('/wantsView')` (righe 116-120) | `WantsScreen` | Lettura `wantsSlice` | Seconda destinazione cuore accanto a Preferiti. | Rimuovere entry `wants` (righe 116-120) e relativo `COUNT_KEY` (riga 284). |
| `WantsScreen` | Lista Desideri | `selectWantsForActiveServer` + `removeWant` | `wantsSlice.byServer[serverId]` | `wantsSlice` | Seconda raccolta visibile. | Nascondere/rimuovere la voce; mantenere lo slice per i Get attivi. |
| `SongRow` biblioteca | Cuore | `useSongFavorite` (SongRow/index.tsx riga 93) | Preferiti server o esterni | `api.starred` / `favoritesExternalSlice` | Nessuno. | Mantenere. |
| `PlaylistHeader` | Nessun cuore a livello playlist | `toggleDownload`, `handlePlay`, `handleShuffle` (Header/index.tsx righe 77-101) | Play/download | — | L'header Preferiti mostra `${songs.length} song(s)` ma `songCount` include album+artisti (usePlaylistScreenModel.ts riga 158). | Contare solo `songs.length` nell'header, oppure escludere album/artisti dal conteggio delle canzoni. |

---

## C. REGOLA FINALE PREFERITI

**Una sola regola applicabile a tutta l'app:**

> Il cuore salva/rimuove dalla raccolta Preferiti (server starred per entità Jellyfin, `favoritesExternalSlice` per entità esterne). Il pulsante `+` esiste solo nelle viste «Aggiungi a playlist» e **non è mai offerto come destinazione la playlist Preferiti**; nella schermata Preferiti il `+` non appare, solo il cuore. Il `⋯` offre «Aggiungi a playlist» per le vere playlist, chiaramente distinto dal cuore.

Applicazione concreta:
- `PlaylistContent` + `LocalRow` / `ExternalRow`: nella schermata Preferiti (`playlist.nativeId === FAVORITES_ID`) omettere `+` e mostrare cuore; altrove mostrare entrambi.
- `SongOptions` (biblioteca): «Aggiungi a playlist» resta nel menu `⋯`, mai «Aggiungi ai Preferiti» (cuore è già in riga).
- `PlaylistList` (sheet scelta playlist): esclude già `FAVORITES_ID` (riga 63) — verificare che resti così.

---

## D. RIMOZIONE DESIDERI

**Route, entry e componenti UI da rimuovere/nascondere:**

| Elemento | File | Azione |
|---|---|---|
| Entry `wants` in Library | `LibraryEntryRows.tsx` righe 116-120 | Rimuovere l'entry `browseEntries` (icona cuore, `/wantsView`). |
| Voce conteggio `wants` | `LibraryEntryRows.tsx` riga 284 (`COUNT_KEY.wants`) | Rimuovere. |
| Route `/wantsView` | `app/(home)/(tabs)/(home,search,library)/wantsView.tsx` | Mantenere il file per compatibilità link interni, ma non più raggiungibile dalla UI. |
| `WantsScreen` | `features/wants/WantsScreen.tsx` | Non cancellare (wantsSlice e Get attivi lo usano); non esporre più in navigazione. |
| Azioni «Aggiungi ai Desideri» | `songExternalActions.ts`, `albumExternalActions.ts`, `artistExternalActions.ts` (azione `want`) | Valutare se rimuovere le righe `want` dai menu esterni, sostituendole con cuore Preferito. |

**Strutture Wants da mantenere (infrastruttura Get):**
- `wantsSlice` (`byServer`, `addWant`, `removeWant`, `setWantJobRef`): necessario per i Get attivi.
- `want.get` / `want.jobRef`: stato acquisizione in corso.
- `useWantRowStatus`, `jobStatus.ts`, `useWantArrivalWatcher`, `useHubWants`: lettura stato downloader/Hub e arrivo in libreria.
- `GetReviewSheet`, `WantGetSheet`: conferma esplicita Get.

**Migrazione automatica:** `useFavoritesMigration.ts` è già presente e idempotente (tombstone `migratedLocalIds`). Può restare attiva: non reinserisce preferiti rimossi (tombstone) e non cancella i want originali. Dopo la transizione, non disattivarla (non danneggia e preserva idempotenza).

---

## E. CRONOLOGIA DOWNLOAD

**Fattibilità senza nuovi endpoint:** parziale. I dati esistenti sono:

| Dato | File | Sopravvive al riavvio? | Note |
|---|---|---|---|
| `want.get` (idempotency key, stato Hub) | `wantsSlice` + `wantsGet.ts` | Sì (MMKV persist) | Lookup puntuale per `clientRequestId`, non lista storica. |
| `want.jobRef` (downloader richiesto) | `wantsSlice` | Sì (MMKV persist) | Solo l'ultimo downloader richiesto per quel want. |
| Stato downloader live | `DownloadersQueueContext` | No (memoria) | Solo job in volo. |
| `/v1/acquisitions` (Hub) | `acquisitions.ts` | No (server) | Lookup per chiave, non elenco storico. |

**Limite API:** non esiste una lista consultabile di tutte le richieste passate; solo lo stato dell'ultimo Get per want. Una «cronologia» mostrirebbe solo richieste con un want associato e non cancellate. I semplici Want senza Get non rientrano.

**Collocazione UX minima:** sezione secondaria in Downloads (es. «Richieste esterne») che legge `wantsSlice` filtrando i want con `get` o `jobRef` presenti, mostrando stato derivato da `jobStatus.ts`. Non crea una seconda raccolta musicale.

**Raccomandazione:** P1, non blocca la rimozione di Desideri.

---

*Continuo con F (ARTWORK) nel prossimo blocco.*

## F. ARTWORK — problemi per entità (ipotesi basate sul codice)

| Entità (screenshot) | Provenienza | Cover source | Resolver | Causa / ipotesi | Evidenza nel codice | Correzione minima | Test necessario |
|---|---|---|---|---|---|---|---|
| `Sintetico — Kid Yugi` (Preferiti) | Esterno preferito | `favorite.cover ?? {kind:'none'}` (favoriteExternalToSong.ts riga 56) | `coverResolution` passo 1 (own) → passo 2 (match libreria via `matchArtistToLibrary`/`matchAlbumToLibrary`) | L'album è costruito con `nativeId=''`, `title=''` (favoriteExternalToSong.ts righe 72-79): nessun match con la copia Jellyfin, quindi nessun artwork di libreria; se il want originale non ha salvato cover, resta vuoto. | favoriteExternalToSong.ts righe 52-85 | Salvare la cover nel favorite al momento del cuore (già fatto se `cover` presente) e, per i Preferiti esterni, tentare match artista per nome/mbid prima di dichiarare vuoto. | Test unitario su `favoriteExternalToSong` con/senza cover; test dispositivo su Preferiti esterno. |
| Daft Punk (Il tuo mix) | Jellyfin server | `song.cover` / `song.album.cover` dal mapper Jellyfin | `coverResolution` (own/library/backup) + `useResolvedCover` | Copertina assente già nel modello dati (mapper Jellyfin non ha fornito `cover`) oppure coverResolution non trova match in libreria né backup abilitati. `MediaListRow` renderizza `MediaImage` con cover vuota → spazio vuoto (MediaListRow.tsx righe 112-124). | LocalMixSection.tsx righe 90-92 passa `cover={song.cover} fallbackCover={song.album.cover}`. | Verificare se i brani Daft Punk nel server hanno cover; se no, abilitare backup Cover Art Archive (MusicBrainz) per gli artisti mancanti. | Log coverResolution sul dispositivo; test unitario `coverResolution` con album senza cover e backup disabilitati. |
| Riciclo righe | — | — | — | Non evidenziato come causa: `FlashList` usa `key={song.localId}` stabile (PlaylistContent.tsx righe 121-125), quindi il riciclo non scambia artwork tra righe diverse. | — | Nessuna modifica al riciclo. | Test dispositivo: scorrere avanti/indietro, verificare che l'artwork resti sulla riga corretta. |

**Nota:** nessun artwork va sostituito con placeholder permanente. La verifica dei casi Daft Punk richiede log o screenshot del dispositivo con `coverResolution` in debug.

---

*Continuo con G, H, I nel prossimo blocco.*

## G. CONTEGGI E PLAYLIST MISTE

**Conteggio header Preferiti:**
- `PlaylistHeader.tsx` righe 69-75: mostra `${songs.length} song(s)` e durata calcolata solo su `songs` (righe 52-55).
- `usePlaylistScreenModel.ts` riga 158: `songCount: songs.length + albums.length + artists.length`.

**Problema:** se nella raccolta Preferiti ci sono, ad esempio, 4 canzoni + 1 album + 1 artista, l'header dichiara «6 canzoni · 16:13» ma le righe visibili come tracce sono 4 (album e artisti sono righe separate `AlbumRow`/`ArtistRow`, PlaylistContent.tsx righe 92-96). La durata totale è calcolata solo sulle canzoni, quindi il conteggio non corrisponde alla durata dichiarata.

**Correzione minima:** nell'header Preferiti mostrare il conteggio delle sole tracce riproducibili (`songs.length`) oppure un conteggio misto etichettato diversamente (es. «6 elementi»). La durata totale resta calcolata sulle canzoni.

**Riproduzione playlist mista:**
- `playLibrary` in `useMixPlayback.ts` righe 12-18 esegue solo `librarySongs` (`provenance.origin === 'server'`).
- `playFrom` per brano esterno usa `playRecording` (Bridge).
- `PlaylistContent` renderizza album/artisti con `AlbumRow`/`ArtistRow` (righe 92-96) navigabili ma non accodabili come tracce.

Questo è un **limite deliberato del mix** (coda = solo libreria), non un bug del playback nativo. Da segnalare come comportamento atteso da documentare, non da riscrivere in questa fase.

---

## H. PIANO PER QWEN (priorità)

**P0 — blocco rilascio**

| # | Intervento | File | Dipendenze | Rischio | Test |
|---|---|---|---|---|---|
| P0.1 | Rimuovere `+` dalla schermata Preferiti; cuore unico | `PlaylistContent.tsx`, `Rows.tsx` (LocalRow/ExternalRow condizionato su `playlist.nativeId === FAVORITES_ID`) | `FAVORITES_ID` | Basso | Test dispositivo: apri Preferiti, verifica assenza `+`; cuore toggle funzionante. |
| P0.2 | Rimuovere entry `wants` da Library | `LibraryEntryRows.tsx` righe 116-120 + `COUNT_KEY.wants` riga 284 | `useLibrarySummary` | Basso | Test unitario: entry `wants` assente; rotta `/wantsView` non raggiungibile da UI. |
| P0.3 | Preservare job Get e Favorite esistenti | Nessuna modifica a `wantsSlice` | — | Nessuno | Test: Get attivo sopravvive alla rimozione voce Desideri. |
| P0.4 | Fix conteggio header Preferiti | `PlaylistHeader.tsx` righe 69-75 (o `songCount` in usePlaylistScreenModel.ts riga 158) | — | Basso | Test unitario: conteggio = `songs.length`. |

**P1 — qualità**

| # | Intervento | File | Dipendenze | Rischio | Test |
|---|---|---|---|---|---|
| P1.1 | Cronologia acquisizioni in Downloads (solo want con `get`/`jobRef`) | `wantsSlice`, `jobStatus.ts`, nuova sezione Download | `useHubWants`, `useWantRowStatus` | Medio | Test unitario: filtra want con stato di acquisizione. |
| P1.2 | Coerenza icone cuore nelle altre superfici (Search, Artist, Album) | `SongOptions.tsx`, `ExternalActionRow` album/artist | `useSongFavorite`, `useFavoriteExternalToggle` | Basso | Test: stesso stato cuore in tutte le sezioni per stessa entità. |
| P1.3 | Artwork Preferiti esterni senza cover | `favoriteExternalToSong.ts` + `coverResolution` | `matchToLibrary` | Medio | Test dispositivo: Preferito esterno con cover salvata la mostra. |

---

## I. CRITERI DI ACCETTAZIONE

**Test automatici (Jest):**
1. `PlaylistContent` renderizza senza `+` quando `playlist.nativeId === FAVORITES_ID` (mockare il parametro o la prop playlist).
2. `LibraryEntryRows` non contiene entry con `key === 'wants'`.
3. `usePlaylistScreenModel` per `FAVORITES_ID`: `songCount` da rivedere; `songs` contiene solo tracce.
4. `locales/locales.test.ts`: tutte le chiavi usate (`a11y.rows.addToFavorites/removeFromFavorites`, `a11y.detail.*`) presenti in tutte e 5 le lingue.

**Casi sul Samsung:**
1. Apri Playlist → Preferiti: nessuna azione `+` duplicata; solo cuore per aggiungere/rimuovere.
2. Library → Sfoglia: nessuna voce «Desideri».
3. Brano esterno preferito: cuore pieno; tocco righe riproduce via Bridge; cloud appare solo se non in libreria e acquisibile.
4. Get in corso: non cancellato dalla rimozione del cuore; stato visibile sulla riga.
5. «Il tuo mix»: verifica quali righe hanno artwork e quali no; confrontare con i dati del server (Daft Punk ha cover su Jellyfin?).
6. Scorrere avanti/indietro: l'artwork resta associato alla riga corretta (nessun riciclo sbagliato).

---

**Nota:** questo rapporto non modifica codice, storage, navigazione o dati. È predisposto per un mandato implementativo a Qwen Windows.
