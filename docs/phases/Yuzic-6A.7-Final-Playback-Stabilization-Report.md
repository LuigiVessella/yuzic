# Yuzic Test 6A.7 — Final Playback Stabilization

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md). Originale locale conservato: [Yuzic-6A.7-Final-Playback-Stabilization-Report.md](../../build/Yuzic-6A.7-Final-Playback-Stabilization-Report.md).

## 1. Sintesi

La 6A.7 distingue la disponibilità musicale dalla disponibilità dell’audio, recupera un errore temporaneo di Discovery con backoff e rende Ricerca una destinazione pubblica del tab esistente. Una preview che fallisce all’apertura può ripristinare la coda precedente quando questa è ancora riproducibile. Il giro sulla build r1 ha fatto emergere due casi ulteriori inclusi nella r2.

## 2. Baseline Closure r2

| Controllo | Esito | Evidenza |
|---|---|---|
| Identità della baseline | PASS | Mi MIX 2S, `com.arinora.rawarr.test`, `2.19.1-lv.1-test`, codice 59. SHA-256 `5d7de59a9d72a558271b935f8fed0c0825c739dedf70e2612997bf9f832a7595`. |
| Riproduzione e Artwork della baseline | PASS | Sette candidati Artist Radio, Next, tap su Smile, fine naturale verso Polaroid, copertina coerente sulle superfici rilevate. Evidenza storica della Closure r2. |
| Checkout iniziale | PASS | `feature/soulsync-streaming`, HEAD `c272454b4398a9cbad548982824939eb02c5216f`, working tree dirty. Stato e diff salvati in `6a7-baseline-status.txt` e `6a7-baseline-diff.txt`. |

## 3. Stato iniziale della 6A.7

Il coordinatore aveva uno stato temporaneo persistente per tutta la selezione, poteva attribuire un errore tardivo alla selezione successiva e stimava la motivazione dell’esaurimento dalla dimensione del pool. Il filtro del batch confrontava i risultati con gli ascolti precedenti, lasciando passare copie all’interno del batch prima della selezione finale. Il tab Ricerca era un gruppo con foglia `index`, quindi non definiva `/search`.

## 4. Anomalie osservate

| Anomalia | Esito baseline | Evidenza |
|---|---|---|
| Deep link `yuzic-test:///search` | FAIL | Android consegnava l’intent mentre l’interfaccia mostrava Home. [Screenshot](../../build/6a7-android/baseline-search.png). |
| Deezer Preview di A Te | FAIL | Nella Closure precedente Media3 ha restituito HTTP 403 prima di aprire l’audio e la coda di libreria è stata svuotata. [Report Closure](Yuzic-6A.6.1-Closure-Final-Report.md). |
| Discovery con servizio temporaneamente indisponibile | FAIL | Nel codice precedente il motivo temporaneo rimaneva associato a tutta la selezione. La regressione esercita il 503 con fixture. |
| Header duplicato nella route sconosciuta | FAIL r1 | Il root stack mostrava il proprio header sopra `NotFoundView`. In r2 l’header nativo è nascosto per `+not-found`. [Screenshot r1](../../build/6a7-android/search-unknown-route.png). |
| Autoplay dopo una preview | FAIL r1 | Dopo i 30 secondi di A Te, il motore è passato a «1h» mentre Esibizionista si stava preparando. Il percorso di refill richiamato dalla continuation poteva interrogare i provider anche quando l’ancora era una preview. In r2 il coordinatore rifiuta il refill per quel contenuto. |
| Next con preparazione fallita e traccia corrente interrotta | FAIL r2 | Alle 18:09:38 un candidato ha ricevuto `UPSTREAM_STREAM_FAILED`. Alle 18:09:53 Media3 ha segnalato `PLAYBACK_FAILED` con operazione `endedEarly` per il brano corrente, dopo circa 33 s. Il percorso generico ha svuotato anche le occorrenze pending e il pannello aperto è rimasto nero. Nessun crash di processo risulta in ApplicationExitInfo. |

## 5. Discovery e recupero

