# Yuzic — Implementazione Preferiti Universali

**Data:** 2026-12-13 · **Riesame e correzioni:** 2026-12-14/15
**Branch:** `feature/6c.2b-details-visual` (baseline `develop`)
**Stato:** **SOURCE PASS** — correzioni completate e gate automatici verdi sui
sorgenti locali; commit correttivo locale separato. **Nessuna APK costruita,
nessuna installazione, nessun collaudo device**: la build resta sospesa per
decisione del proprietario.
**Base:** `Yuzic-Favorites-Unified-Collection-Design.md` (approvato)

---

## 0. Livelli di prova usati in questo documento

| Livello | Stato qui |
| --- | --- |
| Codice scritto | Sì — §2–§7, verificabile nel working tree |
| Test automatici verdi | Sì — §9, numeri eseguiti su questa macchina |
| TypeScript / lint / architecture | Sì — §9 |
| APK Test | **Non prodotta** (mandato §9, decisione del proprietario) |
| Installata / collaudata a schermo | **Mai verificato** — nessun gate device rivendicato |

Un livello non implica il successivo. Nessun paragrafo di questo documento
attribuisce al binario — che non esiste — comportamenti dimostrati dai soli test.

---

## 1. Riepilogo

Un'unica raccolta Preferiti contiene sia musica Jellyfin sia musica esterna. La
destinazione resta `Library → Playlist → Preferiti` (playlist sintetica
`FAVORITES_ID = 'favorites'`), estesa a una proiezione mista di entità server ed
esterne. I vecchi Wants vengono migrati in modo additivo, idempotente, per-server
e **con un marcatore persistito**. Nessuna nuova schermata principale, nessuna
modifica a Hub, Bridge, Jellyfin o SoulSync.

La prima stesura di questo documento descriveva l'implementazione come
completata. **Non era così**: l'implementazione ha introdotto nove regressioni,
otto delle quali riprodotte da test RED prima della correzione
(`build/favorites-review/state-0.txt`). §8 le elenca una per una con la
correzione applicata.

A quelle nove si aggiungono tre difetti trovati verificando, senza fermarsi ai
test: il commit di correzione `93f233df` aveva lasciato **`src/locales/it.json`
non valido come JSON**, quindi a `HEAD` la suite `src/locales/locales.test.ts` era
rossa e ogni gate dichiarato verde su quel commit non lo era; e due violazioni di
`architecture:check` (`provider-branches`, `file-shape`) che la catena `&&` del
gate non aveva mai eseguito. §8 le elenca tutte e dodici, una per una, con la
correzione applicata.

---

## 2. Modello dati

### Store: `favoritesExternalSlice`

File: `src/state/redux/slices/favoritesExternalSlice.ts` ·
`src/state/redux/selectors/favoritesExternalSelectors.ts`

- Stato: `byServer: Record<string, FavoriteExternal[]>` **e**
  `migratedByServer: Record<string, LocalId[]>`
- Persistenza: redux-persist su MMKV, chiave `favoritesExternal`
- Azioni: `addFavoriteExternal`, `migrateFavoriteExternal`,
  `removeFavoriteExternal`, `clearFavoritesExternalForServer`;
  `removeServer` azzera entrambe le mappe per quel server (extraReducer)
- Selettori: `selectFavoritesExternalForActiveServer`,
  `selectMigratedFavoriteIdsForActiveServer`, `selectIsFavoriteExternal(localId)`

Schema `FavoriteExternal`: `localId`, `externalIds?` (mbid, isrc, deezerId, upc),
`unit` (`'track'|'album'|'artist'`), `title`, `artist`, `cover?`, `serverId`,
`createdAt`, `updatedAt`.

**`migratedByServer` è un tombstone, non una copia dei Wants.** Segna i Want già
visti dalla migrazione una sola volta; sopravvive alla rimozione del Preferito e
al `clearFavoritesExternalForServer`, e sparisce solo con la rimozione del
server. Sostituisce l'idea — scartata — di reinferire la migrazione dallo stato
del destination store, che avrebbe fatto riapparire un Preferito rimosso.

