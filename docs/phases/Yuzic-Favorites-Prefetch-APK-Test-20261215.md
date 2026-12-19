# Yuzic — APK Test integrata Preferiti + Prefetch (r1)

**Data:** 15 dicembre 2026
**Branch:** `feature/6c.2b-details-visual` (baseline `develop`) — nessun nuovo branch, nessun worktree
**Commit buildato:** `d1ea88c7` + il delta prefetch nel working tree (**`dirty: true` dichiarato**)
**Esito:** **BUILD PASS · DEVICE PENDING** — APK costruita, verificata nell'identità e nella firma, **non installata**: `adb devices -l` non elenca dispositivi e il proprietario ha scelto di riservare a sé connessione e collaudo.

Livelli di prova usati qui: **sorgenti a repo** ≠ **gate automatici verdi** ≠ **APK costruita** ≠ **installata** ≠ **collaudata**. Questo documento arriva al terzo; il quarto e il quinto sono aperti.

---

## A. Stato sorgenti

| Voce | Valore |
| --- | --- |
| HEAD | `d1ea88c755ae253e51a58b876d435ef46c0de6df` — «Completa le correzioni dei Preferiti Universali» |
| Catena Preferiti | `ba7d503e` → `93f233df` → `d1ea88c7` |
| Contenuto richiesto incluso | Preferiti Universali (`d1ea88c7`), migrazione Wants (`useFavoritesMigration`), W1 (`55c47703`, `408624b1`, `67dc1124`), P1/P2/P3 (`dc0c6f85`, `c3e55adf`), Studio UI (`7e255321`, `9ad9f72c`) — tutti antenati di HEAD |
| File sporchi inclusi nella build | `bridgeContinuation.ts`, `bridgeContinuation.test.ts`, `PlayingContext.tsx`, `usePlayerSetup.ts`, `usePlayerSetup.test.tsx` (modificati), `docs/phases/Yuzic-External-Prefetch-Integration.md` (non tracciato) |
| Manifesto sorgenti | `build/favorites-prefetch-apk/source-manifest.txt` (SHA-256 e byte di ciascuno) |

La build contiene **sia i Preferiti sia il prefetch**: il delta prefetch è nel working tree da cui Metro ha prodotto il bundle, quindi `reconcileAfterResume` e il suo aggancio ad `AppState` sono nell'APK.

### Verifica di preflight (mandato §2)

| # | Controllo | Esito |
| --- | --- | --- |
| 1 | Branch e working tree | `feature/6c.2b-details-visual`, 5 file modificati + 1 doc non tracciata, nessuna altro |
| 2 | Correzioni Preferiti presenti | HEAD `d1ea88c7` = 46 file (+2.449/−687) del ciclo di correzione |
| 3 | Prefetch **collegato** al ciclo di playback, non codice morto | `PlayingContext` passa `() => continuationRef.current?.reconcileAfterResume?.()` a `usePlayerSetup`, che la invia sul ritorno in foreground (`inactive|background → active`); la continuation è l'unica istanza creata in `PlayingContext:151` e riceve i `BackendEvent` da `backend.addListener(continuation.observe)` |
| 4 | Nessuna duplicazione della preparazione | Un solo `createBridgeContinuation` e un solo consumatore di `prepareSuccessor`; la fase dello `slot` è posta a `'activating'` **prima** del primo `await` in `activate()`, quindi `observe` (campionamento di posizione) e `reconcileAfterResume` (rientro foreground) non possono attivare due volte lo stesso slot: il secondo dei due vede una fase non più `'queued'` |
| 5 | Migrazione Wants senza perdita di dati | `useFavoritesMigration.test.ts`: 8 casi, fra cui «does not mutate the original wants», «leaves the wants themselves, and the Get job on them, untouched», «still migrates a want saved after the pass ran»; `favoritesExternalSlice.test.ts`: 6 casi sul tombstone `migratedByServer` |
| 6 | Raccolta Preferiti con tracce/album/artisti distinti | `favoriteExternalToSong` restituisce `null` per album e artisti (`favoriteExternalToSong.test.ts`); `songIds` solo tracce, `songCount` tutti e tre i tipi |
| 7 | Cuore e Get sui percorsi condivisi | Lettura `useFavoriteRecord`, scrittura `useSongFavorite` (unica), orchestrazione star `toggleFavorite`; Get da `canAcquire` = downloader **o** `useHubStatus().status.access === 'enabled'`, stato da `WantStatusBadge` della W1 |
| 8 | Integrità patch e dipendenze | `npx patch-package --error-on-fail` exit 0; `git apply --reverse --check` exit 0 su **entrambe** `patches/expo-router+55.0.13.patch` e `patches/yuzic-engine+1.3.2.patch` |

