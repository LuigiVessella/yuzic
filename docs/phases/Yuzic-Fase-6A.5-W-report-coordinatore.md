# Yuzic Test 6A.5-W — Reporting e handoff nativo

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md). Originale locale conservato: [Yuzic-Fase-6A.5-W-report-coordinatore.md](../../build/Yuzic-Fase-6A.5-W-report-coordinatore.md).

Il reporter conserva i progressi per occorrenza durante l'attesa di `activate`. Su Android l'origine del tempo ascoltato è il servizio Media3, che continua a misurarlo quando JavaScript è sospeso. Gli invii HTTP riprendono quando il runtime può elaborarli. Il collaudo del 1° dicembre 2026 ha riprodotto il ritardo nella conferma. Il primo report del successore conteneva già 15,974 secondi e il Bridge ha riconosciuto la cronologia.

## Evidenza 6A.4.1

Nel collaudo del 30 novembre 2026 il percorso Esibizionista → Formica → Treno in corsa → Bella storia ha incluso Next, selezione dalla coda e fine naturale a schermo spento.

| Bella storia | Ora CET | Fonte |
| --- | --- | --- |
| Creazione sessione e ready | 21:36:47 e 21:37:03 | Audit Hub 6A.4.2-H |
| Apertura audio | 21:37:43.707 | Audit Hub |
| Ricezione e accettazione `activate` | 21:37:44.453 | Audit Hub |
| Primo avanzamento del motore | 21:37:45.027 | Android |
| Conferma registrata in Yuzic | 21:38:22.412 | Android |
| POST playback di Bella storia | Assente nella finestra osservata | Audit Hub |

Il Bridge aveva attivato la sessione prima del primo avanzamento. Sono passati circa 38 secondi tra l'accettazione sul Bridge e la registrazione client. Il reporter 6A.4.1 scartava i campioni finché non riceveva la conferma JavaScript e azzerava la finestra di misura alla conferma. La ripresa poteva quindi partire senza il tempo già ascoltato. Treno in corsa ha ricevuto un report finale alle 21:38:22. I log disponibili non stabiliscono un'eventuale attribuzione errata. [Collaudo Android 6A.4.1](Yuzic-Fase-6A.4.1-collaudo-telefono-prova.md)

## Ciclo di vita

```mermaid
sequenceDiagram
    participant N as Media3 Android
    participant P as PlayerBackend
    participant R as Reporter Yuzic
    participant B as Bridge
    R->>R: Registra nativeMediaId, occurrenceId e queueOccurrenceId
    Note over R,B: Associa sessionId e selectionId della sorgente
    N->>B: GET audio per la nuova occorrenza
    N->>P: Campione con ID, sequenza e tempo ascoltato
    P->>R: Evidenza della stessa occorrenza
    R->>B: POST activate per la sessione e selezione
    N-->>R: Campioni cumulativi anche durante l'attesa
    alt Conferma ricevuta
        B-->>R: Sessione attiva
    else Risposta incerta
        R->>B: Legge stato della stessa sessione
        B-->>R: Conferma la stessa selezione attiva o retiring
    end
    R->>B: POST playback cumulativo
    N->>P: Campione finale della sola occorrenza uscente
    P->>R: Detach dalla coda nativa
    R->>B: Ultimo POST playback
    B-->>R: Acknowledgement del progresso finale
    R->>B: DELETE della sessione uscente
```

Le transizioni legano il reporter al media ID nativo. Una risposta tardiva aggiorna il proprio oggetto sessione, mentre la continuation aggiorna la coda solo se il suo slot è ancora corrente. Alla riconnessione allo stesso servizio, un campione più recente può riconciliare il brano se l'ID identifica una sola occorrenza nella coda. Media3 conserva fino a tre campioni finali mentre il destinatario degli eventi è scollegato. Un campione finale può chiudere il proprio reporter senza riportare indietro la posizione del player. Il contatore utilizza `elapsedRealtime` e `isPlaying`, perciò pause, buffering e spostamenti di posizione non aggiungono durata. Questo è tempo osservato dal motore, senza prova acustica.