- `autoplayCoordinator.ts` e `discoveryStatus.ts` raccolgono gli esiti per batch e distinguono l’assenza di identità, i limiti delle sorgenti e le risposte temporanee. Una risposta tardiva resta confinata al proprio batch.
- Una prima risposta vuota temporanea permette un tentativo dopo 30 secondi, entro il limite esistente di due batch vuoti. Il tentativo controlla selezione, generazione e impostazioni prima di produrre risultati. Il dedup usa l’identità musicale progressivamente anche all’interno del batch.
- `bridgeContinuation.ts` conserva il budget audio separato. Gli errori di rete della preparazione automatica mantengono il candidato per un tentativo successivo entro il budget. Gli errori di configurazione o autenticazione mostrano un messaggio di intervento. Il contratto e le rotte HTTP del Bridge rimangono quelli della Closure.
- La r3 instrada `endedEarly` per l’occorrenza esterna corrente verso il recupero a fine brano quando esiste un successore. Il motore attende o passa al candidato entro i limiti già applicati a Next e alla fine naturale. Gli errori di occorrenze superate e i comandi espliciti mantengono le loro guardie.
- `previewRecovery.ts` conserva in memoria coda, segmenti, indice, posizione, shuffle e play/pause durante il primo tentativo. Il ripristino richiede la stessa intenzione, lo stesso brano preview e risorse precedenti ancora utilizzabili. Un vecchio URL Bridge già ritirato non è recuperabile.

## 6. Stati in coda

| Situazione | Stato esposto |
|---|---|
| Discovery in corso | Ricerca musica simile |
| Autoplay generale disattivato, a fine coda | Riproduzione automatica disattivata |
| Autoplay esterno disattivato e nessuna sorgente locale interrogabile | Riproduzione automatica esterna disattivata |
| Sorgente di raccomandazioni disabilitata | Sorgente disattivata |
| Identità non risolta e nessuna risposta utilizzabile | Identità musicale irrisolta |
| Scheda provider temporaneamente indisponibile | Musica simile temporaneamente indisponibile |
| Risposta conclusiva vuota | Nessun altro brano simile |
| Pool esaurito dopo candidati già utilizzati | Fine dei suggerimenti |
| Candidati senza audio riproducibile | Audio non disponibile |
| Next in preparazione o recupero dopo la fine | Preparazione o attesa del brano successivo |
| Errore temporaneo della preparazione | Preparazione fallita, riprovabile |
| Configurazione o autenticazione da correggere | Controllare le impostazioni dello streaming |

## 7. Deep link Ricerca

La foglia `(home)/(tabs)/(search)/search.tsx` ospita l’istanza preesistente di `SearchProvider` e `SearchScreen`. La stessa route è l’anchor del tab e risolve `/search`. In assenza di server autenticato il componente rimanda all’entry point che gestisce l’onboarding. Quando Ricerca riceve il focus, collassa il player; lo stesso link ripetuto gestisce il caso in cui il focus del tab sia già attivo.

## 8. Matrice delle regressioni

| Percorso | Verifica automatica | Verifica Android 6A.7 |
|---|---|---|
| Brano Jellyfin / copia locale | PASS, risoluzione local-first e starter | PASS r1, CRASH con playhead in avanzamento. Riproduzione di una copia scaricata NOT TESTED. |
| Risultato esterno compatibile e playback Bridge | PASS, fixture risorsa e handoff | PASS r1 e r3, Esibizionista. R3 circa 21 s dal tap al primo stato Android playing osservato. |
| Sorgente ambigua, conferma esplicita, sorgente incompatibile | PASS, fixture di validazione/continuation | NOT TESTED |
| Preview ed errore all’apertura | PASS, snapshot, guardia dell’intento e divieto di refill | PASS r2 per apertura, durata di 29.998 ms e arresto naturale senza un nuovo brano. Il 403 della Closure è NOT TESTED sul dispositivo nella 6A.7 perché il provider ha servito il clip. |
| Queue tap, Next, Previous, fine naturale | PASS, comandi e continuation con backend simulato | PASS r1 Next verso Gioielli di famiglia, tap verso Bomba a mano, due fini naturali consecutive verso Christmas (Baby Please Come Home) e Rapide. FAIL r2 Next con interruzione della risorsa corrente. PASS r3 Next verso ManDarE TuTto All'aRIA. Previous NOT TESTED. |
| Recupero dopo `endedEarly` | PASS r3, coda e pending preservati, errata occorrenza ignorata e successore avviato | NOT TESTED su r3 per lo stesso guasto. In r3 Esibizionista ha superato i 33 s e il test ha esercitato Next normale. |
| Coda vuota e pending, candidato non disponibile | PASS, Queue e continuation | NOT TESTED |
| Cambio brano o disattivazione Autoplay durante la preparazione | PASS, fixture della coda e richieste tardive | NOT TESTED |
| Album/playlist, ordine, dedup e assenza di conversione radio | PASS, starter, contesti e fill con fixture | NOT TESTED |
| Artwork aggiornato senza ricaricare l’audio | PASS, regressioni Artwork e player | PASS r1 su Artwork visibile di Esibizionista e Gioielli di famiglia. Il caricamento inizialmente incompleto di Rapide è stato seguito dalla copertina. |

