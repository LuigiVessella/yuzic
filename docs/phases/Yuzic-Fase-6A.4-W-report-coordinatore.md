# Yuzic Test 6A.4-W — Compatibilità delle sorgenti e riproduzione continua

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md). Originale locale conservato: [Yuzic-Fase-6A.4-W-report-coordinatore.md](../../build/Yuzic-Fase-6A.4-W-report-coordinatore.md).

## Baseline e riscontro Android

Prima dell’intervento, tutti i 166 file dello ZIP 6A.3 coincidevano con il working tree. L’APK 6A.3 corrispondeva al report con SHA-256 `d0e90f282fdc276363543d21fcc7de13e37080ccbf746aed89d17926fc73e887`. Le modifiche al resolver musicale, alla cache MMKV e al Metadata Lookup di ListenBrainz sono state mantenute.

Sul telefono, la selezione di «Esibizionista» aveva prodotto 8 proposte riconciliate, 6 esterne dopo il ranking e 4 occorrenze pendenti. Alle 08:45:24.189 la coda ha ricevuto i riferimenti e alle 08:45:24.431 è iniziato il prefetch. Cinque preparazioni su quella selezione hanno raggiunto `ready` in circa 17–29 s e sono state scartate con `ambiguous / missing-title`. Il mandato dell’Hub identifica il successore come «Iron Man» di Angelina Mango e attribuisce il campo mancante alla serializzazione SoulSync dei metadati e al filename con il solo titolo.

## Checkpoint dopo l’Hub 6A.4-H

La revisione indicata dal mandato è SoulSync 3.6.9 `sha256:f9f225532f1a1d41121840c2c2e62020d79ba62659ffffe1c50f1c9674aa0e42` e Bridge `sha256:ff938dc5d78684c8b65e4a723d9b32ab8bc33bb63cac49e296430f7e670eb4ef`. Il nuovo payload dell’Hub nel mandato è stato usato come fixture, senza contattare il servizio privato.

Con il parser originale 6A.3, `sourceTitle` veniva conservato. `sourceResult` e `fieldProvenance` venivano scartati. Il matcher passava al vecchio controllo di `displayTitle` e rendeva `ambiguous / missing-artist`. Il telefono non era collegato durante questa verifica. Il risultato deriva dall’esecuzione del parser e del matcher originali con il payload di esempio.

## Compatibilità 6A.4-W

- Il parser accetta `sourceResult` e il formato precedente. Conserva solo le provenienze documentate. Il matcher parte da `sourceTitle` quando il campo è disponibile e usa il vecchio `displayTitle` come evidenza di ripiego quando contiene una coppia esplicita titolo–credito.
- Un credito musicale coerente può arrivare da un campo di catalogo, dal testo accoppiato al titolo o dalla forma legacy del filename. Un canale omonimo o in formato `Artist - Topic` può sostenere la compatibilità quando anche titolo, versione e durata concordano. Un uploader diverso è neutro. Un titolo esatto con un uploader estraneo, come nell’esempio «Iron Man», resta `ambiguous / unconfirmed-artist-credit` senza altro credito.
- Conflitti fra crediti, versioni dichiarate e versioni nel titolo, mismatch di titolo e durata hanno esiti distinti. Featuring espressi come `feat.`, `&` o nel titolo vengono confrontati come crediti completi. Live, remix, cover e remaster restano distinti. Il limite di scostamento della durata rimane 5 s.
- `compatible` autorizza una proiezione sperimentale con identità audio `unverified`. L’attuale payload non contiene una prova indipendente dell’identità della registrazione. L’audio continua a essere privo dei recording MBID e ISRC richiesti in ricerca.
- Una occorrenza rifiutata per incompatibilità o evidenza insufficiente resta esclusa da nuove preparazioni automatiche nella stessa coda. Un’eventuale copia di libreria mantiene la priorità. L’Autoplay può passare al successore entro i limiti già previsti di tre tentativi e 120 s dopo la fine nativa. Una scelta esplicita fallita non cambia brano e può essere riprovata come nuovo tentativo esplicito.
- I log usano selezione e occorrenza logica per correlare ready, verdetto, proiezione, campione nativo avanzante, attivazione, progressi e rilascio. Per la sorgente riportano motivi e provenienze controllati. Nessun valore grezzo del titolo sorgente, del canale, del token o dell’URL audio viene aggiunto ai log. L’intervallo tra fine nativa e nuovo campione descrive il motore e resta distinto dall’eventuale interruzione acustica.