### Lettura e scrittura del cuore: un capo solo

| Ruolo | File | Chi lo usa |
| --- | --- | --- |
| Lettura | `src/features/favorites/useFavoriteRecord.ts` | `useSongFavorite` e chi mostra lo stato |
| Scrittura | `src/features/favorites/useSongFavorite.ts` | Player, Playing Bar, `SongRow`, righe del `RecommendedSection`, entrambi gli sheet canzone |
| Regola di identità | `favoritesForIdentity(favorites, localId, externalIds, unit)` in `entity-actions/shared/favoriteExternalActions.ts` | lettura **e** rimozione |

- `useFavoriteRecord(song)` restituisce `{ isFavorite, starredCopy }`: dice se la
  registrazione è Preferita **e** quale record di libreria la detiene, così il
  controllo sa dove scrivere. Sostituisce `useIsFavoriteReconciled.ts`, eliminato.
- `useIsFavoriteSong` è stato rimosso da `useIsFavorite.ts`: era la seconda
  risposta alla stessa domanda (guardava solo `localId`) ed è ciò che rendeva il
  cuore pieno su una superficie e vuoto su un'altra. Restano
  `useIsFavoriteAlbum`/`useIsFavoriteArtist`, che di risposte ne hanno una sola.
- La riconciliazione usa **solo identificatori certificati**
  (`sharedIdentifier` su mbid/isrc/upc/deezerId, con `mbidType` onorato): titolo e
  crediti non bastano, perché una versione live e una studio condividono entrambi.
- `unit` restringe il matching: un album e una sua traccia possono condividere lo
  `upc`, quindi un cuore premuto su una canzone non risponde del record
  dell'album e una rimozione non cancella l'altro.

### Riferimenti

`src/state/redux/store.ts` — `favoritesExternal` è registrato in `_rootReducer`
e `persistedReducer`.

**Limite di sincronizzazione documentato:** i Preferiti esterni vivono solo sul
dispositivo, isolati per server. Nessun provider, nessuna chiamata a Jellyfin o
al Hub. Un Preferito salvato su un dispositivo non compare su un altro dello
stesso account.

---

## 3. Migrazione Wants → Preferiti

File: `src/features/favorites/useFavoritesMigration.ts` ·
chiamata da `src/app/_layout.tsx` (`AppShell`, dopo `useLegacyStatsMigration`)

- **Additiva**: i `Want` restano intatti — `jobRef`, chiave di idempotenza del
  Get, identità, provenienza e stato di riconciliazione non vengono toccati. Un
  test (§9) lo verifica facendo girare il riduttore reale di `wantsSlice`.
- **Idempotente per record**: `migratedByServer` impedisce di rimigrare lo stesso
  Want anche dopo che il Preferito è stato rimosso, su un render successivo o
  dopo un riavvio (stato reidratato da MMKV).
- **Non bloccante in avanti**: un Want salvato *dopo* la migrazione viene
  migrato — il tombstone è per-record, non un flag "migrazione fatta".
- **Per server**: migra solo i Wants del server attivo; i tombstone sono
  indicizzati per server.
- Non trasforma Preferiti in Wants e non avvia alcuna acquisizione.
- Vengono migrati solo gli unit `track`, `album`, `artist`.

---

## 4. Playlist sintetica Preferiti (mista)

File: `src/features/playlist/usePlaylistScreenModel.ts` ·
`src/features/favorites/favoriteExternalToSong.ts` ·
`src/features/playlist/components/Content/index.tsx`

- `id === FAVORITES_ID` costruisce localmente l'unione di: tracce starred del
  server, album starred del server, Preferiti esterni.
