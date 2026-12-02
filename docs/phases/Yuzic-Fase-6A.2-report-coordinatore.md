# Yuzic Test 6A.2 — Continuous Playback & Recovery

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md). Originale locale conservato: [Yuzic-Fase-6A.2-report-coordinatore.md](../../build/Yuzic-Fase-6A.2-report-coordinatore.md).

## Baseline

L’APK 6A.1 con Artist Radio aveva SHA-256 `c5da8d46e05d04f68dd231fcf0f0c05f3fcc2d52d3bd8374f9ce68020903f1c6`. Prima delle modifiche, 135 file del suo ZIP incrementale coincidevano per hash con il working tree. La 6A.2 usa lo stesso contratto Bridge e conserva l’identità `com.arinora.rawarr.test`, la firma Test e il codice Android 59.

## Cambiamenti

- In Yuzic, **Successiva** usa lo skip nativo quando il successore è già pronto. Se il prefisso pronto è esaurito, chiede al coordinatore la prima occorrenza pendente. Il tocco di una riga pendente usa lo stesso comando e può scegliere un’occorrenza specifica. Il coordinatore riusa la preparazione esistente, annulla quella di un altro candidato e mantiene il seed e l’ordine relativo dei riferimenti rimanenti. Un errore nella scelta esplicita lascia il brano disponibile per un nuovo tentativo. [Comandi](../../src/features/playback/usePlayingCommands.ts) · [Coda](../../src/features/player/components/Queue.tsx)
- Il prefetch inizia appena esiste il primo riferimento utile, il motore riproduce il brano corrente e non esiste una risorsa pronta a seguire. Un seed Bridge richiede attivazione. Una copia di libreria evita una preparazione Bridge. Rimane al più un successore Bridge pronto o in preparazione. Il client attende il rilascio confermato di una sessione in retiring prima di preparare un altro esterno. [Continuazione](../../src/features/external-streaming/bridgeContinuation.ts) · [Rilascio](../../src/features/external-streaming/bridgeRetirement.ts)
- Il player e la coda mostrano preparazione esplicita, attesa dopo la fine della traccia e indisponibilità. Durante l’attesa compare Annulla. Una pausa durante la richiesta, uno stop, una nuova intenzione, un cambio server o uscita e la disattivazione dell’Autoplay impediscono a un risultato tardivo di riavviare il player. Un brano che ha già iniziato a suonare nativamente può completare l’attivazione Bridge anche quando l’Autoplay viene disattivato in quel momento.
- Android e iOS forniscono già lo stato nativo `ended`. Il backend lo correla al media ID emesso dal motore. Se il progresso noto è lontano dalla durata, lascia al motore il recupero della risorsa troncata. La fine naturale può riusare il prefetch o tentare il candidato seguente anche senza altri campioni `playing=true`. [Adattatore eventi](../../src/features/player/enginePlaybackSamples.ts)
- La risoluzione di Artist Radio usa il credito primario strutturato quando le registrazioni plausibili concordano. Conserva i crediti da featuring e collaborazione. Una ricerca per titolo può ottenere i crediti anche quando il catalogo mostra più nomi concatenati. Omonimi, risultati incompleti o più ID primari incompatibili restano irrisolti. I 503 continuano a essere isolati dalle altre fonti. Il nuovo esito di log identifica la risoluzione MusicBrainz. [Risoluzione artisti](../../src/providers/registry/recommendationSources.ts) · [Crediti](../../src/providers/integration/musicbrainz/recordingSeed.ts)

## Stati della continuazione

| Stato | Evento e transizione |
| --- | --- |
| In riproduzione | Un riferimento in testa produce un solo prefetch. Un successore di libreria può entrare nella coda nativa direttamente. |
| Preparazione esplicita | Successiva o il tocco selezionano un’occorrenza. Il brano corrente continua durante l’attesa, salvo pausa o fine naturale. Un doppio tap sullo stesso riferimento riusa la richiesta. |
| Fine naturale e attesa | `queueEnded` per il brano corrente avvia o conserva il recupero. Quando un successore è pronto, il client lo affida al motore e avanza. Dopo un rifiuto automatico prova il candidato successivo nell’ordine stabilito. |
| Handoff | Il motore apre il successore. Il primo campione effettivamente avanzante dello specifico media ID consente `activate`. Solo dopo ack il reporter riconosce la sessione come attiva. |
| Pausa, stop o annullamento | L’intenzione corrente viene invalidata o l’attesa viene cancellata. Nessun nuovo avvio automatico da una risposta obsoleta. |
| Fallimento o esaurimento | Un fallimento esplicito mostra indisponibilità senza sostituire il brano. Il recupero automatico termina al limite o dopo il controllo finale dei candidati. |