La conferma della promozione sblocca il valore già accumulato, anche dopo una pausa senza ulteriori campioni playing. Il reporter serializza le richieste su ciascuna sessione. Ripetere il valore dopo una risposta transitoria sfrutta l'idempotenza del contratto Hub. Se SoulSync restituisce un esito di cronologia incerto, il reporter non ripete l'evento. Dopo il detach può liberare lo slot retiring con DELETE. Per un progresso non riconosciuto lascia intervenire la scadenza del Bridge. Un 404 chiude il reporting per quella sessione.

Repeat-one per audio compatibile e repeat-all con quel solo brano richiedono un nuovo ID e una nuova sessione tramite il resolver esistente. Nel caso di un evento duplicato o di una nuova intenzione, il replay precedente non sostituisce la scelta più recente. Questo percorso continua a richiedere JavaScript e una preparazione Bridge. La coda di libreria e i segmenti esistenti sono preservati dal replay.

## ListenBrainz e SoulSync

Per sorgenti compatibili il reporter invia il progresso SoulSync in tutte e tre le modalità. La soglia di cronologia è 10 secondi. In `server` il Bridge invia now-playing a un secondo e rende idoneo l'ascolto a metà durata o quattro minuti, secondo il contratto. `historyRecorded` attesta l'ingresso nella cronologia SoulSync, `scrobbleEligible` attesta la soglia accettata. La consegna ListenBrainz richiede verifica Hub. Per avanzamenti automatici e replay con identità non corroborata il percorso server continua a inviare il progresso per la sola cronologia SoulSync. Le sorgenti ambigue confermate manualmente mantengono il ciclo di vita, senza attribuzione di ascolti.

## File interessati

| Area | File |
| --- | --- |
| Contatore nativo, chiusura e reattach, guardie repeat, eventi esistenti estesi | [Patch yuzic-engine 1.3.2](../../patches/yuzic-engine+1.3.2.patch) |
| Campioni e riconciliazione della coda | [backend.ts](../../src/features/player/backend.ts), [createEngineBackend.ts](../../src/features/player/createEngineBackend.ts), [engineBackend.ts](../../src/features/player/engineBackend.ts), [engineQueueSync.ts](../../src/features/player/engineQueueSync.ts), [enginePlaybackSamples.ts](../../src/features/player/enginePlaybackSamples.ts) |
| Reporting, attivazione, repeat e preparazione condivisa | [bridgePlaybackReporter.ts](../../src/features/external-streaming/bridgePlaybackReporter.ts), [bridgeContinuation.ts](../../src/features/external-streaming/bridgeContinuation.ts), [bridgeRepeat.ts](../../src/features/external-streaming/bridgeRepeat.ts), [prepareBridgeRecording.ts](../../src/features/external-streaming/prepareBridgeRecording.ts), [useBridgePlayback.ts](../../src/features/external-streaming/useBridgePlayback.ts) |
| Collegamento al player e metadati in memoria | [PlayingContext.tsx](../../src/features/playback/PlayingContext.tsx), [playableResource.ts](../../src/features/playback/playableResource.ts), [usePlayingCommands.ts](../../src/features/playback/usePlayingCommands.ts) |
| Regressioni | [Reporter](../../src/features/external-streaming/bridgePlaybackReporter.test.ts), [continuation](../../src/features/external-streaming/bridgeContinuation.test.ts), [repeat](../../src/features/external-streaming/bridgeRepeat.test.ts), [play manuale](../../src/features/external-streaming/useBridgePlayback.test.tsx), [campioni](../../src/features/player/enginePlaybackSamples.test.ts) |
| Documentazione | [Architettura](../architecture.md), [integrazioni](../integrations.md), [Universal Autoplay](../universal-autoplay.md) |

## Validazione

La suite di regressione usa eventi nativi controllati e mock HTTP per coprire conferma tardiva, sessione retiring, sovrapposizione con una nuova attivazione, resume, seek in entrambe le direzioni, buffering, fine naturale, sessione scaduta, replay, stop e tre modalità ListenBrainz. Le risposte mock confermano il comportamento client. L'idempotenza effettiva di `log-play` e la consegna ListenBrainz dipendono dal Bridge e da SoulSync.