### Difetto trovato dal preflight e corretto

`usePlayerSetup(onActive)` aveva `onActive` fra le dipendenze dell'effetto `AppState`, e il provider gli passa una **closures nuova a ogni render**. `PlayingProvider` si ri-renderizza a ogni campionamento di posizione: la conseguenza era una coppia `remove`+`addEventListener` nativa per ogni campione, per tutta la durata della sessione, con una finestra in cui un rientro foreground cade fra le due chiamate e non viene ascoltato da nessuno dei due.

Correzione minima, dentro l'incremento prefetch: `usePlayerSetup` trattiene il callback in `useLatestRef` (lo stesso pattern già usato in questa cartella) e l'effetto torna a dipendere solo dal ref, che è stabile.

- `src/features/playback/usePlayerSetup.ts` — `const onActiveRef = useLatestRef(onActive);` e `onActiveRef.current?.()` al posto di `onActive?.()`, deps `[onActiveRef]`.
- `src/features/playback/usePlayerSetup.test.tsx` — **nuovo test di regressione**: «subscribes once while the callback identity changes, and calls the latest callback» (conteggio `addEventListener` = 1 dopo due rerender con identità diverse, callback vecchio non invocato, nuovo invocato una volta).

Nessuna aspettativa di test esistente è stata modificata.

Due osservazioni lasciate **intatte** perché non bloccanti e di proprietà del delta prefetch: alcune righe di `bridgeContinuation.ts` sono state compattate in una sola riga con più istruzioni (es. `if (slot !== request) return; stopPending(true); pump();`) e `reconcileAfterResume` è indentata a zero; sono stile, non comportamento.

---

## B. Gate automatici (working tree integrato)

Log in `build/favorites-prefetch-apk/`, exit code registrato da `run-gates.ps1` con `$LASTEXITCODE`.

| Gate | Comando | Exit | Misura |
| --- | --- | --- | --- |
| TypeScript | `npx tsc --noEmit` | 0 | nessun output (`tsc-integrated.txt`) |
| Lint | `npm run lint` → `expo lint` | 0 | nessun problema (`lint-integrated.txt`) |
| Architecture | `npm run architecture:check` | 0 | **8/8**: cycles, unused-exports, provider-branches, file-shape (3 allowlisted), unsafe, console, shims, test-only-exports (2 allowlisted) — allowlist invariata (`arch-integrated.txt`) |
| Jest | `npx jest --ci` | 0 | **471 suite / 4.150 test passati**, zero falliti, 103,2 s, «Ran all test suites.» (`jest-integrated.txt`) |
| Patch | `npx patch-package --error-on-fail` + reverse-apply | 0 | entrambe le patch reverse-applicano (`patch-package.txt`, `gates-summary.txt`) |
| Whitespace | `git diff --check` | 0 | nessun errore (`diffcheck.txt`) |

Il conteggio Jest è **4.150**, uno più dei 4.149 misurati su HEAD pulito: il test aggiunto è esattamente quello di `usePlayerSetup`.

**Non eseguiti, con motivo:** le suite JVM di `yuzic-engine` non sono eseguibili da questo checkout — l'engine è consumato da npm a `yuzic-engine@1.3.2` e non esiste un clone locale (`C:\Users\vesse\Progetti\yuzic-engine` assente). Il delta di questa build (Preferiti + prefetch) non tocca codice nativo dell'engine, quindi i risultati JVM restano quelli registrati per P1/P2/P3 (`c3e55adf`). I flussi Maestro (`npm run test:e2e*`) richiedono un dispositivo: non eseguiti.

---

## C. APK

```text
build/favorites-prefetch-apk/Yuzic-Test-2.19.1-lv.1-fase-Favorites-Prefetch-test-r1-arm64.apk
```

