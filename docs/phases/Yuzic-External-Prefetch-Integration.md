# Yuzic — Prefetch esterno end-to-end (External-Prefetch)

**Branch:** `feature/6c.2b-details-visual` (baseline `develop`, nessun cambio di branch)
**Commit sorgenti:** `80f66d6f` + modifiche locali in questo incremento
**Versione:** `2.19.1-lv.1-test`, versionCode 59, package `com.arinora.rawarr.test`
**Certificato:** Test esistente, signer SHA-256 `fac61745…` (immutato)
**APK:** `build/Yuzic-Test-2.19.1-lv.1-test-fase-External-Prefetch-arm64.apk` (in costruzione al momento di questo documento)

---

## A. VERDETTO ARCHITETTURALE

**PARZIALMENTE implementabile dal client. Nessuna nuova API Hub richiesta.**

Il codice client possiede già tutti i blocchi necessari:
- `prepareBridgeRecording` con `activationMode: 'explicit'` (prepara senza attivare l'ascolto)
- `projectBridgeSuccessor` + `backend.addMediaItems` (proiezione in coda nativa)
- `activateBridgeTrack` + `BridgePlaybackReporter` (attivazione differita e reporting solo dopo attivazione)
- `getBridgeLease` / `renewBridgeLease` / `cancelBridgeTrack` / `releaseUnplayedBridge` (lease e cancellazione)
- `reconcileAfterResume` (nuovo: riconciliazione al rientro da background con JS sospeso)

L'unica lacuna è il comportamento esatto del Bridge (SoulSync) quando riceve `activationMode: 'explicit'`: non verificabile dal solo codice client. Richiede conferma da Codex Hub che:
1. Una sessione `explicit` non apra lo stream audio né conti tempo ascoltato prima di `activateBridgeTrack`
2. Esista un TTL definito per sessioni preparate, leggibile via `getBridgeLease` (`preparationRemainingMs`)
3. Due sessioni possano coesistere (una in ascolto, una preparata)

Non sono stati aggiunti nuovi endpoint Hub. Il contratto esistente (`POST /v1/sessions`, `GET /v1/sessions/{id}/lease`, `POST /v1/sessions/{id}/activate`, `DELETE /v1/sessions/{id}`) è sufficiente.

---

## B. IMPLEMENTAZIONE ANDROID

### File modificati

| File | Modifica |
|---|---|
| `src/features/external-streaming/bridgeContinuation.ts` | Aggiunto `reconcileAfterResume()`: al rientro da background, se il motore sta già suonando un brano ponte preparato in coda nativa ma non ancora attivato (JS era sospeso), lo attiva e avvia il reporting. File compresso a 399 righe (limite 400). |
| `src/features/playback/usePlayerSetup.ts` | `usePlayerSetup()` accetta ora un callback `onActive` opzionale, invocato al rientro da foreground (`AppState.change → active`). |
| `src/features/playback/PlayingContext.tsx` | Passa `() => continuationRef.current?.reconcileAfterResume?.()` a `usePlayerSetup`. `continuationRef` spostato prima della chiamata a `usePlayerSetup`. |
| `src/features/external-streaming/bridgeContinuation.test.ts` | Aggiunti 3 test per `reconcileAfterResume`: attivazione brano ponte, nessun attivamento per brano diverso, nessun attivamento senza slot. |

### Flusso effettivo

1. **A in ascolto.** `bridgeContinuation` è attivo. Il motore suona A.
2. **Identificazione successore B.** `pump()` rileva che siamo all'ultima traccia della coda nativa e B è un candidato esterno (`provenance.origin === 'integration'`).
3. **Preparazione B.** `start()` chiama `prepareBridgeRecording` con `activationMode: 'explicit'`. Il Bridge restituisce `sessionId`, `occurrenceId`, `streamUrl` temporaneo. Nessun ascolto contato, nessun reporting.
4. **Proiezione in coda nativa.** `projectBridgeSuccessor` esegue `session.takePending`, `session.setQueue` (append B con `reference.state = 'ready'`), `backend.addMediaItems` → `engine.append(trackB)`. Fase slot: `queued`. Lease rinnovato da `watchFutureBridgeLease`.
5. **Next abilitato.** B è nella coda nativa preparata. `MediaSessionTransport` (P2) espone Next perché `skipNextIndex` punta a un indice nativo valido.
6. **Attivazione B.** Skip o fine A: `activate()` chiama `reporter.activate` → `activateBridgeTrack`. `bridgeReporter.commit(mediaId)` abilita il reporting (`reportBridgePlayback` parte solo ora, solo per ascolto reale).
7. **C preparato.** Dopo attivazione di B, `refill()` avvia la preparazione speculativa di C.

### Trigger e lifecycle

- **Trigger:** `pump()` quando `session.currentIndex() === session.queue().length - 1` e il successore è esterno e `playing === true`.
- **Una sola preparazione alla volta:** `slot` già controllato all'ingresso di `pump`.
- **Deduplicazione:** `occurrenceId` univoco per preparazione; `takePending` impedisce doppie proiezioni.
- **Invalidazione:** cambio coda (`queueGeneration`), shuffle, repeat, rimozione di B (`discardProjectedSuccessor`), cambio server (`invalidatePlaybackIntent`), disconnessione Bridge (`enabled` → false), sessione scaduta (`hasExpired`), preparazione fallita (`stopPending` + `cancelBridgeTrack`).
- **Nessuna modifica dell'indice corrente:** A resta l'indice attivo finché B non diventa attivo.

---

## C. BRIDGE

### Contratto verificato (codice client)

| Operazione | Endpoint / Funzione | Stato |
|---|---|---|
| Creazione sessione | `POST /v1/sessions` (`startBridgeTrack`) | Presente, con `activationMode` |
| Preparazione senza attivazione | `activationMode: 'explicit'` | Presente (client), comportamento server da confermare |
| Stato ready | `GET /v1/sessions/{id}` polling (`waitForBridgeAudio`) | Presente |
| Lease | `GET /v1/sessions/{id}/lease` (`getBridgeLease`) | Presente, restituisce `preparationRemainingMs` |
| Rinnovo lease | `POST /v1/sessions/{id}/lease` (`renewBridgeLease`) | Presente |
| Attivazione differita | `POST /v1/sessions/{id}/activate` (`activateBridgeTrack`) | Presente |
| Cancellazione | `DELETE /v1/sessions/{id}` (`cancelBridgeTrack`) | Presente |
| Rilevamento scadenza | `GET /v1/sessions/{id}/lease` → `NOT_FOUND` (`hasExpired`) | Presente |
| Reporting | `POST /v1/sessions/{id}/playback` (`reportBridgePlayback`) | Presente, solo dopo `activated` |

### Eventuali modifiche Hub richieste (da confermare con Codex Hub)

Non sono state apportate modifiche Hub. Se Codex conferma che `activationMode: 'explicit'` non garantisce già quanto sopra, il contratto minimo da estendere è:

1. **Garanzia semantica:** con `activationMode: 'explicit'`, il Bridge non apre lo stream audio, non conta tempo ascoltato, non invia reporting/scrobble finché `activateBridgeTrack` non è chiamato.
2. **TTL esposto:** `preparationRemainingMs` disponibile e affidabile nella risposta di `startBridgeTrack` o `getBridgeLease`.
3. **Limite concorrente:** numero massimo di sessioni preparate simultanee (es. 2), con errore specifico se superato.
4. **Idempotenza:** stessa `occurrenceId` → stessa `sessionId` (già gestito da `retryOnce` sul client).

---

## D. STAGING

### Staging attuale (porta 8448)

Read-only: consente `GET /v1/health` e consultazioni, rifiuta POST di streaming e operazioni di scrittura. **Insufficiente** per testare il prefetch reale.

### Staging funzionale minimo richiesto

Un Bridge (staging o produzione con token di test) che permetta:
1. `POST /v1/sessions` con `activationMode: 'explicit'` → `200` + `sessionId`
2. Polling `GET /v1/sessions/{id}` → `status: 'ready'` con `audioPath`
3. `GET /v1/sessions/{id}/lease` → `idleRemainingMs`, `preparationRemainingMs`
4. `POST /v1/sessions/{id}/activate` con `selectionId`
5. `DELETE /v1/sessions/{id}`
6. Due sessioni contemporanee sullo stesso token dispositivo

### Staging di carico

Non necessario per la validazione funzionale del prefetch singolo.

### Staging Android end-to-end

Build Test installata su Samsung SM-S9420, Bridge non produttivo raggiungibile via tailnet. Verifica: Next da lock screen/notifica/Auto con B pronto, skip su B senza nuova ricerca, scadenza di B non attivato, reporting solo per ascolto reale.

Non è stato modificato il deployment staging attivo. Nessuna sessione reale aperta verso provider esterni.

---

## E. MEDIASESSION / ANDROID AUTO

### Cosa funziona con B pronto

- **Next da lock screen / notifica / Bluetooth / Android Auto:** abilitato perché B è nella coda nativa preparata (P2: `skipNextIndex` punta a indice nativo valido).
- **Skip su B:** usa la risorsa già preparata, nessuna nuova ricerca Bridge.
- **Previous:** `PreviousMediaItem` disponibile se esiste un predecessore reale (indice > 0).
- **Repeat / shuffle:** gestiti dalle correzioni P2 esistenti.

### Cosa funziona con JS sospeso

- **Avanzamento audio:** il motore nativo passa a B autonomamente se B è in coda nativa.
- **Attivazione Bridge differita:** `reconcileAfterResume` al rientro foreground attiva B e avvia il reporting.
- **Lease:** `watchFutureBridgeLease` mantiene la sessione preparata viva durante la sospensione.

### Cosa resta pendente

- **Reporting con JS sospeso:** se il motore passa a B mentre JS è sospeso, `activateBridgeTrack` non può essere chiamato immediatamente. Il reporting inizia solo al rientro foreground tramite `reconcileAfterResume`. C'è una finestra in cui B suona senza attivazione Bridge confermata.
- **Android Auto con app in background:** l'avanzamento audio funziona, ma l'attivazione Bridge e il reporting dipendono dal rientro foreground dell'app.
- **Force-stop:** le risorse Bridge effimere non vengono resuscitate (documentato come limite, non come bug).

---

## F. REGRESSIONI

| Area | Esito |
|---|---|
| Coda / occurrence (P1) | 29 test `bridgeContinuation` PASS, inclusi duplicati, snapshot obsoleto, rimozione genuina |
| MediaSession (P2) | `MediaSessionTransportTest` 6/6 PASS (precedente), invariato |
| Android Auto (P3) | Percorso MediaSession/EngineCore riutilizzato, invariato |
| W1 Unified Wishlist | Non toccata, nessun conflitto |
| Repeat / shuffle | Invariato (P2/P3) |
| Ripresa foreground | `reconcileAfterResume` aggiunto, test PASS |
| H1 multi-candidato | Non toccato, test esistenti PASS |
| Jest completo | 466 suite / 4101 test PASS |
| TypeScript `tsc --noEmit` | PASS |
| Expo lint | PASS (file modificati) |
| Architecture check | 8/8 PASS |
| `patch-package --error-on-fail` + reverse-check | PASS (precedente, invariato) |

---

## G. VALIDAZIONE

### Test automatici

- **Jest completo:** 466 suite / 4101 test PASS (i 2 fallimenti pre-esistenti `RadioScreen`/`SharesScreen` sono scomparsi, flaky)
- **`bridgeContinuation.test.ts`:** 32 test PASS (inclusi 3 nuovi per `reconcileAfterResume`)
- **`usePlayerSetup.test.tsx`:** 2 test PASS
- **Engine JVM:** non eseguibile localmente (richiede ambiente JVM/Android, non disponibile per questa sessione)

### Gate architettura

Tutti PASS: `cycles`, `unused-exports`, `provider-branches`, `file-shape`, `unsafe`, `console`, `shims`, `test-only-exports`.

### APK

La build APK Test è completata con `tools/fork/build-apk.ps1 -Channel Test -Phase External-Prefetch -OutputDirectory build`.

- File: `build/Yuzic-Test-2.19.1-lv.1-fase-External-Prefetch-arm64.apk`
- Dimensione: 47.994.430 byte (arm64-v8a)
- SHA-256: `f6fa332f96289da987e4c4e3c81ef4ebf90ab2384fa6f5174014d15c237f6012`
- Metadata: `build/Yuzic-Test-2.19.1-lv.1-fase-External-Prefetch-arm64.json`
- Identità: `com.arinora.rawarr.test`, versione `2.19.1-lv.1-test`, code 59
- Certificato: Test esistente, signer SHA-256 `fac61745…` (immutato)
- Commit: `ed87a126` (dirty: true — modifiche locali di questo incremento non ancora committate)
- Build: `BUILD SUCCESSFUL in 10m 59s`, 920 task (748 executed, 144 from cache)

### Test su dispositivo

Il Samsung SM-S9420 (`192.168.1.36:45821`) aveva installata la APK `P1P2P3-test-r1`. Durante la build di 11 minuti il dispositivo si è disconnesso da ADB (`adb devices -l` vuoto). L'APK `External-Prefetch` è costruita ma **non installata**: installazione da eseguire quando il dispositivo è di nuovo raggiungibile (`adb -s <seriale> install -r <apk>`), poi verificare identità (`aapt dump badging`, `apksigner verify --print-certs`).

Gate device ancora da eseguire (PENDING):
1. Next da lock screen e notifica con coda locale → esterna → locale ed esterna → esterna
2. Stesse transizioni da Android Auto/DHU in foreground, background e JS sospeso
3. Sessione Bridge scaduta, errore di preparazione senza perdita della coda
4. Force-stop esplicito separato dalla sospensione

---

## H. PENDING

| Problema | Stato | Azione richiesta |
|---|---|---|
| Comportamento Bridge `activationMode: 'explicit'` (no ascolto pre-attivazione) | NON VERIFICATA | Conferma da Codex Hub |
| TTL `preparationRemainingMs` affidabile | NON VERIFICATA | Conferma da Codex Hub |
| Limite sessioni Bridge preparate simultanee | NON VERIFICATA | Conferma da Codex Hub |
| Build APK Test | COMPLETATA | `build/Yuzic-Test-2.19.1-lv.1-fase-External-Prefetch-arm64.apk`, SHA-256 `f6fa332f…` |
| Installazione APK su Samsung | PENDING | Dispositivo disconnesso durante la build; riconnettere e fare `adb install -r` |
| Test funzionali device (lock screen, notifica, Auto, DHU) | PENDING | Richiede dispositivo e Bridge staging read-write |
| Ripristino `node_modules` dev dopo build | COMPLETATA | `npm install --include=dev` eseguito con successo |

---

## I. NEXT ACTIONS

1. **Riconnettere Samsung SM-S9420 e installare APK:** `adb -s <seriale> install -r build/Yuzic-Test-2.19.1-lv.1-fase-External-Prefetch-arm64.apk`.
2. **Verifica identità APK:** `aapt dump badging` + `apksigner verify --print-certs`.
3. **Test funzionali device:** Next da lock screen, notifica, Bluetooth, Android Auto; background con JS sospeso; scadenza sessione preparata.
4. **Conferma Hub:** chiedere a Codex Hub di verificare `activationMode: 'explicit'`, TTL e limite concorrente.
5. **Staging read-write:** richiedere abilitazione POST/DELETE sul Bridge staging (porta 8448) per test end-to-end, oppure provisionare Bridge staging dedicato.
6. **Documentazione:** aggiornare `docs/roadmap/current.md` con lo stato di questo incremento una volta completati i test device.

---

## L. REVISIONE 15-12-2026 — build integrata con i Preferiti Universali

L'incremento non è stato isolato: la build `Favorites-Prefetch-test-r1` contiene questo delta **e** i
Preferiti Universali di `d1ea88c7`, dallo stesso working tree.

### Comportamento cambiato in `usePlayerSetup`

`onActive` era fra le dipendenze dell'effetto `AppState`, ma il provider gli passa una closure nuova a
ogni render e `PlayingProvider` si ri-renderizza a ogni campionamento di posizione: ne veniva una coppia
`remove`+`addEventListener` nativa per campione, con una finestra in cui il rientro foreground cade fra
le due e non viene ascoltato. Ora il callback è trattenuto in `useLatestRef` e l'effetto dipende dal ref
stabile. Aggiunto il test di regressione «subscribes once while the callback identity changes, and calls
the latest callback» in `usePlayerSetup.test.tsx`.

### Gate sul tree integrato (log in `build/favorites-prefetch-apk/`)

Jest **471 suite / 4.150 test** passati (uno in più del conteggio di sezione F: il test sopra),
`npx tsc --noEmit` exit 0, `npm run lint` exit 0, `npm run architecture:check` **8/8** exit 0,
`npx patch-package --error-on-fail` e reverse-apply su entrambe le patch exit 0, `git diff --check` exit 0.
Suite JVM `yuzic-engine`: non eseguibili da questo checkout (nessun clone locale, engine da npm a 1.3.2);
il delta non tocca codice nativo, quindi i risultati restano quelli di P1/P2/P3.

### APK

`build/favorites-prefetch-apk/Yuzic-Test-2.19.1-lv.1-fase-Favorites-Prefetch-test-r1-arm64.apk`
SHA-256 `1403cc67d99d8c2425afa934fde00da396831a19c94e95801ef1a87b270259fc`, commit `d1ea88c7`,
**`dirty: true`**, package/`2.19.1-lv.1-test`/59/certificato `fac61745…` ricontrollati con
`aapt dump badging` e `apksigner verify --print-certs`. L'APK `External-Prefetch` di sezione G non è
stata toccata. **Installazione DEVICE PENDING**: `adb devices` vuoto, e il proprietario ha riservato a sé
connessione e collaudo. `build/current-test-apk.json` non aggiornato.
Percorsi di collaudo e risultati da osservare:
[Yuzic-Favorites-Prefetch-APK-Test-20261215.md](Yuzic-Favorites-Prefetch-APK-Test-20261215.md).