- Jest completo, 440 suite e 3.757 test riusciti. Jest ha chiuso forzatamente un worker al termine, come nella 6A.4.1. [Output](../../build/engine-6a5/jest-verified.log)
- TypeScript e lint completati con codice 0. La patch della dipendenza si applica con `patch-package --error-on-fail`.
- Sei degli otto controlli architetturali superati. `file-shape` segnala `createEngineBackend.ts` (427 righe su 400). `test-only-exports` segnala `resolveQueueFillProvider` e `mapPreviewTrack`. Le tre segnalazioni erano già presenti. [Baseline 6A.4.1](Yuzic-Fase-6A.4.1-W-report-coordinatore.md#verifiche-finali-di-shared-audio-source-validation)

## Collaudo Android e limiti

APK 6A.5-W installato via ADB sul Mi MIX 2S, Android 13. La sequenza proposta dalla coda il 1° dicembre è stata diversa dal giro 6A.4.1. I campioni MediaSession confermano tre passaggi nella stessa sessione.

| Ora CET | Azione ed esito |
| --- | --- |
| 08:37:43.804 | Play da Ricerca sulla riga Esibizionista di Annalisa, distinguibile dall'omonimo con artista sconosciuto. Il motore avanza dalle 08:38:05. |
| 08:38:50.899 | Successiva. Luce di Marco Mengoni compare alle 08:38:52.334 e avanza. |
| 08:39:03.792 | Tap sulla riga Searching di Marco Mengoni. La preparazione termina e il motore avanza alle 08:39:12.263. |
| 08:39:38–08:40:03 | Seek a circa 188,6 s di 209,4 s e spegnimento del display. Searching arriva alla fine e MediaSession passa a Che t’o dico a fa’ di Angelina Mango durante il blocco. |

Il primo campione nativo di Che t’o dico a fa’ è delle **08:40:03.267**. La conferma client di `activate` è delle **08:40:27.468**, 24,201 secondi dopo. Yuzic invia subito **15.974 ms**. Alle **08:40:27.765** il Bridge risponde `historyRecorded=true`, in modalità `disabled`. Searching riceve l'acknowledgement finale alle **08:40:27.897** con **48.635 ms**, coerenti con il tempo di riproduzione e indipendenti dalla posizione finale del seek. La sua sessione risulta rilasciata alle **08:40:28.026**. I due report hanno sessioni e occorrenze distinte.

Un secondo intervallo di spegnimento mostra il display `OFF` alle 08:40:34.279 e alle 08:40:42.718. L'acknowledgement di Che t’o dico a fa’ delle **08:40:41.406** cade fra i due campioni e riconosce **22.017 ms**. Il display si è riacceso durante il giro, perciò l'intero intervallo del primo POST non è documentato come continuamente spento. Il test dimostra l'avanzamento del motore e il reporting osservato, senza verifica acustica. [MediaSession](../../build/fase-6a5-android-player.log) · [Display](../../build/fase-6a5-android-display.log) · [Reporting](../../build/fase-6a5-android-reporting.log)

| Brano e riferimento nella coda | Primo POST CET | Primo riscontro di cronologia | Ultimo totale riscontrato e rilascio |
| --- | --- | --- | --- |
| Esibizionista, Play diretto | 08:38:04.999, 1.176 ms, `server` | 08:38:17.116 | 47.248 ms, rilasciata 08:38:52.777 |
| Luce, `single-1:next:0` | 08:38:53.089, 1.895 ms, `disabled` | 08:39:03.195 | 19.824 ms, rilasciata 08:39:12.578 |
| Searching, `single-1:next:1` | 08:39:12.202, 1.012 ms, `disabled` | 08:39:24.217 | 48.635 ms, rilasciata 08:40:28.026 |
| Che t’o dico a fa’, `single-1:next:2` | 08:40:27.468, 15.974 ms, `disabled` | 08:40:27.765 | 47.833 ms alle 08:40:59.847, brano lasciato in pausa |

Il log allegato contiene le associazioni `bridge-registration` per ricostruire gli ID di occorrenza, sessione e selezione. Per completare l'audit Hub sul giro del 1° dicembre, confrontare gli orari di ricezione e risposta di `activate` del successore, il primo POST playback, il numero di `log-play` per sessione e il DELETE di Searching nella finestra **08:40:03–08:40:29 CET**. La risposta client conferma la cronologia SoulSync, che resta da verificare nella vista Recently Played. L'audit della consegna ListenBrainz richiede una prova idonea in modalità `server`. [Righe diagnostiche filtrate](../../build/fase-6a5-android-reporting.log)

Per ogni passaggio, correlare `bridge-registration`, `bridge-first-observation`, `bridge-activation`, `bridge-reporting` e `bridge-release` con i log Hub usando sessione, selezione e occorrenza. Nei log esportati il filtro oscura il suffisso del media ID nativo. Il campo `occurrenceId` contiene la stessa parte, separata da URL e credenziali. Sul Bridge verificare primo GET audio, activate, primo POST playback, totale finale, un solo `log-play`, Recently Played e DELETE. Per la consegna ListenBrainz verificare il downstream dove il routing consente lo scrobble. I log di prova vanno filtrati per evitare credenziali, header e URL effimeri.

La misurazione Android conserva evidenza durante la sospensione. Se JavaScript è completamente fermo anche il primo POST HTTP attende la ripresa. Dopo la morte del processo i riferimenti effimeri restano indisponibili. Una traccia che ha iniziato e terminato mentre il client era totalmente disconnesso, senza un'activation già avviata o confermata, non viene promossa a posteriori sopra una scelta più recente. iOS usa il fallback esistente basato sui campioni osservati ed è da collaudare. La prova ha usato riproduzioni reali. Il confronto con i log Hub e la verifica della consegna ListenBrainz restano aperti. Il successore era in modalità `disabled`, con `scrobbleEligible=false` come previsto.

## Copertine da correggere al prossimo giro

- **Coda dei consigliati.** Lo screenshot 6A.5-W mostra le iniziali per Searching, Che t’o dico a fa’, Crush e Come&Sit. La copertina di Esibizionista era visibile nel player. [Coda](../../build/engine-6a5/queue.png) · [Player da Ricerca](../../build/engine-6a5/phone.png)
- **Dopo il passaggio al player.** Luce conserva le iniziali nel riepilogo del brano attivo e nella sua riga. Anche Searching mostra le iniziali nel player. La stessa anomalia era già riprodotta con Formica e Treno in corsa nella 6A.4.1. [Luce dopo Successiva](../../build/engine-6a5/queue.png) · [Evidenza 6A.4.1](Yuzic-Fase-6A.4.1-collaudo-telefono-prova.md)

Il punto comune è il mapper `candidateSong`. Usa un riferimento di ripiego all'artista come copertina del brano e dell'album, lasciando senza ID l'album. La coda legge il riferimento del brano e il fallback dell'album da `MediaImage`. Il percorso Bridge conserva quei riferimenti quando crea la risorsa. Il prossimo giro deve verificare il recupero della copertina di registrazione o album quando i metadati la identificano, il riuso della risoluzione e cache esistenti, e la conservazione del riferimento dopo l'handoff. Il criterio di collaudo è vedere la stessa copertina in coda, nel riepilogo del brano attivo e nel player, con iniziali dove manca una corrispondenza affidabile. [Mapper](../../src/features/recommendations/useRecommendationCandidates.ts#L26) · [Riga coda](../../src/features/player/components/Queue.tsx#L70) · [Preparazione Bridge](../../src/features/external-streaming/prepareBridgeRecording.ts#L65)

La schermata tecnica `+not-found` del deep link di Ricerca e il rifiuto della sorgente di Flower In A Hurricane restano nel backlog. [Segnalazioni Android](Yuzic-Fase-6A.4.1-collaudo-telefono-prova.md#segnalazioni-ui)

## Artefatti

- [APK Test firmato ARM64](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.5-arm64.apk). Package `com.arinora.rawarr.test`, versione `2.19.1-lv.1-test`, codice 59. SHA-256 `79b09cda4a4bc8a35fa932ebddf4d38883b30656f82492386281f3ec2da0ff22`.
- [ZIP incrementale cumulativo](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.5-incrementale.zip). Base `c272454b4398a9cbad548982824939eb02c5216f` e 169 file. Contenuto verificato voce per voce rispetto al manifest SHA-256, comprese tutte le sorgenti dello ZIP 6A.4.1. SHA-256 archivio `fab41d7bd2a7f8c0c37e4227f8697bd6e1a259d43aaa0d56537235224582c31d`.
- Il builder ha verificato il certificato Test del fork e ripristinato byte per byte i quattro file temporaneamente adattati per l'APK. [Output build](../../build/engine-6a5/android-build.log)