- **`favoriteExternalToSong` restituisce `null` per un album o un artista.** Un
  `Song` è un membro della coda: fabbricarne uno da un record che non ha audio
  metteva in coda un item a durata zero. Album e artisti passano da
  `wantAlbum`/`wantArtist` — i ricostruttori di record che la wish list usa già —
  e vengono renderizzati da `AlbumRow`/`ArtistRow`, non da righe di brano.
- **Unione per identità, non per `localId`.** `musicMatch(songIdentity(a),
  songIdentity(b))` decide per le tracce (è la regola che già rifiuta di chiamare
  una take live la registrazione studio), `sharedIdentifier` per album e artisti
  (namespace di id: un release-group non risponde a un release). Un id
  discordante tiene separate due incisioni con lo stesso titolo.
- **Vince la copia di libreria**: è quella che riproduce per intera e quella su
  cui scrive il cuore del server. Il record esterno non viene eliminato — resta
  nella raccolta salvata, così il Preferito sopravvive all'uscita del file.
- **`songIds` contiene solo tracce**; `songCount` conta tutti e tre i tipi.
  Premere play sulla raccolta non può mettere in coda un album o un artista.
- Ordinamento: starred prima, poi esterni, ordine di inserimento.
- La proiezione è calcolata una volta (`useMemo`) e condivisa da fallback e
  query: prima era scritta due volte.
- `PlaylistContent` usa lo stesso `useSongFavorite`, quindi il cuore nella
  raccolta e quello nella riga dicono la stessa cosa.
- I Preferiti esterni sono su MMKV e disponibili offline; le starred sono in
  cache React Query.

---

## 5. Azioni e affordances

Registry (`src/features/entity-actions/registry/`):
`songExternalActions.ts`, `albumExternalActions.ts`, `artistExternalActions.ts`
portano la riga `favorite` e — **distinct** — la riga `want`.

- **Il `want` è un `Bookmark`, non un secondo cuore.** In questi fogli il cuore
  è il Preferito e soltanto quello; un Want è un'altra promessa (salva
  l'intenzione, non avvia nulla) e due cuori a una riga di distanza, uno rosso e
  uno verde, sono la coppia che rendeva ambigua la domanda.
- Handler condivisi: `entity-actions/shared/favoriteExternalActions.ts`
  (`useFavoriteExternalToggle`, `useFavoriteExternalRemover`) e
  `entity-actions/shared/starActions.ts` (`toggleFavorite`, che ora risponde
  `'added' | 'removed' | 'failed'` e accetta `quiet`).

Superfici:
- `components/rows/SongRow/index.tsx` — cuore esterno nella riga, `quiet` (la
  riga che cambia stato non ha anche bisogno di un toast).
- `features/playlist/components/RecommendedSection/Rows.tsx` — `LocalRow` ha il
  cuore **accanto** a `CirclePlus`, che resta l'aggiunta a playlist chiaramente
  etichettata; l'incoerenza legacy (il `CirclePlus` che altrove significava
  Preferito) è rimossa. `ExternalRow` ha cuore + cloud/`WantStatusBadge` + `⋯`.
- `features/player/components/PlayerFavoriteButton.tsx` e
  `features/player/playingBar/actions/usePlayingBarAction.tsx` — entrambi su
  `useSongFavorite`.
- `features/entity-actions/hooks/useSongActions.ts` — i due fogli (libreria ed
  esterno) passano anch'essi dall'unico hook.

**Rimozione sequenziata**: prima la starred del server; i record salvati vengono
ritirati solo se quella mutazione è stata accettata. Un Jellyfin che rifiuta la
modifica non lascia il cuore a metà con un toast come unico indizio.

Il cuore **non avvia mai** un download; rimuoverlo **non annulla** un Get in
corso; il brano resta Preferito quando arriva in Jellyfin.

---

## 6. Cloud / Get sul `RecommendedSection`