## 9. Reporting

**PASS automatico.** La suite copre sessione/occorrenza, tempo di ascolto, attivazione tardiva, fini naturali, sessioni effimere, tentativi e deduplicazione. La preview continua ad avere la propria categoria e resta esclusa dalla sincronizzazione della coda e dagli scrobble.

**PASS Android per la cronologia SoulSync.** I progressi osservati in diagnostica r1 per Rapide crescono da 93.803 a oltre 171.994 ms con `historyRecorded=true`. La modalità effettiva di questi invii era `disabled`, coerente con `scrobbleEligible=false`. Nella r2 il telefono inviava `server` e il Bridge ha inoltre confermato `scrobbleEligible=true` per la sessione poi interrotta da `endedEarly`. Il reporter stava usando la durata osservata dal motore di 32.742 ms. Per attribuire correttamente l’idoneità serve correlare durata richiesta, durata dichiarata, lunghezza servita e invio reale sull’Hub. **NOT TESTED** la consegna ListenBrainz e una verifica indipendente dei duplicati sul server in questo giro.

La r3 ha riportato 207.024 ms per Esibizionista e `scrobbleEligible=false` dopo il Next di prova a circa 41 s. Il successore automatico ha registrato `listenBrainzMode=disabled`, coerente con la policy esistente di `prepareSuccessor` per fonti automatiche non verificate. Per quel candidato la coda ha richiesto 169.738 ms, il Bridge ne ha dichiarati 170.000 e il motore 169.776. [Durate r3](../../build/6a7-android/r3-durations.txt).

## 10. Artwork

**PASS automatico.** Suite Artwork, provider e componenti completate. Il delta è sul transito attraverso la coda/preview. I mapper, le identità di release, `CoverSubject` e la risoluzione delle copertine non sono modificati.

## 11. Controlli automatici

| Controllo | Esito |
|---|---|
| Intera suite Jest | PASS r3, 446 suite e 3.793 test. Il primo run concorrente della r2 aveva raggiunto il timeout di 5 s in WantsScreen. Il rerun mirato e le suite complete successive sono passati con due worker e timeout di 15 s. Jest ha chiuso forzatamente un worker a fine run. |
| Mirati Bridge r3 | PASS, 4 suite, 106 test, inclusa la regressione endedEarly |
| TypeScript e typed routes | PASS |
| 8 controlli architetturali | PASS, 3 eccezioni di dimensione e 2 eccezioni dei test già ammesse |
| ESLint su `src` | PASS |
| ESLint globale | FAIL preesistente, due errori negli stessi script baseline. L’esclusione di `.local/**` evita il permesso negato già documentato. |
| Patch Expo Router e yuzic-engine | PASS, patch-package dopo ripristino e prune e controllo inverso con `git apply --reverse --check` |
| Whitespace sui file del delta | PASS |
| Whitespace globale | FAIL preesistente nelle righe di contesto della patch nativa |

## 12. Build Test e SHA-256

**PASS.** Il builder ufficiale ha prodotto e verificato `6A.7-test-r3`, ARM64 standalone, `com.arinora.rawarr.test`, `2.19.1-lv.1-test`, codice 59. HEAD `c272454b4398a9cbad548982824939eb02c5216f`, dirty. Il certificato SHA-256 è `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`. Configurazione di build ripristinata byte per byte.

SHA-256 APK r3 verificato dopo `adb install -r` sul Mi MIX 2S:

`f1492456c63ea1cbea9e8f8cbe6338951f4d488f94a9d9a708b2e5916619035c`

- [APK firmato](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.7-test-r3-arm64.apk)
- [JSON della build](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.7-test-r3-arm64.json)
- [ZIP cumulativo](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.7-test-r3-incrementale.zip), 204 file verificati con un percorso sorgente rimosso
- [Manifest sorgenti](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.7-test-r3-sorgenti-SHA256.txt), [hash dei deliverable](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.7-test-r3-SHA256.txt) e [delta di 38 file dalla Closure r2](../../build/6a7-r3-source-delta-from-closure-r2.txt)

La r1 ha fornito il primo collaudo Android. SHA-256 `d09d188f940370ee1778d135d10c3d32b33df3ba8c7879082000e6d33ba6c9de`. La r2 ha mostrato il caso `endedEarly`. SHA-256 `76cc3b13a52303f75664b546cafc0fe54a1e96e6f5caa184b5b048c062d679e5`.

