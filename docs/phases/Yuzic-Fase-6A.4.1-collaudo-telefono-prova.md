# Yuzic Test 6A.4.1-W — Collaudo su Mi MIX 2S

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md). Originale locale conservato: [Yuzic-Fase-6A.4.1-collaudo-telefono-prova.md](../../build/Yuzic-Fase-6A.4.1-collaudo-telefono-prova.md).

Android 13. L’hash del pacchetto installato coincide con l’APK Test 6A.4.1 firmato, `9d8a4793220ecfb8ac95a34697e3fc7274f78faca66f41bb6f269f24e2c91239`. Gli orari sono CET del 30 novembre 2026.

## Coda inizialmente vuota

- Alle 21:26:51.615 il Bridge aveva preparato «Esibizionista» in 29,413 s. Yuzic ha valutato la sorgente compatibile e Android ha riprodotto il brano fino a 207.026 ms.
- Autoplay generale risultava acceso. `externalAutoplay=false` e `listenersLabs=false` facevano saltare Artist Radio e le raccomandazioni ListenBrainz. Il seed era esterno, senza copia di libreria o MBID nei metadati iniziali. Il filtro ha ricevuto zero candidati. La coda mostrava «Could not resolve this song identity» anche se le sorgenti esterne erano state saltate per configurazione.
- Il Bridge ha riconosciuto i progressi del brano corrente, la cronologia SoulSync e l’idoneità allo scrobble in modalità `server`. La consegna ListenBrainz non è stata verificata in questo giro.
- Ho attivato «External autoplay (experimental)» sul telefono di prova e verificato che l’interruttore risultasse acceso. La schermata ListenBrainz mostrava un account connesso. La prova iniziale non dimostra un errore dell’endpoint di lookup perché i provider erano stati saltati.

[Schermata della coda inizialmente vuota](../../build/fase-6a4.1-telefono-prova-coda.png) · [Diagnostica filtrata](../../build/fase-6a4.1-telefono-prova-diagnostica.log) · [Sessione Android](../../build/fase-6a4.1-telefono-prova-player.log)

## Segnalazioni UI

- **Fallback del deep link di Ricerca.** Il tentativo ADB su `yuzic-test:///search` ha aperto una schermata con intestazione tecnica «+not-found», due controlli indietro e «Not found». Anche l’apertura con il percorso dei gruppi interni non ha raggiunto Ricerca. Il deep link radice seguito da un tap sulla scheda Search ha aperto correttamente la schermata. Questo riscontro riguarda l’apertura tramite collegamento ADB. [Screenshot](../../build/fase-6a4.1-telefono-prova-not-found.png)
- **Copertine dei suggerimenti.** L’utente segnala che le righe consigliate appaiono senza copertina dopo il popolamento. Il riscontro visivo dopo l’handoff è documentato sotto.


## Esibizionista dopo l’attivazione dell’Autoplay esterno

Avviata la riga «Esibizionista — Annalisa» da Ricerca con un tap alle 21:35:21.143. Android ha mostrato «Esibizionista — Unknown Artist» per un precedente tap sull’omonimo risultato senza crediti. Quella riproduzione è esclusa dai risultati della prova. La sessione corretta di Annalisa è comparsa a posizione zero alle 21:35:50.959. La coda si è popolata con «Formica», «Treno in corsa», «Bella storia» e «Amica». La risoluzione di questo seed è avvenuta in cache.

| Azione | Passaggio osservato da Android | Evidenza |
| --- | --- | --- |
| Successiva alle 21:36:12.124 | Esibizionista → Formica | Alle 21:36:12.849 il motore riportava «Formica» a 0 ms e la posizione è poi avanzata. |
| Tap sulla riga alle 21:36:45.920 | Formica → Treno in corsa | Alle 21:36:47.298 il motore riportava «Treno in corsa» a 0 ms e la posizione è poi avanzata. |
| Fine del brano a schermo spento | Treno in corsa → Bella storia | Seek reale a 197.910 ms alle 21:37:24.614. Schermo spento dalle 21:37:30.572. Alle 21:37:43.956 si osservavano gli ultimi secondi del brano e alle 21:37:47.098 «Bella storia» era già a 1.353 ms. Display confermato OFF durante l’intervallo. |

Sono tre transizioni nella stessa sessione di ascolto. Soltanto la terza è avvenuta a schermo spento. I campioni di Android confermano il cambio di traccia e l’avanzamento. La prova non include una verifica acustica. Ho messo in pausa «Bella storia» dopo il riscontro.

