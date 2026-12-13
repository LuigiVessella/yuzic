# Yuzic — Implementazione Preferiti Universali

**Data:** 2026-12-13
**Branch:** `feature/6c.2b-details-visual`
**Stato:** Implementazione completata (codice locale, non committato, non pubblicato)
**Base:** `Yuzic-Favorites-Unified-Collection-Design.md` (approvato)

---

## 1. Riepilogo

Un'unica raccolta Preferiti contiene sia musica Jellyfin sia musica esterna. La destinazione principale resta `Library → Playlist → Preferiti` (playlist sintetica `FAVORITES_ID = 'favorites'`), estesa a una proiezione mista di entità server ed esterne. I vecchi Wants vengono migrati in modo additivo, idempotente e per-server. Nessuna nuova schermata principale creata. Nessuna modifica a Hub, Bridge, Jellyfin, SoulSync.

---

## 2. Modello dati

### Nuovo store: `favoritesExternalSlice`

File: `src/state/redux/slices/favoritesExternalSlice.ts`
File: `src/state/redux/selectors/favoritesExternalSelectors.ts`

- Stato: `byServer: Record<string, FavoriteExternal[]>` (isolato per server attivo)
- Persistenza: redux-persist su MMKV, chiave `favoritesExternal`, nessuna versione/throttle (scritture rare, utente-driven)
- Azioni: `addFavoriteExternal`, `removeFavoriteExternal`, `clearFavoritesExternalForServer`
- Selettore: `selectIsFavoriteExternal(localId)` (curato)
- `removeServer` cancella i preferiti esterni di quel server (extraReducer)

Schema `FavoriteExternal`: `localId`, `externalIds?` (mbid, isrc, deezerId, upc), `unit` ('track'|'album'|'artist'), `title`, `artist`, `cover?`, `serverId`, `createdAt`, `updatedAt`.

**Limite di sincronizzazione documentato:** i Preferiti esterni vivono solo sul dispositivo, isolati per server. Non vengono sincronizzati con Jellyfin né con provider esterni. Un Preferito esterno salvato su un dispositivo non appare automaticamente su un altro dispositivo dello stesso account.

### Selettore Favorite unificato

File: `src/features/favorites/useIsFavorite.ts` (esistente, esteso)
File: `src/features/favorites/useIsFavoriteReconciled.ts` (nuovo)

- `useIsFavoriteSong(song)`: true se starred su server OPPURE Preferito esterno con stesso `localId`
- `useIsFavoriteAlbum(album)`: stesso per album
- `useIsFavoriteArtist(artist)`: solo Preferito esterno (Jellyfin non ha Preferito artista)
- `useIsFavoriteReconciled(song)`: estende il diretto con matching su `externalIds` (mbid, isrc, deezerId, upc) per riconoscere un Preferito esterno anche dopo che il brano è arrivato in Jellyfin (il `localId` cambia da `ext:` a `srv:`). Titolo+artista da soli NON bastano.

### Registrazione store

File: `src/state/redux/store.ts`
- `favoritesExternal` aggiunto a `_rootReducer` e `persistedReducer`

---

## 3. Migrazione Wants → Preferiti

File: `src/features/favorites/useFavoritesMigration.ts`
Chiamata da: `src/app/_layout.tsx` (`AppShell`, dopo `useLegacyStatsMigration`)

- Additiva: i vecchi `Want` restano intatti in `wantsSlice` (jobRef, Get, identità, provenienza, stato riconciliazione preservati)
- Idempotente: controlla l'esistenza nel destination store prima di aggiungere; rieseguire non crea duplicati
- Per server: migra solo i want del server attivo
- Sicura dopo riavvio: il nuovo store è persistito su MMKV
- Sicura dopo rollback: un rollback che rimuove il codice non cancella i record già salvati
- Se l'utente rimuove il cuore da un elemento migrato, l'elemento NON riappare al successivo avvio (la migrazione non reinserisce ciò che è assente nel destination store)
- Non trasforma nuovi Preferiti in nuovi Wants
- Vengono migrati solo unit `track`, `album`, `artist`

---

## 4. Playlist sintetica Preferiti (mista)

File: `src/features/playlist/usePlaylistScreenModel.ts`
File: `src/features/favorites/favoriteExternalToSong.ts` (nuovo)
File: `src/features/playlist/components/Content/index.tsx`

- Quando `id === FAVORITES_ID`, la playlist sintetica è costruita localmente come unione di:
  - canzoni starred del server (`useStarredSongs`)
  - Preferiti esterni (`favoritesExternalSlice`, convertiti in `Song` stub via `favoriteExternalToSong`)
- `songIds` contiene localId misti (server ed esterni); nessun identificativo esterno viene scritto nei campi riservati a item Jellyfin (`nativeId` è quello del provider, `provenance.origin = 'integration'`)
- `PlaylistContent` calcola `isFavorite` da un set combinato (starred server + preferiti esterni), così il cuore è pieno su entrambe le categorie
- Ordinamento: starred prima, poi esterni (ordine di inserimento)
- Navigazione, play, queue funzionano come per qualsiasi playlist (le righe esterne usano `SongRow` con `ExternalSongRowView`)
- Brani duplicati: stessi `localId` non si duplicano (set di identità); l'utente può avere lo stesso brano da provider diversi se i `localId` differiscono (nessun merge automatico)
- Persistenza: la playlist sintetica è ricostruita ad ogni lettura; non è salvata come playlist server
- Disponibilità offline: i preferiti esterni sono su MMKV, disponibili offline; le canzoni starred sono in cache React Query
- Elementi esterni non riproducibili: appaiono nella lista ma il tocco tenta la riproduzione via bridge (fallback gestito dal player)