[Parser](../../src/providers/integration/externalStreaming/client.ts) · [Valutazione](../../src/features/external-streaming/bridgeSourceEvidence.ts) · [Continuazione](../../src/features/external-streaming/bridgeContinuation.ts) · [Reporting](../../src/features/external-streaming/bridgePlaybackReporter.ts)

## Collaudo Android del 30 novembre 2026

Il telefono aveva già installato l’APK Test 6A.4. L’hash SHA-256 di `base.apk` coincide con quello consegnato, `3261c7a838d694f1660401d4c2604e4a4097160db6b14c4c22497f6e257cd0c7`. Durante il collaudo non sono state avviate riproduzioni da ADB.

**Esibizionista, avvio del successore fallito.** Alle 12:14:25.967 CET Yuzic ha aggiunto quattro riferimenti esterni alla coda logica e zero tracce alla coda nativa. Il prefetch è partito 424 ms dopo. Alla fine la coda mostrava «La dernière chanson (Due vite)» di Marco Mengoni in testa, seguita da «Natale senza regali», «Sesso debole» e «Pirati».

| Ready sul client (CET) | Preparazione | Esito |
| --- | ---: | --- |
| 12:14:44.181 | 17,790 s | `incompatible / title-mismatch` |
| 12:15:12.416 | 18,693 s | `incompatible / title-mismatch` |
| 12:16:04.473 | 17,783 s | `incompatible / title-mismatch` |
| 12:17:12.931 | 18,588 s | `incompatible / title-mismatch` |