## 13. Collaudo Android

L’autorizzazione copre la prova Jellyfin, Esibizionista via Bridge, Next, selezione, fine naturale e preview A Te. Rilevati sulla Closure r2 gli otto stati di Autoplay e consensi previsti.

| Percorso Ricerca | Esito |
|---|---|
| Cold, warm da Home e Library | PASS r1, stesso tab, una sola intestazione. Cold replicato r2 e r3. |
| Warm da Player | PASS r1, Ricerca visibile dopo la chiusura del pannello, CRASH ha continuato |
| Ripetizione e Back | PASS r1, Back torna a Home senza altre copie di Ricerca |
| Onboarding e nessun server | PASS nei test della guardia (assente, non autenticato, incompleto). NOT TESTED sul telefono configurato. |
| Route sconosciuta | PASS r2 con header unico. [Screenshot](../../build/6a7-android/r2-unknown-route.png). |
| Impostazioni | PASS r2, otto stati di Autoplay e consenso uguali a quelli rilevati prima dell’aggiornamento. |

Evidenze del giro r1 in [azioni](../../build/6a7-android/actions.log), [MediaSession](../../build/6a7-android/player.log), [coda](../../build/6a7-android/bridge-queue.png) e [Next](../../build/6a7-android/queue-next-request.png). Le misure usano MediaSession e l’avanzamento della posizione. L’audio all’altoparlante non è stato misurato dall’host.

La r2 ha riaperto il clip di A Te partendo con Ciao Baby in pausa. A fine clip il motore è rimasto fermo. Dopo force-stop e avvio a freddo, MediaSession risultava vuota e non ha mostrato una ripresa di Ciao Baby. Questa osservazione riguarda una preview completata, mentre il ripristino in caso di fallimento all’apertura è verificato con fixture. [Misura della preview r2](../../build/6a7-android/r2-preview-evidence.txt).

La r3 ha caricato quattro suggerimenti con copertine. Il playhead di Esibizionista è arrivato a 40.655 ms. Next alle 18:21:39 ha avviato ManDarE TuTto All'aRIA e il primo avanzamento del successore è stato osservato alle 18:21:41. Il successore è stato lasciato in pausa. [Coda r3](../../build/6a7-android/r3-queue.png), [successore](../../build/6a7-android/r3-successor.png), [MediaSession r3](../../build/6a7-android/r3-playback.txt).

## 14. Debiti tecnici

- Lint globale e whitespace storico della patch restano censiti nel gate.
- La recovery di una preview può riaprire risorse della coda di libreria. Le sessioni Bridge ritirate seguono il proprio contratto.
- Dopo il guasto r2 il pannello era nero senza una traccia corrente. Il gate deterministico finale verifica ora che `endedEarly` senza successori conservi la traccia e la coda, in pausa con stato audio non disponibile; nessuna nuova verifica visiva Android.

## 15. Limiti rimandati

La MediaSession riceve la cover disponibile alla proiezione. L’aggiornamento metadata-only tardivo appartiene alla 6B.

## 16. Gate deterministico finale — 2 dicembre 2026

Il documento `Yuzic-Hub-6A.7-EndedEarly-Reporting-Correlation.md` **non è disponibile nel checkout**. La diagnosi Hub qui accettata proviene dal riepilogo fornito nell'incarico, non da una lettura del rapporto. Restano valide le prove Android e i gate r3 delle sezioni precedenti; non sono stati ripetuti audit, build o test sul dispositivo.

Fixture riproducibile: [`endedEarlyResilience.test.tsx`](../../src/features/external-streaming/endedEarlyResilience.test.tsx). Usa sessione, campioni del motore, `usePlaybackEngine`, continuation e reporter reali, con backend, contesti applicativi e client HTTP mockati. Timer virtuali: durata musicale 207,024 s, audio esaurito a circa 33 s, durata fisica nativa 32,742 s, successore che fallisce con `PREPARATION_TIMEOUT` dopo 15,2 s, evento `PLAYBACK_FAILED / endedEarly`. Il recupero è provato anche con durata nativa ancora pari a 207,024 s, quando `ended` non produce `queueEnded` e il recupero dipende dall'errore.

**Esito iniziale r3: FAIL.** Tre casi fallivano per due difetti client: il reporter abbassava la durata musicale a quella fisica del file, rendendo 33 s sufficienti rispetto alla soglia dimezzata; senza successori, o dopo la scadenza del recupero, un ulteriore `endedEarly` ricadeva nella rimozione generica e poteva svuotare anche i pending. [Log prima della patch](../../build/6a7-final-gate-before.log).