File: `src/features/playlist/components/RecommendedSection/Rows.tsx` ·
`ExternalRecommendedSection.tsx`

- Il cloud appare se il brano non è in libreria **e** `canAcquire`, dove
  `canAcquire = useAnyTrackDownloaderConnected() || useHubStatus().status.access
  === 'enabled'`. La capacità del Hub viene dal suo `/v1/health`: **non** è
  inferita dalla presenza di una rotta o di un endpoint.
- **Uno Get vivo non offre un secondo Get.** La riga mostra lo stato del lavoro
  (`useWantRowStatus` + `WantStatusBadge`, con `canGet` che decide quando il
  bottone è legittimo: solo `saved` o `failed`). Nessun secondo stato macchina:
  si riusa la W1 così com'è.
- L'ascoltatore con **solo** il Hub collegato — che non è nel registro dei
  downloader — ha quindi un Get che funziona.
- Il percorso resta `GetReviewSheet` + **conferma esplicita**: nessun tap singolo
  avvia un'acquisizione. `track` porta con sé `localId`, `externalIds` e
  `durationMs`, perché un'acquisizione via Hub è indirizzata per id del provider
  e la riga del Want si trova per `localId`; senza, il foglio può offrire solo le
  rotte che non richiedono nulla, che per un ascoltatore Hub-only è nessuna.
- Le righe restano compatte: badge sullo `subtitleTrailing`, un solo set di
  azioni, etichette `a11y.*` su ogni controllo.

---

## 7. Navigazione

- Destinazione principale: `Library → Playlist → Preferiti` (invariata)
- Ingresso `Library → Sfoglia → Desideri` preservato temporaneamente, in attesa
  della verifica su dispositivo che ogni vecchio elemento sia raggiungibile nella
  raccolta unificata.
- `WantsScreen` non eliminata; `wantsSlice` non eliminato; `/wantsView` preservata.

---

## 8. Le regressioni, e la correzione

Nove sono del comportamento Preferiti: otto fissate da test RED eseguiti **prima**
della correzione (`build/favorites-review/state-0.txt`: 4 suite fallite, 8 test
falliti su 29), la nona emersa dall'audit dei registry senza un test proprio. La
decima è un difetto di build portato dal commit `93f233df` e trovato verificando
il diff di `src/locales/it.json`. L'undicesima e la dodicesima sono due violazioni
di gate che **nessun log precedente aveva mai misurato**, perché
`architecture:check` è una catena `&&` e si fermava alla prima violazione: viste
appena la catena è arrivata in fondo (§9).

