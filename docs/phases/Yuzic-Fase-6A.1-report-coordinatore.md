# Yuzic Test — Fase 6A.1

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md). Originale locale conservato: [Yuzic-Fase-6A.1-report-coordinatore.md](../../build/Yuzic-Fase-6A.1-report-coordinatore.md).

## Coda di un solo brano

**Osservato su Android con 6A.** Dopo il Play dalla ricerca, «Esibizionista» di Annalisa risultava in riproduzione nella coda. Il toggle generale era attivo e la coda mostrava zero successori. L’utente ha riprovato con Autoplay esterno attivo e ha osservato ancora una sola riga. L’APK era il Test 6A con SHA-256 `b7dcaa667b213e6ef62eca8fb7af300eb06787f43d5e640b07b8b2ee1af2053d`.

**Dimostrato sul sorgente distribuito.** L’archivio 6A contiene due condizioni che possono produrre quel risultato prima di qualsiasi prefetch.

1. `useRecommendationCandidates.ts` richiedeva il consenso Labs e un recording MBID già noto o risolvibile per l’unica fonte esterna. Senza seed di libreria, Labs disattivato o una risoluzione del recording senza risultati potevano lasciare la pipeline senza candidati esterni. Artist Radio mancava dall’APK 6A.
2. `PlayingContext.tsx` passava `externalAutoplay && bridgeConfigured` al coordinatore. Senza Bridge disponibile nella configurazione client, anche candidati musicali validi non potevano entrare nella coda logica.

Il confronto iniziale fra ZIP 6A e working tree ha trovato 16 sorgenti o documenti del primo archivio già modificati, più l’adapter Artist Radio e il suo test. Le modifiche successive all’APK comprendono metadati `filenameHeuristic`, gestione di `retiring`, ciclo reporting/DELETE, risoluzione e nuove descrizioni delle impostazioni. La 6A.1 le include.

**Dato mancante.** La vecchia build non correlava selezione, fonti, mutazione e prefetch. Per quella prova specifica serve ripetere il caso con la nuova diagnostica. La presenza del brano in Jellyfin, il consenso Labs effettivo e l’esito delle chiamate del telefono restano da verificare. L’HTTP 503 di MusicBrainz è stato osservato da Windows.

## I tre checkpoint

| Checkpoint | Verifica locale | Prova reale ancora da acquisire |
| --- | --- | --- |
| Raccomandazioni | Seed esterno senza copia di libreria e solo artist MBID. Con Labs disattivato, Artist Radio restituisce 1 riga su 1 nel fixture. Con risoluzione MBID in HTTP 503, la fonte indipendente restituisce comunque 1 riga su 1. Nel fixture locale un errore Labs lascia 1 risultato Jellyfin e 1 Artist Radio. | Per «Esibizionista», catturare disponibilità in libreria, fonti attive, durata, risultati grezzi, riconciliati e scarti. |
| Coda logica | Con listener vuoto e 8 candidati esterni distinti, 4 riferimenti `unresolved` sono aggiunti alla coda logica, 0 risorse aggiunte al motore. Un test UI mostra l’intestazione e il riferimento pendente. | Screenshot Android con i successori generati in base alle fonti effettive. |
| Audio | Test della proiezione e attivazione dopo un campione nativo simulato. Un match senza artista viene cancellato e il candidato successivo compatibile viene proiettato. Test del rilascio dopo detach, con un solo DELETE di recupero e nessun reinvio dell’evento incerto. | Misurare prefetch, handoff, attivazione e tre transizioni consecutive con verifica dell’audio a schermo spento. |

Esempio sintetico tratto dalle asserzioni dei fixture, con selezioni distinte per ciascuna prova.

```text
provider-result   outcome=http-error status=503
provider-result   provider=listenbrainz-artist-radio reconciled=1
queue-commit      added=4 native=0 unresolved=4
bridge-source     outcome=ambiguous
bridge-source     outcome=compatible
native-projection outcome=queued
```

Da Windows, le richieste di sola lettura a ListenBrainz hanno ottenuto HTTP 200 per Artist Radio su un artista pubblico (4 gruppi riconosciuti) e per Top Recordings (2.170 record grezzi). Questi conteggi precedono i filtri del client e riguardano un fixture pubblico. La richiesta pubblica a MusicBrainz per il recording ha risposto HTTP 503. Non sono stati generati ascolti.

## Modifiche e contratto

- `usePlaybackResources.ts` e `useRecommendationCandidates.ts` separano raccolta e ranking dalla risoluzione audio. La preferenza sperimentale abilita l’inserimento dei riferimenti esterni. Artist Radio parte quando restano meno di quattro candidati distinti e idonei, anche con Labs disattivato. Le fonti vengono isolate da errori e timeout. Le copie della libreria restano prioritarie. MusicBrainz pubblico applica 15 secondi di cooldown dopo un 503, conserva solo risposte riuscite nella cache e rifiuta match ambigui.
- `autoplayCoordinator.ts` e `features/diagnostics/autoplay.ts` tracciano la stessa selezione nelle fasi raccolta, ranking, inserimento e prefetch. La diagnostica riporta titolo e artista, tipo di server, sink, motivi e conteggi. Nessun identificativo interno del server, ID di sessione del Bridge, token, cookie o URL audio entra nei nuovi campi.
- `Queue.tsx` mostra il brano in riproduzione, le selezioni dell’utente, la sezione consigliata e uno stato leggibile di ricerca o esaurimento. Cinque lingue. Album, playlist e riproduzione manuale mantengono i rispettivi percorsi.
- `bridgeContinuation.ts` attende il campione di playback con media ID del successore prima di chiamare `activate`. La creazione con `activationMode:explicit` è idempotente per occorrenza. Lo stato fornisce `selectedSource.selectionId` e gli indizi opzionali del filename. L’identità audio resta non verificata anche quando gli indizi sono compatibili. Gli ascolti automatici restano nella cronologia SoulSync. La riproduzione manuale rispetta i tre modi ListenBrainz già previsti.
- `bridgePlaybackReporter.ts` mantiene separati ultimo report, distacco nativo e DELETE. In caso di reporting incerto, il recupero tenta DELETE dopo il distacco e non ripete l’evento incerto. Se il rilascio rimane incerto, le promozioni esterne automatiche aspettano un riscontro del Bridge. Le risorse locali possono avanzare. Una sola verifica di scadenza è prevista al termine della finestra di inattività.
- Revisione Hub di riferimento comunicata dal Codex dell’hub, SoulSync 3.6.9 e Bridge `sha256:0f578a9670260548e0daaf1122147fd583cb660b2bde8d833068d26443dc0226`. Il contratto preserva Range e reporting della sessione `retiring` dopo `activate`. Una terza attivazione può eliminare la più vecchia. I 12 test lato Hub sono del coordinatore server. Il telefono è necessario per confermare la stessa revisione durante la transizione reale.