Patch minima locale:

- `bridgePlaybackReporter.ts`: la durata cumulativa di sessione non diminuisce (`Math.max` tra durata già nota e osservata). Un file troncato non abbassa la soglia; il contatore di ascolto rimane indipendente. Le quattro attese della regressione esistente sono aggiornate alla durata conservata.
- `usePlaybackEngine.ts`: un `endedEarly` dell'occorrenza esterna corrente tenta la continuation; se questa non può recuperare, mette in pausa, termina il buffering e conserva traccia/coda/pending con stato `unavailable`. Anche gli errori ripetuti dopo budget o timeout esauriti restano su questo percorso. Nessuna modifica al budget, ai consensi, alle preferenze o alle route di scrobbling.

| Requisito | Esito dopo patch |
|---|---|
| Pending validi conservati | PASS: tutti presenti durante l'attesa; rimangono i candidati non tentati dopo i fallimenti, senza clear generale. |
| Successore recuperabile | PASS: dopo 15,2 s fallisce la prima preparazione, parte il candidato seguente; un solo salto e un solo play. Entrambe le durate native sono coperte. |
| Budget e assenza di loop | PASS: tre tentativi automatici massimi; due candidati validi restano dopo cinque candidati iniziali. Ulteriori errori non riavviano il ciclo e non svuotano la coda. |
| Preparazione bloccata | PASS: abort alla scadenza dei 120 s di recovery, coda corrente e pending conservati; errore ripetuto gestito senza clear. |
| Nessun successore | PASS: traccia corrente ispezionabile, player fermo, buffering disattivato, stato `unavailable`; nessuna ripartenza. |
| Reporting senza duplicazione client | PASS: una sola sessione, aggiornamenti cumulativi senza valori ripetuti, una sola cancellazione anche con reconcile duplicato; nessuno scrobble diretto aggiuntivo. Le regressioni di routing e reporter restano verdi. |
| Durata e idoneità | PASS: ogni payload conserva 207.024 ms di durata e al massimo 33.000 ms ascoltati; il mock locale della soglia metà durata/240 s non concede idoneità. Non è una verifica dell'implementazione o della deduplicazione server. |

Controlli finali: **7 suite / 133 test Jest PASS**, incluse le sei varianti della nuova fixture; **TypeScript PASS** con le typed routes già presenti; **ESLint dei quattro file del delta PASS**; **8 gate architetturali PASS**, con le 3 eccezioni di dimensione e 2 eccezioni test preesistenti. Whitespace del delta verificato. La suite completa storica di 446 suite / 3.793 test non è stata rieseguita. Nessuna nuova verifica di lint globale o whitespace storico.

Log locali: [Jest](../../build/6a7-final-gate-tests.log), [TypeScript](../../build/6a7-final-gate-types.log), [ESLint](../../build/6a7-final-gate-lint.log), [architettura](../../build/6a7-final-gate-architecture.log). Le dipendenze di sviluppo sono state ripristinate con `npm install --include=dev`; patch Expo Router e yuzic-engine applicate correttamente, package e lockfile invariati.

Limiti esterni accettati, secondo la diagnosi fornita: SoulSync ha dichiarato pronto Esibizionista mentre il download era `InProgress`; il file incompleto rimane probabile, non dimostrato. Il timeout di Velo sugli occhi a 15,2 s è verificato dall'Hub. Una registrazione SoulSync e HTTP 200 ListenBrainz sono riportati dall'Hub, ma la correttezza dell'idoneità storica resta incerta: la patch non certifica né corregge retroattivamente quell'invio. I file temporanei lasciati da download annullati sono un problema Hub separato. Nessuna modifica a SoulSync, Bridge, Jellyfin, VPN o database; nessun account reale contattato, audio generato o ascolto reale eseguito.

## 17. Decisione

**READY TO CLOSE 6A.7 — proposta sui sorgenti con le due patch locali sopra descritte.** Le regressioni deterministiche passano senza difetti client residui dimostrati nello scenario richiesto; i problemi SoulSync identificati sono accettati come limiti esterni separati. La baseline APK `6A.7-test-r3`, SHA-256 `f1492456c63ea1cbea9e8f8cbe6338951f4d488f94a9d9a708b2e5916619035c`, rimane invariata e **non contiene queste patch**: il FAIL iniziale della nuova fixture resta applicabile al client r3 non corretto. Nessuna nuova APK, prova Android, commit, push, tag o release. La proposta non attribuisce al binario r3 le garanzie aggiunte dai sorgenti corretti.
