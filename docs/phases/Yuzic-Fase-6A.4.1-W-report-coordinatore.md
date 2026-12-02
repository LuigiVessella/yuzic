# Yuzic Test 6A.4.1-W — Recupero dei candidati Autoplay

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md). Originale locale conservato: [Yuzic-Fase-6A.4.1-W-report-coordinatore.md](../../build/Yuzic-Fase-6A.4.1-W-report-coordinatore.md).

## Esito con l’audit Hub e integrazione Shared Audio Source Validation

L’Hub ha confermato che le quattro preparazioni Autoplay delle 12:14–12:17 CET avevano selezionato la stessa sorgente A, «La Dernière Chanson (Due Vite)». La versione allora in uso trasmetteva il titolo abbreviato «La Dernière Chanson» e classificava «Due Vite» come versione musicale. Il Play diretto delle 12:26 ha invece selezionato una sorgente B con il credito aggiuntivo «[con Julien Lieb]». La diagnosi precedente è qui risolta con il riscontro Hub. Il fix Hub 6A.4.1-H deve conservare il titolo sorgente intero.

La funzione `prepareBridgeRecording` calcola un solo verdetto sullo stesso oggetto `selectedSource` per Ricerca, tap dalla coda, Successiva e Autoplay. Le decisioni di riproduzione avvengono dopo la valutazione:

- **Compatibile**. Handoff senza conferma. L’audio conserva lo stato `unverified` e le modalità di reporting già previste.
- **Ambigua**. Successiva e Autoplay passano al candidato idoneo successivo. Un tap mirato o Play diretto può confermare l’ascolto. La sessione mantiene lease e rilascio, mentre il client omette i progressi di ascolto, la cronologia SoulSync e lo scrobble. Il Play diretto ambiguo non avvia Discovery con la registrazione richiesta.
- **Incompatibile**. La sessione viene rilasciata prima dell’handoff. Il contratto attuale espone una sola sorgente per preparazione e nessuna operazione per chiedere una seconda sorgente escludendo quella rifiutata. L’Autoplay usa quindi il successore idoneo e il Play diretto mostra l’errore.

L’audit ha distinto la normalizzazione di ricerca per ranking (`searchText`), il confronto prudente di `localFirst` e `musicMatch`, l’uso dei crediti principali per la ricerca artista e il riconoscimento delle edizioni tramite `recordingVersion`. Queste regole di ricerca, libreria, ranking e identità del resolver 6A.3 restano applicate ai loro scopi. Il confronto audio condiviso usa anche diacritici, apostrofi, spazi e punteggiatura di presentazione. Tiene il titolo originale e il testo di parentesi non classificate, la forma normalizzata, il credito e l’edizione riconosciuta. Non assume che un sottotitolo o un possibile titolo alternativo sia equivalente da solo. Un qualificatore copiato dal titolo in `sourceVersion` è ridondante soltanto quando la sua provenienza è `titleText` e rimane esplicitamente presente nel titolo completo come parentesi letterale o credito. La versione strutturata di catalogo è verificata separatamente. La forma A ancora troncata resta incompatibile. La forma A completa supera le fixture. La forma B con il credito aggiuntivo è incompatibile con la richiesta per l’artista singolo e può corrispondere a una richiesta con lo stesso duetto.

La suite include fixture A e B attraverso i percorsi reali di Ricerca e Discovery con Bridge simulato. Comprende anche titoli troncati, traduzioni isolate, sottotitoli, punteggiatura, featuring, live e remix, annullamento di una conferma superata, nessun reporting di ascolti ambigui, passaggio al candidato successivo e conservazione dell’ordine della coda.

[Metadati audio](../../src/features/external-streaming/audioSourceMetadata.ts) · [Valutazione](../../src/features/external-streaming/bridgeSourceEvidence.ts) · [Resolver condiviso](../../src/features/external-streaming/prepareBridgeRecording.ts) · [Decisioni e coda](../../src/features/external-streaming/bridgeContinuation.ts) · [Reporting](../../src/features/external-streaming/bridgePlaybackReporter.ts)