| Campo | Valore |
| --- | --- |
| SHA-256 | `1403cc67d99d8c2425afa934fde00da396831a19c94e95801ef1a87b270259fc` (ricalcolato con `certutil`, coincide con il JSON del builder) |
| Dimensione | 48.008.942 byte, arm64-v8a |
| Package | `com.arinora.rawarr.test` — verificato `aapt dump badging` |
| Versione visibile | `2.19.1-lv.1-test` — **nessun bump** |
| versionCode | `59` — immutato |
| Certificato | `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c` — verificato `apksigner verify --print-certs`; è il certificato Test già in uso, quindi l'aggiornamento è in-place |
| Git | commit `d1ea88c7`, **`dirty: true`** |
| Build | `BUILD SUCCESSFUL in 13m 57s`, 920 task (38 eseguiti, 882 up-to-date), bundle Metro 4.994 moduli in 66,9 s (`apk-build.txt`) |
| Preflight builder | `Ready: com.arinora.rawarr.test, 2.19.1-lv.1-test, versionCode 59, signer fac61745…` (`build-checkonly.txt`) |

Nessun artefatto precedente è stato sovrascritto: la build è finita in una directory nuova (`-OutputDirectory build/favorites-prefetch-apk`, che il builder rifiuta di calpestare). Restano al loro posto `build/Yuzic-Test-2.19.1-lv.1-fase-External-Prefetch-arm64.apk` (SHA-256 `f6fa332f…`) e `build/p1p2p3-apk/…P1P2P3-test-r1…` (SHA-256 `9814c0f2…`).

Dopo la build: `npm prune --omit=dev --ignore-scripts` è stato invertito con `npm install --include=dev`, e i file nativi temporaneamente modificati dal builder (`app.json`, `build.gradle`, `AndroidManifest.xml`, `strings.xml`) sono tornati identici — `git status` mostra solo i 5 file del delta.

---

## D. Installazione

**INSTALL VERIFICATO il 16 dicembre 2026 — collaudo funzionale ancora PENDING.**

Il Samsung SM-S9420 (`m1q`) è raggiungibile su due trasporti (`192.168.1.36:40887` IP e
`adb-RFGL638GZMY-Q16ZKq._adb-tls-connect._tcp` USB mTLS): ogni operazione usa `-s <seriale>`, perché la
stessa presenza di due trasporti fa fallire un `adb shell` senza serie.

| Momento | `dumpsys package com.arinora.rawarr.test` |
| --- | --- |
| Prima | `versionName=2.19.1-lv.1-test`, `versionCode=59`, `signatures:[51ed3f60]`, `firstInstallTime=2026-11-14 16:22:51`, `lastUpdateTime=2026-12-13 14:21:57` |
| Dopo | `versionName=2.19.1-lv.1-test`, `versionCode=59`, `signatures:[51ed3f60]`, `firstInstallTime=2026-11-14 16:22:51` **(invariato → dati preservati)**, `lastUpdateTime=2026-12-16 18:33:18` |

```bat
adb -s "adb-RFGL638GZMY-Q16ZKq._adb-tls-connect._tcp" install -r "C:\Users\vesse\Progetti\yuzic\build\favorites-prefetch-apk\Yuzic-Test-2.19.1-lv.1-fase-Favorites-Prefetch-test-r1-arm64.apk"
```

`Performing Streamed Install` → `Success`. Nessun `uninstall`, nessun `pm clear`, nessun dato toccato.
Il binario installato coincide bit a bit con l'artefatto costruito:

```text
pm path  → /data/app/~~-BxO1z_bPI16n-TOZ6UsDA==/com.arinora.rawarr.test-WrjS7ZH-0o0fHCKo35gryQ==/base.apk
sha256sum → 1403cc67d99d8c2425afa934fde00da396831a19c94e95801ef1a87b270259fc
stat -c %s → 48008942
```

`build/current-test-apk.json` è aggiornato a **`Favorites-Prefetch-test-r1`** con `installed: true`,
`sourceDirty: true`, `sourceManifest` e i dettagli di cui sopra. Nota di coerenza emersa dal
`lastUpdateTime` precedente: l'ultima installazione sul telefono era del 13 dicembre 14:21, quindi
l'APK `External-Prefetch` (`f6fa332f…`) e non `W1-test-r1` come dichiarava il record — quell'installazione
non era mai stata registrata nel puntatore.

**L'app non è stata avviata da questa sessione:** nessun gate funzionale, visivo o di Diagnostica è
stato rilevato. Le sezioni E–G restano in carico al proprietario.

---

## E. Preferiti Universali — cosa è provato e cosa no

**Provato dai gate** (non a schermo):