Il limite è di **tre tentativi automatici per brano corrente** e **120 s dalla fine nativa**. La richiesta esplicita ha fino a 120 s e non effettua sostituzioni. Il margine fisso di 55 s è sostituito dall’avvio appena il successore è utile e lo slot è disponibile. La finestra di recupero consente due tentativi vicini ai 51,4 s osservati end-to-end nella prova 6A.1. In presenza di JavaScript attivo, il client controlla i lease corrente e futuro ogni cinque minuti e li rinnova quando mancano al massimo dieci minuti.

## Evidenza audio e diagnostica

`bridge-source` distingue assenza di metadati, titolo, artista o durata da mismatch di titolo, artista, versione o durata. Con il formato precedente la incompatibilità testuale può restare congiunta per titolo e credito. La compatibilità testuale e di durata viene registrata come `text-and-duration-unverified`. Il contratto installato comunica sorgenti non corroborate. L’audio risolto non riceve MBID o ISRC dal riferimento musicale. L’Autoplay esterno continua a usare il percorso prudente di cronologia SoulSync. Una risorsa mai avviata non genera progressi d’ascolto. [Valutazione](../../src/features/external-streaming/bridgeSourceEvidence.ts) · [Reporting](../../src/features/external-streaming/bridgePlaybackReporter.ts)

`bridge-preparation` registra il trigger e il numero del tentativo. `bridge-source` tiene distinti `preparationMs` e l’intervallo di orologio `elapsedMs`. Dopo un recupero `recovery-engine-playing` misura il tempo fra fine nativa e primo campione avanzante del successore. Quella misura resta distinta dall’interruzione udibile.

## Validazione Android e Hub

| Prova | Evidenza disponibile |
| --- | --- |
| Esibizionista | In 6A.1 Android ha riconciliato 7 candidati, classificato 6 esterni e accodato 4 riferimenti. Il vecchio prefetch è stato rifiutato come ambiguo dopo 51,4 s di orologio. Il log riportava separatamente `preparationMs=32840`. |
| Flower In A Hurricane | In 6A.1 il telefono ha registrato un 503 e poi un esito di identità mancante o ambigua. La prova pubblica con il MBID di Justice ha dato 12 registrazioni, 10 compatibili con i controlli preliminari di credito e durata. Durante la 6A.2 la ricerca MusicBrainz pubblica da Windows ha risposto 200 con 3 righe. Le 2 plausibili hanno quattro crediti e lo stesso ID primario. I casi di credito principale stabile, omonimia e registrazioni distinte sono coperti con fixture. |
| Successiva e tap in coda | Coperti dal coordinatore e dalla UI con mock. La conferma dal motore e dall’ascolto sul telefono è in sospeso. |
| Tre transizioni, schermo spento, screenshot e interruzioni audio | In sospeso. ADB non mostrava dispositivi al momento dei controlli. |

Riferimento per gli orari e la prova originale. [Collaudo 6A.1](Yuzic-Fase-6A.1-report-collaudo-coda.md)

**Notifica e MediaSession.** Il servizio Android espone Next quando la sua coda nativa ha un successore pronto. I comandi arrivano direttamente al motore. Per avviare la risoluzione di un riferimento ancora pendente dalla notifica servirebbe un comando nativo inoltrato al coordinatore. Anche se il motore riproduce un successore già proiettato con JavaScript sospeso, attivazione Bridge, reporting, nuova preparazione e lease dipendono ancora dal runtime.

**Richiesta al Codex Hub.** Per il tentativo del 28 novembre 18:57:58–18:58:50 CET, restituire i tempi di creazione, pronto e rilascio e la presenza dei campi di `selectedSource`. Bastano `sourceType`, `metadataOrigin` e le presenze di artista, titolo, versione e durata. Nel nuovo collaudo allineare gli orari Android e Hub e correlare creazione, pronto, primo GET 200/206, attivazione, retiring, ultimo report e DELETE. Usare riepiloghi privi di token, cookie, URL, percorsi e nomi dei peer.

## Verifiche automatiche

- Suite Jest completa con 437 suite e 3.683 test passati. Jest segnala ancora la chiusura forzata di un worker dopo i risultati, con codice di uscita 0. [Log Jest](../../build/fase-6a2-verifica.log)
- TypeScript, ESLint e `git diff --check` passati.
- Sono stati eseguiti tutti gli otto controlli di architettura. Restano tre segnalazioni preesistenti. `createEngineBackend.ts` scende da 437 a 427 righe conteggiate, oltre la soglia di 400. `resolveQueueFillProvider` e `mapPreviewTrack` risultano esportati solo ai test. Il controllo dei riferimenti diretti ai provider passa.