---

## 5. Azioni condivise (registry)

File modificati:
- `src/features/entity-actions/registry/songExternalActions.ts` — azione `favorite` (cuore) aggiunta
- `src/features/entity-actions/registry/albumExternalActions.ts` — azione `favorite` aggiunta
- `src/features/entity-actions/registry/artistExternalActions.ts` — azione `favorite` aggiunta
- `src/features/entity-actions/shared/favoriteExternalActions.ts` (nuovo) — `useFavoriteExternalToggle` condiviso
- `src/features/entity-actions/hooks/useSongActions.ts` — `toggleFavoriteExternal` handler
- `src/features/entity-actions/hooks/useAlbumActions.ts` — `toggleFavoriteExternal` handler
- `src/features/entity-actions/hooks/useArtistActions.ts` — `toggleFavoriteExternal` handler

File UI modificati:
- `src/components/rows/SongRow/index.tsx` — cuore Preferito esterno nella riga esterna (accanto a `⋯`), stato riconciliato
- `src/features/playlist/components/RecommendedSection/Rows.tsx` (`ExternalRow`) — cuore Preferito + cloud condizionato (solo se non in libreria e acquisibile) + `⋯`
- `src/features/player/components/PlayerFavoriteButton.tsx` — cuore supporta entità esterne (mai avvia download)
- `src/features/player/playingBar/actions/usePlayingBarAction.tsx` — azione `favorite` del playing bar supporta esterni
- `src/features/playlist/components/Content/index.tsx` — cuore unificato nella playlist Preferiti

Il cuore NON avvia mai download. Rimuovere il cuore NON annulla un Get in corso. Il brano resta Preferito quando arriva in Jellyfin.

---

## 6. Cloud / Get

File: `src/features/playlist/components/RecommendedSection/Rows.tsx` (`ExternalRow`)

Il cloud appare solo se:
- il brano non è in libreria (`useLocalFirst` restituisce null), E
- è acquisibile (`canDownload` downloader oppure `hubGet` bridge abilitato)

Un `Want` già salvato NON nasconde il cloud. Un `Want` senza Get non impedisce l'acquisizione. Ogni Get passa sempre attraverso `GetReviewSheet` con conferma esplicita (nessun tap semplice avvia un download).

---

## 7. Navigazione

- Destinazione principale: `Library → Playlist → Preferiti` (invariata)
- Ingresso `Library → Sfoglia → Desideri` (`LibraryEntryRows.tsx`, entry `wants`) PRESERVATO temporaneamente per compatibilità con collegamenti salvati e in attesa di verifica della migrazione
- `WantsScreen` non eliminata; i dati `wantsSlice` non eliminati
- Route `/wantsView` preservata

---

## 8. Test scritti (non eseguibili in questo ambiente)

File:
- `src/state/redux/slices/favoritesExternalSlice.test.ts`
- `src/features/favorites/useFavoritesMigration.test.ts`

Casi coperti:
- Aggiunta/rimozione Preferito esterno per server
- Idempotenza (nessun duplicato)
- Isolamento per server
- Rimozione server cancella preferiti esterni
- Migrazione track/album/artist want
- Campi corretti nella creazione
- Idempotenza migrazione (già favorito → non ricreato)
- Non muta i want originali

Test da aggiungere/verificare su dispositivo:
- Preferiti Jellyfin (esistenti, già testati)
- Preferiti esterni in Home, Search, Playlist, Player
- Migrazione ripetuta
- Rimozione cuore dopo migrazione (non riappare)
- Persistenza dopo riavvio
- Cambio server (isolamento)
- Identità provider (mbid/isrc/deezerId matching)
- Duplicati (stesso localId)
- Album preferiti e Wants album preesistenti
- Acquisizione in corso (stato Get, cuore invariato)
- Arrivo in Jellyfin (cuore conservato, cloud scompare, copia server preferita)
- Get con conferma esplicita
- Coerenza cuore tra Home, Search, Playlist, Player
- Riproduzione playlist mista

---

## 9. Locales

Aggiunte chiavi in `en.json`, `fr.json`, `it.json`, `ja.json`, `zh.json`:
- `a11y.rows.addToFavorites` / `a11y.rows.removeFromFavorites`
- `a11y.player.addToFavorites` / `a11y.player.removeFromFavorites`

---

## 10. Limiti rimasti

1. **Node.js non disponibile in questo ambiente:** non è stato possibile eseguire `tsc --noEmit`, i test Jest, ESLint o costruire l'APK Test. La verifica della compilazione è rimandata a un ambiente con toolchain.
2. **APK Test e SHA-256:** non prodotti per mancanza di toolchain. Da costruire in ambiente con `node`, `expo`, `eas` o Android SDK.
3. **Ingresso Desideri:** preservato temporaneamente; da rimuovere solo dopo verifica su dispositivo che tutti i vecchi elementi siano raggiungibili nella raccolta unificata e le azioni Get disponibili.
4. **Sincronizzazione inter-dispositivo:** i Preferiti esterni sono locali per dispositivo/server; nessun meccanismo di sync automatico.
5. **Preferito artista:** solo esterno (Jellyfin non espone like sugli artisti).

---

## 11. Istruzioni per build e test (ambiente con toolchain)

```bash
# Verifica types
npx tsc --noEmit

# Lint
npm run lint

# Test
npx jest src/state/redux/slices/favoritesExternalSlice.test.ts
npx jest src/features/favorites/useFavoritesMigration.test.ts

# Build APK Test (fork)
./tools/fork/build-apk.ps1
```

Non fare push, merge, tag o release. I commit locali vanno fatti separatamente.