| Aspetto | Evidenza |
| --- | --- |
| Un album o un artista non diventa una canzone | `favoriteExternalToSong.test.ts` (restituisce `null`), `usePlaylistScreenModel.test.tsx` per la forma della raccolta mista |
| Il cuore scrive una sola volta e legge riconciliato | `useSongFavorite.test.tsx`: 11 casi, fra cui «never starts an acquisition from the heart», «keeps the saved records when the server refuses the un-star», «leaves a lookalike recording alone» |
| Deduplicazione per identità reale, non per titolo | `favoritesForIdentity` onora `ID_FIELDS` (`mbid`/`isrc`/`upc`/`deezerId`) con `mbidType` e restringe per `unit` |
| Want ≠ secondo cuore, un solo `Heart` per foglio | `actionRegistry.test.ts` (conteggio icone su song, album, artist) |
| Get disponibile con solo il Hub, e nessun secondo Get mentre un lavoro è vivo | `useHubStatus` + `canGet`; `ExternalRecommendedSection.test.tsx`, `Rows.test.tsx` (`want-status-downloading`) |
| Migrazione additiva, tombstone persistito | i 14 casi di `useFavoritesMigration.test.ts` + `favoritesExternalSlice.test.ts` |

**Da provare a schermo (Casi A–E del mandato)** — percorsi esatti e risultato da osservare:

| Caso | Percorso | Risultato da osservare |
| --- | --- | --- |
| A — Raccolta mista | Library → **Playlist** → riga *Preferiti* (`testID: playlist-list-favorites`) | Tracce Jellyfin, tracce esterne, album e artisti nello stesso elenco, ciascuno col **proprio** tipo di riga; nessun album disegnato come traccia; premendo play partono solo tracce |
| B — Cuore coerente | La stessa canzone su: Home (shelf), Discovery (`RecommendedSection`), Search, Artist, Album, Playlist, Coda, Player, Playing Bar | Il cuore riempito in una schermata risulta riempito in tutte; `⋯` → foglio opzioni mostra **un solo** cuore e una stella Want; rimuovere da una superficie svuota la riga in *Preferiti* senza doppi e senza ricomparse |
| C — Migrazione Desideri | Library → *Preferiti* dopo il primo avvio; poi riavvio dell'app | I vecchi Desideri compaiono come Preferiti **senza** cancellare la lista Desideri né i job Get; togliendo il cuore e riavviando, la voce non torna (tombstone). **Non** disinstallare per il test: l'aggiornamento `-r` conserva MMKV |
| D — Brano esterno | Discovery → `⋯` su un brano non in Jellyfin | Il cuore salva senza avviare nulla; la nube/Get compare solo se il titolo è acquisibile e assente in Jellyfin; il Get apre `GetReviewSheet` e **non** parte finché non si conferma. Con Hub collegato e nessun downloader, il Get deve essere **attivo**, non grigio |
| E — Riconciliazione | Un brano già in Jellyfin, cercato anche come esterno | Una sola rappresentazione in *Preferiti*, vince la copia di libreria, cuore pieno, **nessuna** nube |

---

## F. Prefetch — comportamento atteso e come osservarlo

**Provato dal codice e dai test client** (`bridgeContinuation.test.ts`: 32 casi, inclusi i 3 su `reconcileAfterResume` — «activates a bridge track the engine is already playing», e i due negativi «does nothing when the engine plays a different track» / «does nothing when there is no queued slot»; `endedEarlyResilience.test.tsx` per il ricongiungimento di un prefetch scaduto).

**NON VERIFICATO end-to-end**: il comportamento reale di SoulSync con `activationMode: 'explicit'` (nessun ascolto contato prima di `activateBridgeTrack`, TTL di `preparationRemainingMs`, due sessioni concorrenti). È il limite dichiarato dal §A del [report prefetch](Yuzic-External-Prefetch-Integration.md) e resta tale: nessuna sessione Bridge reale è stata aperta da questa sessione.

Per il collaudo, la traccia utile è dentro l'app: **Settings → Diagnostica → esporta log** (la memoria di progetto dice che l'evidenza dell'APK viene da qui, non da logcat). Le righe cercano `[playback] autoplay pipeline` con `stage:` = `bridge-preparation` (`outcome: started`, `trigger: prefetch`) → `bridge-ready` (`preparationMs`) → `bridge-source` → `native-projection` (`outcome: queued`). Letture da fare:

1. **A suona, B si prepara.** Con autoplay + autoplay esterno attivi, mentre A (Jellyfin) suona e B è un candidato esterno, devono comparire `bridge-preparation started trigger=prefetch` e poi `native-projection queued` **prima** della fine di A, senza che A si interrompa.
2. **Next pronto solo quando B è pronto.** Il pulsante Next della schermata di blocco/notifica deve diventare attivo dopo il `queued`, non prima.
3. **Next usa la risorsa preparata.** Dopo il sorpasso **non** deve ricomparire una `bridge-preparation started` per la stessa `occurrenceId`; deve comparire `native-playback outcome=advancing` (o l'attivazione al rientro foreground).
4. **Integrità coda e reporting.** La coda logica resta nell'ordine atteso; nessun ascolto contato per B prima che B suoni — se B suona e solo dopo compare l'attivazione, la finestra di reporting mancante è il limite noto del §E del report prefetch, non un guasto nuovo.
5. **Casi prioritari** (transizioni locale→esterno, esterno→esterno, esterno→locale; skip con B pending; skip con B ready; rimozione di B; sessione scaduta; cambio coda e shuffle; background e ripresa) — per ognuno: esito atteso = `trigger` corretto, un solo slot vivo, nessuna resurrezione di occorrenze rimosse.
6. **Lease**: uno scaduto deve produrre `stopPending` e, se il brano è già proiettato, un scarto con ripristino della pending — osservabile come assenza di `native-playback` per quell'occorrenza.

---

## G. Lock screen, notifiche, Android Auto

**PENDING.** Nessun dispositivo, nessun DHU, nessun car emu per questa build. I gate che restano aperti sono gli stessi quattro già elencati per `P1P2P3-test-r1` più il rientro foreground con JS sospeso: Next/Previous da lock screen, da notifica, da Bluetooth, da Android Auto/DHU; avanzamento al successore preparato a JS sospeso e riconciliazione al ritorno; distinzione fra background e force-stop. **Nessun PASS Auto può essere dedotto dal Player dell'app.**

---

## H. Problemi residui (solo verificati)

| Priorità | Problema | Prova |
| --- | --- | --- |
| P1 | Nessun collaudo device: cuore fra superfici, playlist mista, Get reale, prefetch end-to-end, Auto | APK non installata, `adb devices` vuoto |
| P1 | Semantica Bridge `explicit` e TTL `preparationRemainingMs` NON VERIFICATI lato server | Dichiarazione nel §H del report prefetch, immutata |
| P2 | `build/current-test-apk.json.sourceCommit = 80f66d6f4a56a630187c420e15dcb60f1723f093` **non risolve più**: la pulizia della storia del 13 dicembre ha riscritto gli hash. `git cat-file -t` → *could not get object info*; `05f82362` (W1) idem. Il **contenuto** c'è (`dc0c6f85`, `55c47703`…), la provenance git di quell'APK no | Verificato in questa sessione |
| P3 | Stile del delta prefetch: istruzioni compattate su una riga e indentazione di `reconcileAfterResume` in `bridgeContinuation.ts` | Lettura del diff |
| P3 | Il doc di fase prefetch riporta «Jest 466 suite / 4101 test» e un'APK `External-Prefetch` con commit `ed87a126`: entrambi anteriori a `d1ea88c7` e ai 471/4.150 attuali | Confronto con `jest-integrated.txt` |

---

## I. Prossimo gate

1. Collegare il Samsung SM-S9420 (USB o `adb connect IP:PORTA_CONNESSIONE`, con la porta attuale mostrata dal telefono) e seguire il blocco di sezione D: installazione `-r` e le cinque verifiche post-installazione.
2. Eseguire i Casi A–E di sezione E, acquisendo screenshot per ciascun cuore controllato.
3. Eseguire la sequenza di sezione F con l'export da Settings → Diagnostica, e portare il log insieme agli screenshot.
4. Solo dopo i punti 2–3: decidere se rimuovere l'ingresso separato *Desideri*, e aggiornare `build/current-test-apk.json` (puntatore a questa r1, `installed: true`, `sourceDirty: true`) e `docs/roadmap/current.md`.
5. Da valutare separatamente: un commit del delta prefetch con la correzione `usePlayerSetup` + il suo test, così che una futura release possa tracciare l'APK da un commit pulito invece che da `dirty: true`.
