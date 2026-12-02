# Yuzic Test 6A.1 — Collaudo Android di Discovery e Autoplay

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md). Originale locale conservato: [Yuzic-Fase-6A.1-report-collaudo-coda.md](../../build/Yuzic-Fase-6A.1-report-collaudo-coda.md).

**28 novembre 2026.** ADB ha verificato che il telefono eseguiva la build firmata con la correzione Artist Radio, SHA-256 `c5da8d46e05d04f68dd231fcf0f0c05f3fcc2d52d3bd8374f9ce68020903f1c6`. Gli orari sono quelli della diagnostica Android. L’avanzamento manuale e quello a fine brano sono stati verificati dall’utente. I log riportati qui sono estratti dalla schermata Diagnostica.

## Esibizionista — La coda si popola, la riproduzione resta sul seed

| Ora | Passaggio | Evidenza Android |
| --- | --- | --- |
| 18:55:47.262 | Selezione dalla ricerca | Annalisa, origine esterna, Autoplay esterno attivo. Nessuna copia di libreria riconciliata. |
| 18:55:49.019 | Discovery | Artist Radio ha restituito 7 candidati riconciliati in 1.669 ms. Similar Recordings Labs era disattivato. |
| 18:55:49.025 | Inserimento in coda | 6 candidati esterni dopo il ranking. `added=4 native=0 unresolved=4 external=4`. |
| 18:57:58.470 | Prefetch | Il client ha iniziato a preparare il primo successore esterno. |
| 18:58:49.856 | Verifica della sorgente | `bridge-source outcome=ambiguous preparationMs=32840`. Fra le due righe di log sono trascorsi circa 51,4 s. Il valore `preparationMs` registrato dal client è distinto da questo intervallo. |
| 18:58:49.857 | Chiusura del tentativo | `bridge-preparation outcome=failed attempts=1`. Nei log acquisiti per la selezione non compaiono una proiezione nel motore, un’attivazione o un secondo tentativo. |

**Successiva.** La coda visibile include sia le risorse già pronte sia i riferimenti musicali ancora da risolvere. Il comando `skipToNext` vede solo il prefisso pronto. Quando quel prefisso finisce sul brano corrente, esce senza chiedere al Bridge di preparare il primo riferimento e senza mostrare uno stato di attesa. Anche il tocco diretto sulla riga pendente è disabilitato. Il log `native=0 unresolved=4` spiega il comportamento osservato mentre i quattro consigli erano pendenti. [Comando di riproduzione](../../src/features/playback/usePlayingCommands.ts) · [Trasporto](../../src/features/playback/transportController.ts) · [Coda](../../src/features/player/components/Queue.tsx).

**Fine naturale.** Il prefetch è effettivamente partito. Il controllo di identità ha rifiutato la sorgente prima di aggiungerla al motore. Il log sintetico non indica quale indizio mancasse. Il codice può restituire `ambiguous` quando manca la sorgente, un titolo è privo di credito, i metadati ricavati dal filename non includono artista o titolo, oppure manca una durata necessaria al confronto. Serve vedere i campi sanitizzati del risultato reale per distinguere questi casi.

Il controllo periodico avvia il prefetch negli ultimi 55 s del brano e può provare il candidato successivo dopo un rifiuto solo quando riceve un nuovo campione nativo con `playing=true` per il brano corrente. In questo test si vede un solo tentativo. Dopo la fine del brano quel percorso non può più innescare il successore, a meno che la riproduzione corrente riparta. L’ordine temporale esatto fra fine del brano e rifiuto resta da confermare perché l’estratto non contiene un evento nativo di fine coda. Il Bridge ha invece confermato il reporting di ascolto del seed, fino a un campione da 135,233 s ascoltati. [Continuazione](../../src/features/external-streaming/bridgeContinuation.ts) · [Verifica della sorgente](../../src/features/external-streaming/bridgeSourceEvidence.ts).

## Flower In A Hurricane — Discovery si ferma prima di Artist Radio

| Ora | Passaggio | Evidenza Android |
| --- | --- | --- |
| 18:54:52 | Selezione | Justice, origine esterna. `recordingMbid=false artistMbid=false owned=false`. Artist Radio consentito, Similar Recordings Labs disattivato. |
| 18:54:53.699 | Primo tentativo | Il percorso Artist Radio esce con HTTP 503, zero riconciliati. Il ranking riceve zero locali e zero esterni. |
| 18:55:24.149 | Secondo tentativo | Le condizioni del seed restano identiche. |
| 18:55:24.426 | Esito dell’identità | `artist-identity outcome=missing-or-ambiguous`. Il provider restituisce zero candidati. |