## Riscontri precedenti alla correzione condivisa

## Causa documentata prima di ulteriori modifiche

Il percorso di ricerca e quello di Autoplay condividono già `prepareBridgeRecording` e `waitForBridgeAudio`. La ricerca passa da `playRecording`: cerca una copia locale prima del Bridge e, se lo usa, può consegnare una sorgente pronta al player senza invocare `bridgeSourceEvidence`. L’Autoplay passa da `prepareSuccessor` e invoca `checkPreparedBridgeSource` prima della proiezione nativa. Questo spiega come due richieste anche equivalenti possano dare esiti diversi nel client. La stessa sorgente audio sul server resta da verificare. La riproduzione diretta riuscita non dimostra l’identità esatta dell’audio.

| Aspetto | Ricerca, Play diretto | Discovery, successore |
| --- | --- | --- |
| Origine e riferimento di coda | `SearchResult.song` del catalogo selezionato, oppure risoluzione del risultato salvato. La `RecordingReference` viene creata da `startSingle` dopo la risoluzione, all’handoff, in stato `ready`. | `RecommendationCandidate` riconciliato con la libreria oppure trasformato in `Song`. `nextSingleTracks` crea prima la `RecordingReference` con occorrenza propria e stato `unresolved`. |
| Titolo e artisti | Dal `Song` scelto. Le informazioni fuse per la UI possono differire dall’oggetto usato nel Play. `searchText` serve al ranking. | Titolo e crediti del candidato oppure della copia in libreria. `bridgeSourceEvidence` usa `normalizeName` dopo l’analisi di titolo, crediti e versione. La normalizzazione di ranking della ricerca è indipendente. |
| Album e durata | Da `Song.album.title` e `Song.durationSeconds`. Per MusicBrainz l’album può mancare con più gruppi di pubblicazione. La durata breve di una preview non viene inviata come durata del brano integrale. | Album e durata forniti dalla risposta di raccomandazione o dalla copia locale. L’assenza diventa titolo album vuoto o durata zero. |
| MBID | L’entità MusicBrainz conserva l’ID di registrazione e quello dell’artista, se presenti. Una riga Deezer può invece offrire ID Deezer e ISRC. Il matching all’avvio prova gli ID salvati prima di caricare il catalogo. | Il mapper richiede l’ID di registrazione per il candidato esterno e prende il primo artist MBID disponibile. Gli ID restano nella descrizione musicale. |
| Copia locale | Ricerca per ID o matching conservativo di `localFirst`, con priorità al download. Se trovata, il Bridge non entra nel percorso. | Riconciliazione prima del ranking e ulteriore risoluzione locale prima di preparare una sorgente esterna. |
| Richiesta al Bridge | Lo stesso helper invia titolo, artista, album e durata opzionali e un nuovo ID di occorrenza. Nessun recording MBID o artist MBID nel POST. Usa `onAudio` e la modalità di reporting dell’utente. | Stessi campi musicali attraverso lo stesso helper. Usa `explicit` e la politica conservativa di reporting automatico. |
| Risposta e verifica | Stesso parser `selectedSource`, controllo di struttura e stato della sessione. La compatibilità musicale non blocca il Play diretto. | Stesso parser. `bridgeSourceEvidence` può bloccare per titolo, crediti, versione, durata o provenienza prima dell’handoff. |