Le copertine mancanti sono riprodotte su tutte le righe consigliate. «Formica» e «Treno in corsa» hanno mantenuto le iniziali anche dopo l’handoff. Il mapper delle raccomandazioni esterne costruisce sia la copertina del brano sia quella dell’album con `missingCover(artistCoverSubject(...))`. Il player conserva quel riferimento quando promuove la risorsa. Per questo percorso manca un riferimento a una copertina dell’album già durante la preparazione, e la UI ricade sulle iniziali quando la risoluzione disponibile non trova un’immagine. [Mapper delle raccomandazioni](../../src/features/recommendations/useRecommendationCandidates.ts#L26) · [Coda popolata](../../build/fase-6a4.1-telefono-prova-coda-ripetizione.png) · [Formica in riproduzione](../../build/fase-6a4.1-telefono-prova-coda-formica.png) · [Sessione Android](../../build/fase-6a4.1-telefono-prova-player-ripetizione.log)


### Evidenze Bridge e limite osservato a schermo spento

I tre successori hanno dato `compatible`, sono entrati nella coda nativa e hanno raggiunto `native-playback`. Per «Formica» e «Treno in corsa» la conferma Bridge di attivazione è arrivata rispettivamente circa 58 ms e 82 ms dopo il primo campione nativo avanzante. Per «Bella storia» il motore avanzava alle 21:37:45.027 e Yuzic ha registrato `bridge-activation=activated` alle 21:38:22.412, circa 37,4 s dopo e successivamente allo sblocco. Un passaggio a schermo spento è verificato. L’inizio della preparazione seguente e la conferma HTTP mentre il dispositivo resta a schermo spento richiedono un giro dedicato. Il log client non stabilisce se il ritardo sia nella consegna HTTP del Bridge oppure nella ripresa della richiesta o del callback Android. Per distinguerlo, l’Hub può incrociare il POST `activate` del successore «Bella storia» con questa finestra oraria e confrontare arrivo e risposta.

[Proiezione, riproduzione e attivazione](../../build/fase-6a4.1-telefono-prova-diagnostica-ripetizione.log) · [Avvio e identità](../../build/fase-6a4.1-telefono-prova-diagnostica-inizio.log)


Nel giro riuscito, `identity-resolver source=cache recording=true artist=true` è comparso alle 21:35:48.359. Artist Radio ha restituito sette risultati riconciliati in 2,636 s. La coda ha ricevuto quattro candidati alle 21:35:50.999, il primo prefetch è partito 223 ms dopo e la sorgente è stata pronta in 18,185 s. I successori successivi erano pronti in 20,254 s e 16,942 s. La prova dimostra l’uso della cache delle identità e delle raccomandazioni Artist Radio. Il lookup autenticato è una chiamata distinta e richiede un token dell’account. [API ListenBrainz Metadata](https://listenbrainz.readthedocs.io/en/latest/users/api/metadata.html#get-1-metadata-lookup/)


## Flower In A Hurricane — Justice

La ricerca mostra il brano base e le varianti con featuring come righe distinguibili. Per il brano base, tap alle 21:40:54.015, il Bridge ha restituito ready alle 21:41:14.420 dopo 20,035 s. Il validatore ha registrato `incompatible / title-mismatch` su `sourceResult` con titolo e crediti di provenienza `musicCatalog`. Android ha mantenuto «Bella storia» in pausa. Nessun avvio o progresso di «Flower In A Hurricane» è stato osservato sul client e Discovery non è partita per quel seed. Il caso è ora riproducibile nel Play diretto prima della coda. Per il confronto lato Hub, cercare il POST verso le 21:40:54.385 e il ready delle 21:41:14.420. Servono titolo richiesto, titolo effettivo e provenienza dei campi, senza credenziali o URL. [Diagnostica](../../build/fase-6a4.1-telefono-prova-flower-diagnostica.log) · [Sessione Android](../../build/fase-6a4.1-telefono-prova-flower.log)


## La Dernière Chanson (Due Vite) — Marco Mengoni

Ho scelto la riga solista dalla ricerca. La collaborazione «[con Julien Lieb]» era mostrata su una riga separata. Il Bridge ha raggiunto ready alle 21:43:17.067 dopo 18,161 s e Yuzic ha registrato un verdetto `compatible`. Android ha mostrato la traccia a posizione zero alle 21:43:19.142 e ha raggiunto 5.417 ms alle 21:43:25.616. Il giudizio descrive la compatibilità e l’identità audio resta `unverified`.

**Identity Lookup verificato anche senza cache.** I metadati iniziali non contenevano MBID. MusicBrainz risultava temporaneamente indisponibile alle 21:43:18.350. Alle 21:43:18.862 il resolver riportava `source=listenbrainz recording=true artist=true`. Artist Radio ha poi restituito nove proposte riconciliate e quattro sono entrate nella coda. Sul dispositivo la funzione è quindi operativa con l’account configurato. La mia modifica alla configurazione del test ha riguardato solo il toggle di Autoplay esterno.

Dopo la pausa, il prefetch già avviato del primo suggerimento ha restituito un `title-mismatch` alle 21:43:35.216. Il tentativo ha consumato un posto del budget automatico e la risorsa è stata rilasciata come `released-unused` alle 21:43:35.431. Nessuna proiezione o cronologia client per quella preparazione. Il test è terminato con il brano corrente in pausa e lascia da verificare il proseguimento della medesima coda dopo questo particolare rifiuto. [Play, MusicBrainz e fallback](../../build/fase-6a4.1-telefono-prova-marco-origine.log) · [Candidati e rilascio del primo scarto](../../build/fase-6a4.1-telefono-prova-marco-diagnostica.log)