Il primo 503 è stato osservato sul telefono. La riga `provider-result` attribuisce lo stato al percorso complessivo di Artist Radio, che include la risoluzione MusicBrainz. L’estratto non consente di attribuire quel 503 a una singola rotta. Il secondo tentativo si ferma sicuramente prima della radio. Senza un artist MBID, il client cerca un credito di registrazione con un solo artista e può poi accettare una ricerca per nome solo se restituisce un nome esatto univoco. La registrazione pubblica coinvolge più artisti e MusicBrainz distingue la versione singolo da quella album. Il filtro a credito singolo può quindi escludere il match di registrazione da cui ricavare l’artista. Il log raggruppa assenza e ambiguità, quindi non restituisce il numero dei match di nome né il dettaglio dei crediti effettivamente ricevuti. [Risoluzione dell’artista](../../src/providers/registry/recommendationSources.ts) · [Registrazioni e crediti MusicBrainz](https://musicbrainz.org/work/79f08373-7d3e-4fd6-aad0-55fe87380c9e).

Una prova pubblica separata ha chiamato Artist Radio con il MBID corroborato del duo Justice. Radio ha restituito HTTP 200, tre gruppi e 12 registrazioni. La richiesta dei metadati ha restituito HTTP 200 e 12 righe. Dieci hanno superato il controllo preliminare di credito singolo coerente e durata. Questo conferma che esiste una fonte utile una volta risolto il seed. Il conteggio precede il ranking di Yuzic e la verifica della riproducibilità. [Justice su MusicBrainz](https://musicbrainz.org/artist/860b2707-6153-4e3a-aa57-74d2b42c55b5) · [Artist Radio ListenBrainz](https://listenbrainz.readthedocs.io/en/latest/users/api/core.html#lb-radio).

## Correzioni da valutare con il coordinatore

1. **Successiva sui riferimenti pendenti.** Nel player locale, quando c’è già un successore pronto, mantenere lo skip nativo. Quando c’è solo un riferimento in attesa, il comando dovrebbe iniziare o riusare la risoluzione del primo successore e mostrare lo stato di preparazione. Un nuovo play o un cambio di uscita deve poter annullare l’azione. Il tocco della riga consigliata dovrebbe usare lo stesso percorso. Verificare doppio tap, pausa, rimozione del candidato e nuova selezione durante l’attesa.
2. **Recupero automatico a fine brano.** Rendere la finestra di preparazione coerente con le latenze e consentire una continuazione limitata quando il primo candidato fallisce a ridosso della fine. L’esaurimento naturale deve essere distinguibile da pausa o stop espliciti. Il recupero può rimanere in attesa per un intervallo definito solo per la stessa intenzione di ascolto. Aggiungere un test in cui il primo candidato viene rifiutato dopo l’ultimo campione in riproduzione. Il test già presente prova il secondo candidato con un campione successivo, quindi non copre il caso di fine coda.
3. **Risoluzione di un seed con featuring.** Distinguere il recording MBID, che richiede una versione affidabile, dall’artist MBID necessario alla radio. Se le registrazioni plausibili condividono lo stesso artista principale e il credito dei metadati è coerente, usare quel solo artista per i consigli, lasciando irrisolta la specifica versione. Conservare il rifiuto quando gli artisti principali divergono. Aggiungere fixture per featuring, versione singolo e album, artista omonimo e 503.
4. **Diagnostica più precisa.** Registrare rotta logica, esito delle richieste di identità e motivo specifico del rifiuto audio con valori controllati. Distinguere fonte temporaneamente indisponibile, artista irrisolto e risultati esauriti nell’interfaccia. Contare i campioni di fine coda e distinguere preparazione avviata, sorgente rifiutata, proiezione e attivazione.

**Dato da chiedere al Codex dell’hub.** Per il tentativo da 18:57:58 a 18:58:50, fuso Europe/Rome, verificare durata reale della preparazione e quali campi fossero presenti in `selectedSource`. Bastano `sourceType`, `metadataOrigin`, presenza di `sourceArtist`, `sourceTitle`, `sourceVersion`, `durationMs` e riscontro dello stop. Omettere token, URL audio, percorsi, cookie e nomi dei peer. Il report non identifica il titolo del candidato audio rifiutato.

**Perimetro.** Analisi del codice, hash dell’APK, diagnostica Android e due richieste pubbliche di sola lettura. La raccolta sul telefono è terminata quando l’utente ha annunciato che lo avrebbe scollegato. L’intervento produce solo questo report.