Tutti e quattro riguardano la stessa occorrenza logica `single-5:next:0`. La prima richiesta è iniziata come prefetch. Al momento dell’errore è stata trattata come esplicita, come indicano il conteggio automatico fermo a zero e il percorso del codice. Le tre richieste successive riportano `trigger=manual`. Il Bridge ha fornito `metadataOrigin=sourceResult`, titolo e artista di provenienza `musicCatalog`, versione da `titleText` e identità `unverified`. Yuzic ha rilasciato ogni sessione con `released-unused`. Il controllo confronta il titolo prima della proiezione nativa, quindi il rifiuto precede l’handoff. Il titolo esatto restituito dal Bridge non compare nei log client. Serve confrontarlo con il titolo richiesto e con la versione effettivamente selezionata per distinguere un errore di matching a monte da una variante di titolo legittima. [Controllo del titolo](../../src/features/external-streaming/bridgeSourceEvidence.ts#L71)

**Fine naturale.** Alle 12:17:52.168 la sessione Android indicava `PLAYING` a 205.599 ms. Alle 12:17:56.289 indicava `STOPPED` a 207.025 ms sullo stesso brano e non è avanzata nel resto dell’osservazione. Il client mostra «Brano non disponibile» con i quattro suggerimenti ancora presenti. Il codice conserva la scelta dopo un rifiuto manuale. `unavailable()` passa per `cancel()`, che sospende la continuazione. La guardia di `queueEnded` impedisce quindi il recupero naturale dopo quel rifiuto. Questo checkpoint comprende tentativi manuali e lascia da verificare una sessione affidata dall’inizio al solo autoplay. L’ultimo progresso riconosciuto del solo brano corrente era 205.415 ms con `historyRecorded=true` e `scrobbleEligible=true`. Il dato riguarda la risposta del Bridge. Resta da verificare la consegna di questo ascolto a ListenBrainz. [Rifiuto e recupero](../../src/features/external-streaming/bridgeContinuation.ts#L195) · [Fine della coda nativa](../../src/features/external-streaming/bridgeContinuation.ts#L362)

**Verifica richiesta all’Hub.** Incrociare le quattro finestre di circa 19 secondi che terminano agli orari in tabella. Per ciascuna preparazione riportare titolo, artista, durata e versione richiesti, gli stessi campi effettivamente selezionati e restituiti, provenienza e regola di ranking applicata. Controllare se le quattro richieste hanno selezionato la stessa sorgente e se era disponibile una sorgente più pertinente. Escludere credenziali, cookie, URL e percorsi dei file.

**Correzione client da valutare.** Dopo un rifiuto manuale mantenere il brano corrente e mostrare l’errore sulla scelta. Alla fine naturale consentire al recupero di considerare gli altri candidati, rispettando preferenza locale, limite di tentativi e nuova intenzione di riproduzione. Verificare che il fallimento manuale mantenga il brano attuale e che il candidato compatibile parta solo alla fine di quel brano.

«Flower In A Hurricane», passaggi libreria–esterno ed esterno–libreria, ordine di album e playlist e tre transizioni a schermo spento restano da verificare. Le misure provengono dal player e dalla diagnostica Android. Il test non ha prodotto una transizione al successore.

[Screenshot della coda](../../build/Yuzic-Fase-6A.4-coda-Android.png) · [Eventi del Bridge e della coda](../../build/fase-6a4-android-autoplay-evidenze.log) · [Sessione multimediale Android](../../build/fase-6a4-android-media-session.log)

La rotazione delle credenziali e la possibile race SoulSync sui file temporanei sono interventi separati già segnalati. La regressione nel nome dell’artefatto del workflow Release della 6A.3 resta fuori dal percorso APK Test di questa fase.

## Verifiche automatiche

- Jest completo, 439 suite e 3713 test superati. Jest ha forzato l’uscita di un worker al termine della suite.
- TypeScript (`tsc --noEmit`), ESLint su `src` e `git diff --check` superati.
- Otto controlli di architettura eseguiti. Restano tre segnalazioni già presenti nella baseline, relative alla lunghezza di `createEngineBackend.ts` e alle esportazioni usate solo dai test `resolveQueueFillProvider` e `mapPreviewTrack`.
- Test mirati per entrambi i formati del Bridge, provenienza assente, artista non confermato, conflitti espliciti, versione e durata, limiti di recupero, selezione manuale e reporting dopo conferma nativa. Le risposte Bridge e gli eventi nativi di questi test sono simulati.

## Artefatti verificati

- [APK Test 6A.4 ARM64](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.4-arm64.apk). SHA-256 `3261c7a838d694f1660401d4c2604e4a4097160db6b14c4c22497f6e257cd0c7`.
- [Metadati e certificato](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.4-arm64.json). Il builder ha verificato firma, package `com.arinora.rawarr.test`, versione `2.19.1-lv.1-test` e code `59`. L’ABI `arm64-v8a` e l’hash sono stati ricontrollati sulla copia consegnata.
- [ZIP cumulativo](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.4-incrementale.zip). SHA-256 `447cdd09908ebca3ad1e25d882ee4f86671170f6c2d077be588b19e616d2e20e`. Il manifest usa come base il commit `c272454b4398a9cbad548982824939eb02c5216f`. Tutti i 166 file sono stati verificati dopo la compressione. Rispetto al manifest 6A.3 cambiano 14 file, fra codice, test e documentazione. Nessun file rimosso.
- Le istruzioni per proseguire il collaudo sono in [stato corrente](../archive/2026-11-29-handover/07-CURRENT-STATE.md) e [prossimi passi](../archive/2026-11-29-handover/08-NEXT-TASKS.md).