[Ricerca](../../src/features/search/useSearchScreenModel.ts#L257) · [Resolver condiviso](../../src/features/external-streaming/prepareBridgeRecording.ts) · [Play e prefetch](../../src/features/external-streaming/useBridgePlayback.ts) · [Raccomandazioni](../../src/features/recommendations/useRecommendationCandidates.ts) · [Compatibilità](../../src/features/external-streaming/bridgeSourceEvidence.ts)

Entrambi i percorsi creano l’oggetto audio con ID di registrazione vuoti, perché gli ID del catalogo richiesto non attestano la risposta. La futura policy condivisa dovrebbe usare lo stesso verdetto musicale e differenziare un eventuale consenso esplicito dall’avanzamento automatico. Per questa fase il matcher rimane invariato.


## Riscontro del Play diretto e correlazione con l’Hub

Il telefono aveva ancora la 6A.4. La schermata di ricerca mostrava «La Dernière Chanson (Due Vite)». La coda 6A.4 mostrava «La dernière chanson (Due vite)». Le due grafie osservate danno lo stesso titolo normalizzato `la dernière chanson (due vite)`. La capitalizzazione da sola non spiega il rifiuto. La riproduzione diretta ha raggiunto `bridge audio ready` il 30 novembre 2026 alle **12:26:29.308 CET**, con `explicit=false` e `postToReadyMs=18035`. Nello stesso istante è iniziata la selezione `single` da integrazione, con `recordingMbid=false` e `artistMbid=false`. Android ha mostrato quel titolo in pausa a 1.510 ms. Il passaggio al motore è coerente con l’ascolto riferito dall’utente. Il log conferma il percorso Bridge per questo Play e non identifica la registrazione contenuta nei byte.

Per il Codex dell’Hub, cercare il POST diretto intorno alle **12:26:11.273 CET** e il ready delle **12:26:29.308 CET**. Confrontarli con il prefetch della prima occorrenza di «Esibizionista» tra **12:14:26.391 e 12:14:44.181 CET**, e con i retry che hanno raggiunto ready alle **12:15:12.416, 12:16:04.473 e 12:17:12.931 CET**. Per ciascuna sessione confrontare i metadati richiesti e i valori effettivi di `selectedSource` (titolo, artista, album se disponibile nella sorgente, durata, versione e provenienza). Determinare sul posto se il riferimento upstream o l’hash del file coincide, riportando soltanto l’esito del confronto. Il client non ha un hash sorgente o un identificativo di registrazione confermato per quei download. La lettura dei log Hub resta a chi gestisce l’Hub.

Gli album, le durate richieste e gli eventuali valori MBID esatti dei due record di catalogo non sono ricostruibili dalla diagnostica già presente. Il log del Play diretto fornisce l’assenza di MBID sul seed. Per il successore sappiamo che la risposta dichiarava `sourceResult`, titolo/artista `musicCatalog` e versione `titleText`. Il titolo restituito non è registrato. Il test automatizzato usa fixture equivalenti e una stessa risposta simulata per isolare la differenza di validazione.

[Estratto diagnostica Android](../../build/fase-6a4.1-android-manuale-evidenze.log) · [Evidenze del primo collaudo](../../build/fase-6a4-android-autoplay-evidenze.log)

## Recupero della coda

- Next cerca il primo successore idoneo e prosegue entro il budget automatico. Il tap su una riga seleziona quella specifica occorrenza. Il suo fallimento non sposta la traccia corrente e viene mostrato sulla riga.
- Un prefetch incompatibile rilascia la sessione preparata. Un nuovo prefetch può preparare il prossimo candidato mentre il brano corrente continua. Un tentativo particolarmente lento può completare dopo la fine nativa, entro la finestra di recupero.
- Il valore precedente `attempts=0` contava solo i fallimenti automatici. La 6A.4 classificava come esplicito anche il Next che si era agganciato a un prefetch esistente, quindi quella preparazione usciva dal budget. Ora il trigger originario e la decisione sul budget sono distinti. Il nuovo log riporta `automaticAttempt` all’avvio e `automaticFailures` al fallimento, con `countsTowardBudget`. Un prefetch fallito conta anche se successivamente selezionato. Una nuova selezione indirizzata alla riga può essere riprovata esplicitamente, con il suo timeout.
- Il recupero mantiene il limite di tre fallimenti automatici e la finestra di 120 secondi. Una sorgente scartata non è proiettata e non produce reporting. I rifiuti di sorgente non cambiano l’identità musicale o le informazioni del catalogo.


## Verifiche del recupero iniziale

- Jest, 60 suite e 657 test superati su riproduzione, Bridge, raccomandazioni, UI della coda e traduzioni. Verificati primo e secondo rifiuto, Next, selezione esplicita senza salto, fine naturale, timeout e limite dei tentativi, disattivazione durante il recupero, nessun reporting prima del playback, ordine di album e playlist e confronto con lo stesso payload simulato.
- TypeScript, ESLint e `git diff --check` superati.
- Su otto controlli architetturali, sei superati. Due restituiscono codice 1 per tre problemi già presenti nell’archivio 6A.4. `createEngineBackend.ts` è oltre la soglia di 400 righe. `resolveQueueFillProvider` e `mapPreviewTrack` sono esportazioni usate solo dai test. Questi tre file coincidono con il manifest 6A.4.
- L’analisi Android si riferisce all’APK 6A.4 già installato. Il recupero 6A.4.1-W è verificato in automatico con Bridge e motore simulati. Il collaudo reale della nuova correzione resta aperto.
- Nessun intervento sulla policy di compatibilità, sul resolver 6A.3 o sull’Hub. Per la 6A.4.1-W non è stato generato un APK.

[Controlli architetturali](../../build/fase-6a4.1-arch-tutti.log) · [Output Jest](../../build/fase-6a4.1-jest-final.log)


## Verifiche finali di Shared Audio Source Validation

- Suite Jest completa, 439 suite e 3.746 test superati. Un worker Jest è stato chiuso forzatamente dopo la suite, come nei giri precedenti. [Output](../../build/fase-6a4.1-shared-jest-final.log)
- TypeScript, ESLint e `git diff --check` superati.
- Otto controlli architetturali eseguiti. Sei superati. `file-shape` e `test-only-exports` continuano a segnalare tre problemi già presenti nella 6A.4, rispettivamente in `createEngineBackend.ts`, `queueProviders.ts` e `deezer/mapSong.ts`. Nessuna nuova segnalazione nei file di questa integrazione. [Output](../../build/fase-6a4.1-shared-arch.log)
- Le prove A e B usano fixture per i payload e gli eventi nativi. Per il collaudo reale occorrono il Bridge aggiornato e il dispositivo. La matrice copre «Esibizionista», il Play diretto e la coda per «La dernière chanson (Due vite)», «Flower In A Hurricane», tre passaggi consecutivi con prova a schermo spento, Successiva, tap sulla riga e assenza di cronologia delle preparazioni rifiutate.

## Artefatti finali e collaudo reale

- [APK Test 6A.4.1 ARM64](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.4.1-arm64.apk), firma Test verificata. Package `com.arinora.rawarr.test`, versione Android `2.19.1-lv.1-test`, code `59`. SHA-256 `9d8a4793220ecfb8ac95a34697e3fc7274f78faca66f41bb6f269f24e2c91239`. [Metadati](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.4.1-arm64.json)
- [ZIP incrementale cumulativo](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.4.1-incrementale.zip) dalla base `c272454b4398a9cbad548982824939eb02c5216f`. Verificati con il manifest 167 sorgenti e documenti, nessuna rimozione. SHA-256 `e359a9831e6980b51be13b698dfe562fee1e747707d1ecfaa466f1cdfb999274`.
- L’ultima verifica ADB dopo la build non ha rilevato un dispositivo. In questa sessione resta da confermare la disponibilità del Bridge 6A.4.1-H. Passaggi consecutivi, schermo spento, azioni sulla coda e reporting reale restano da collaudare.


## Collaudo successivo su Mi MIX 2S

[Esiti Android, Identity Lookup e segnalazioni UI](Yuzic-Fase-6A.4.1-collaudo-telefono-prova.md)