| # | Regressione | Correzione |
| --- | --- | --- |
| 1 | `favoriteExternalToSong` fabbricava un `Song` da un Preferito **album** | ritorna `null` per `unit !== 'track'` |
| 2 | idem da un Preferito **artista** | idem; l'artista passa da `favoriteExternalToArtist`/`wantArtist` |
| 3 | La raccolta metteva album e artisti fra le `songs` (coda sporcata) | `buildFavoritesDetail` separa `songs`/`albums`/`artists` e dedupa per identità |
| 4 | Il cuore del Player toglieva la starred ma **lasciava** la copia esterna salvata | `useSongFavorite` rimuove starred e poi, solo su esito accettato, ogni record della stessa identità |
| 5 | Il cuore del Player risultava **vuoto** per la copia esterna di un brano starred | lettura riconciliata in `useFavoriteRecord`, unica per tutte le superfici |
| 6 | Nessun Get per chi ha **solo il Hub** collegato (cloud nascosto o disabilitato) | `canAcquire` legge la capacità dal `/v1/health` del Hub |
| 7 | Con un Get in corso il cloud restava offerto → **seconda acquisizione** | `WantStatusBadge` + `canGet` dalla W1; il bottone sparisce finché il lavoro è vivo |
| 8 | `LocalRow` del RecommendedSection: il `CirclePlus` legacy era l'unica affordance, nessun cuore | cuore `Favorite` accanto all'aggiunta a playlist, che resta separata ed etichettata |
| 9 | **Doppio cuore** nei menu esterni (Favorite e Want entrambi a cuore) | il Want diventa `Bookmark`; un solo `Heart` per foglio, vincolato da test |
| 10 | `src/locales/it.json` **non è JSON valido** a `HEAD`: `"a11y": {` apre `"detail": {` due volte e una graffa resta chiusa a metà, così il file finisce prima del bilancio delle parentesi | rimosso il `"detail": {` duplicato. `locales.test.ts` importa `./it.json`, quindi a `93f233df` quella suite era rossa e Metro avrebbe fallito la trasformazione del JSON; `HEAD~1` e `HEAD~2` parseano, `HEAD` no |
| 11 | `favoriteExternalActions.ts` **nomina un provider nel codice di feature** (`ids.deezerId` in una lista di id riscritta a mano), violando `provider-branches` — nascosto perché la catena `&&` non arrivava a quel controllo | la lista non è riscritta lì: `ID_FIELDS.some(([, field]) => Boolean(ids[field]))` legge la lista canonica da `domain/identity/matching`, che è il posto dove quell'ordine vive già. Comportamento identico, nessun nome di provider, nessuna seconda copia da far driftare |
| 12 | `src/app/_layout.tsx` **fuori budget di forma** (404 > 400): la chiamata a `useFavoritesMigration()` introdotta da `ba7d503e` ha passato il tetto di 4 linee, e nemmeno questo controllo era mai girato | estratto `useImageMemoryCleanup` in `src/features/artwork/useImageMemoryCleanup.ts`, accanto alla cache che governa: il layout compose i provider e non possiede politiche di cleanup. 383 righe, la chiamata di migrazione resta dov'è |

Le correzioni hanno inoltre rimosso `useIsFavoriteReconciled.ts` (sostituito da
`useFavoriteRecord.ts`) e `useIsFavoriteSong` (seconda risposta, ora impossibile).

---

## 9. Test ed evidenze eseguite

Eseguite su questa macchina con il Node portabile del fork. Log in
`build/favorites-review/`.

Ultima misura eseguita **dopo** ogni correzione, ritirati `useIsFavoriteSong`,
passato `useFavoriteRecord` a `favoritesForIdentity`, reso locale
`SongFavoriteOptions`, memoizzato `saved`, nominati gli stub di
`Rows.test.tsx`, tolto il nome di provider da `favoriteExternalActions.ts` e
riportato `app/_layout.tsx` sotto il suo budget di forma.