## Verifiche e limiti

- TypeScript, ESLint e `git diff --check` completati. Jest mirato, 13 suite e 120 test passati. Jest ha segnalato operazioni asincrone ancora aperte a fine suite e ha poi terminato con codice 0.
- Le verifiche di architettura riportano tre difformità già presenti prima della 6A.1. `createEngineBackend.ts` supera 400 righe significative. `resolveQueueFillProvider` e `mapPreviewTrack` risultano esportate solo ai test.
- Android 6A.1 è da collaudare quando il telefono sarà disponibile. Nessuno screenshot della nuova coda e nessuna conclusione su transizioni consecutive, audio a schermo spento, JavaScript sospeso, repeat nativo, resume del service o Android Auto.
- Per il primo collaudo, installare come aggiornamento da ADB e avviare «Esibizionista» dalla ricerca con i due toggle attivi. Leggere `autoplay pipeline` in Diagnostica filtrando la stessa `selectionId`. Verificare prima `provider-result` e `queue-commit`, poi `bridge-preparation`, `bridge-source`, `native-projection` e `bridge-activation`. L’evento del motore è un riscontro distinto da ciò che si sente sul telefono.

## Artefatti

- APK ARM64 firmato, `Yuzic-Test-2.19.1-lv.1-fase-6A.1-arm64.apk`. Versione Android `2.19.1-lv.1-test`, code 59, package `com.arinora.rawarr.test`. SHA-256 `355910da2fa4cb969f8f2a5df84cf4a784e0e1bf8d5b63034f35e48f859490bf`. Il certificato coincide con quello del Test 6A.
- ZIP cumulativo, `Yuzic-Test-2.19.1-lv.1-fase-6A.1-incrementale.zip`. Contiene 135 file di progetto verificati individualmente rispetto al manifest, con base `c272454b4398a9cbad548982824939eb02c5216f`. Gli ZIP estranei al progetto nella radice sono esclusi. SHA-256 `6eb85436e50e50079eae4324c21daae75ee0f4d69902848e132ba253f0f7ae47`.

## Riscontro Android del 28 novembre e correzione Artist Radio

ADB ha verificato che il telefono eseguiva esattamente l’APK 6A.1 sopra indicato. Per la selezione `single-1`, alle 18:21:07, il log segnava identità dell’artista risolta e Artist Radio riuscita in 415 ms con tre gruppi. Le tre richieste Top Recordings rispondevano 401 in 66, 115 e 123 ms. Il ranking riceveva zero candidati locali e zero esterni. Questo blocco avveniva prima dell’inserimento in coda. I successivi acknowledgement della riproduzione manuale attestavano separatamente il funzionamento del reporting SoulSync.

Una verifica pubblica separata ha riprodotto il 401 di Top Recordings senza token. La correzione usa direttamente gli ID di registrazione restituiti da Artist Radio e li arricchisce in un’unica richiesta documentata `GET /1/metadata/recording/`. Con Annalisa, Artist Radio ha restituito 16 registrazioni in quattro gruppi e i metadati hanno coperto tutte e 16. Undici hanno superato la verifica preliminare di credito e durata. Sono stati misurati 3,9 s per Artist Radio e 8,3 s per i metadati da Windows. Il budget del client è di 8 s e 12 s per le due chiamate e 25 s per l’intero provider. [API dei metadati ListenBrainz](https://listenbrainz.readthedocs.io/en/latest/users/api/metadata.html#get-1-metadata-recording).

La soluzione usa l’opt-in Autoplay sperimentale esistente e mantiene la stessa politica di verifica dell’audio. Il Bridge e l’invio degli ascolti restano sui percorsi già in uso.

TypeScript, ESLint, `git diff --check` e 50 test mirati in cinque suite passati. Gradle ha firmato `Yuzic-Test-2.19.1-lv.1-fase-6A.1-fix-radio-arm64.apk`. ADB ha installato l’aggiornamento e verificato sul telefono SHA-256 `c5da8d46e05d04f68dd231fcf0f0c05f3fcc2d52d3bd8374f9ce68020903f1c6`. Lo ZIP `Yuzic-Test-2.19.1-lv.1-fase-6A.1-fix-radio-incrementale.zip` contiene 135 file verificati, SHA-256 `5018fac800907b94a51d7869acbb4311d5533c9c4a8872289e1a66c63e422682`.

Il telefono è rimasto connesso via ADB a schermo inattivo dopo l’installazione. La popolazione della coda con la nuova build richiede un nuovo Play dalla ricerca. Le transizioni audio restano un collaudo separato.