| Gate | Esito | Log |
| --- | --- | --- |
| Jest suite completa | **471 suite / 4.149 test passati**, zero falliti, `Ran all test suites.` | `full-4.txt` |
| `npm run architecture:check` | **8/8** — cycles, unused, provider-branches, file-shape, unsafe, console, shims, test-only-exports | `arch-5.txt` |
| `npx tsc --noEmit` | nessun output e `SENTINELLA_TSC=VERDE` stampato dal ramo `&&`, non da un `ERRORLEVEL` letto a parse (l'eco `!ERRORLEVEL!` di `tsc-6.txt` è letterale: inutile) | `tsc-7.txt` |
| `npm run lint` (`expo lint`) | nessun output e `SENTINELLA_LINT=VERDE` dal ramo `&&`; un giro *pulito* di `expo lint` non stampa nulla dopo l'intestazione npm, mentre `lint-1`/`lint-2` riportano `✖ N problems` | `lint-6.txt` |
| `git diff --check` | nessun errore di whitespace; solo avvisi LF→CRLF preesistenti | — |
| Jest perimetro Preferiti (misura intermedia) | 93 suite / 776 test passati | `state-11.txt` |
| Baseline RED prima della correzione | 8 test falliti in 4 suite | `state-0.txt` |

Una log a zero o poche righe **non è di per sé un verde**: `full-2`, `full-3` e
`full-4` riportano tutti 471/4.149, e il «473/4.173» che una prima lettura di
questi log aveva annotato era un errore di lettura, corretto qui. Un'assenza di
output va spiegata dal formato del comando (Jest stampa i totali, `expo lint` no,
`tsc` stampa solo errori), non assume che il gate sia girato.

**La catena `&&` di `architecture:check` nasconde tutto ciò che viene dopo la
prima violazione**, e qui lo ha nascosto due volte: `arch-1.txt` (3 export
inutilizzati) e `arch-2.txt` (1) si fermano a `check-unused.mjs`, quindi
`provider-branches`, `file-shape`, `unsafe`, `console`, `shims` e
`test-only-exports` **non erano mai stati eseguiti** prima di `arch-3.txt`. Il
primo log che arriva in fondo è `arch-5.txt`. Un gate a catena non è un gate da
leggere a metà: le righe che mancano non sono verde, sono non misurate.

Le due violazioni che quella catena copriva sono righe 11 e 12 di §8. Le altre
misure intermedie restano nei log e documentano la convergenza, non un esito in
contrasto con l'ultima: `lint-1.txt` 2 errori / 3 avvisi → `lint-2.txt` 1 errore →
`lint-3.txt` e `lint-4.txt` puliti; `tsc-1.txt` 6 classi di errore → pulito.

File di test toccati o aggiunti in questa fase:

- `src/features/favorites/useSongFavorite.test.tsx` — **nuovo**; 9 casi:
  aggiunta su starred senza dispatch, salvataggio del record esterno con i suoi
  identificatori, nessun `wants/*` dal cuore, rimozione della starred **e** della
  copia salvata a identità corrispondente, record salvati conservati quando il
  server rifiuta, rimozione del solo record salvato, omonimia senza id lasciata
  stare, record `unit: 'album'` che non riempie un cuore da traccia, canzone
  assente inerte.
- `src/features/favorites/useFavoritesMigration.test.ts` —aggiunti: Want creato
  dopo la migrazione ancora migrato; Wants e `jobRef` del Get intatti (riduttore
  reale di `wantsSlice`); tombstone già coperti in precedenza.
- `src/state/redux/slices/favoritesExternalSlice.test.ts` — **nuovo blocco
  marker**: record e tombstone scritti insieme, un solo tombstone a prescindere
  dalle ri-migrazioni, sopravvive a `removeFavoriteExternal`, sopravvive a
  `clearFavoritesExternalForServer`, isolato per server, rimosso con
  `removeServer`.
- `src/features/playlist/usePlaylistScreenModel.test.tsx` — aggiunti: una
  registrazione salvata da due provider diventa una riga; due id discordanti
  restano due righe; `songIds` solo tracce e `songCount` che conta tutti i tipi.
- `src/features/entity-actions/actionRegistry.test.ts` — aggiunti: nei tre fogli
  esterni c'è **un solo** `Heart` (quello del Favorite) e il Want è un
  `Bookmark`, anche a Preferito attivo.
- `src/features/playlist/components/RecommendedSection/Rows.test.tsx` — stub
  `MediaListRow` esteso a `subtitle`/`subtitleTrailing` (il badge vive lì) e
  fixture tipizzate; **nessuna aspettativa indebolita**.
- `src/features/playlist/components/RecommendedSection/ExternalRecommendedSection.test.tsx`
  — Get con il solo Hub; identità del brano che arriva al foglio di revisione.
- `src/components/rows/SongRow/{index,localFirst,previewPrompt}.test.tsx` e
  `src/features/home/components/LBCreatedForSection.test.tsx` — mock
  dell'unico hook del cuore.

**Fuori da questa fase, e fuori dal commit:**
`src/features/external-streaming/bridgeContinuation.ts{,.test.ts}`,
`src/features/playback/PlayingContext.tsx`, `src/features/playback/usePlayerSetup.ts`,
`docs/phases/Yuzic-External-Prefetch-Integration.md` — modificate da un altro
lavoro, preservate verbatim.

---

## 10. Locales

Chiavi usate dal codice di questa fase, presenti in tutte e cinque le locale
(`en`, `fr`, `it`, `ja`, `zh`) — `src/locales/locales.test.ts` lo verifica:

- `a11y.rows.addToFavorites` / `a11y.rows.removeFromFavorites`
- `a11y.playlist.downloadSong` / `a11y.playlist.addSong` / `a11y.playlist.songAdded`
- `a11y.player.favorite`
- `externalAlbum.menu.want` / `wanted` / `inLibrary` / `get` / `getSong`
- `playing.actions.*` e `songOptions.toasts.*`

**Correzione a `src/locales/it.json`.** Il commit `93f233df` aveva scritto la
sezione `a11y` con `"detail": {` aperto due volte di fila, e il file si chiude a
livello di root: **non è JSON valido**. Verificato estraendo il blob di `HEAD` e
parseandolo:

```text
SyntaxError: it-head.json: Expected ',' or '}' after property value
in JSON at position 81290 (line 1942 column 1)   ← fine del file, 1941 righe
```

`src/locales/locales.test.ts` fa `import italian from './it.json'`, quindi su
quel commit la suite non poteva che essere rossa e Metro avrebbe fallito la
trasformazione del file: i gate dichiarati verdi in `93f233df` non lo erano.
`HEAD~1` (`ba7d503e`) e `HEAD~2` (`408624b1`) parseano entrambi, così l'iniezione
è circoscritta a quel commit. La correzione rimuove il `"detail": {` duplicato;
nessuna chiave cambiata, nessun valore tradotto rimosso. Resta parte di questa
fase perché è con essa che il cuore ha ricevuto le sue etichette
(`a11y.rows.addToFavorites` / `removeFromFavorites`), e un'etichetta accessibile
su un'UI italiana deve essere tradotta — non una stringa inglese letta a voce, né
un bundle che non si carica.

---

## 11. Limiti rimasti

1. **APK Test non prodotta** — sospensione decisa dal proprietario. Nessun
   installer, nessuna SHA-256, nessun gate di installazione.
2. **Collaudo device non eseguito** — la coerenza visiva del cuore fra Home,
   Discovery, Search, Playlist, Player e la riproduzione della playlist mista
   restano verifiche in carico al proprietario.
3. **Ingresso Desideri** preservato temporaneamente; da rimuovere solo dopo la
   verifica su dispositivo.
4. **Sincronizzazione inter-dispositivo**: i Preferiti esterni sono locali per
   dispositivo/server.
5. **Preferito artista**: solo esterno (Jellyfin non espone like sugli artisti).
6. **Rating**: presente solo dove l'adapter espone la superficie `ratings`; il
   cuore no, quello è presente ovunque.
7. **Gate misurati sull'albero di lavoro, non sul commit isolato**: la suite
   completa è stata eseguita con le modifiche del prefetch esterno ancora presenti
   nel working tree (per mandato fuori da questo commit e da ogni sua
   rivendicazione). Il commit preso da solo, in un worktree senza quelle
   modifiche, non è stato rimisurato.

---

## 12. Verifica (ambiente con toolchain)

```bat
set PATH=C:\Users\vesse\Progetti\yuzic\.local\node-v22.23.5-win-x64;%PATH%
cd /d C:\Users\vesse\Progetti\yuzic
npx tsc --noEmit
npm run lint
npm run architecture:check
npx jest src/features/favorites src/features/playlist src/features/entity-actions ^
         src/components/rows src/features/wants src/features/player ^
         src/features/home src/state/redux
npx jest
git diff --check
```

Nessun push, merge, tag o release. Il commit correttivo dei Preferiti è locale e
separato dalle altre modifiche nel working tree.
