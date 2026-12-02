# Yuzic Test 6A · Universal Autoplay sperimentale

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md). Originale locale conservato: [Yuzic-Fase-6A-report-coordinatore.md](../../build/Yuzic-Fase-6A-report-coordinatore.md).

## Punto di coordinamento

Il collaudo ha usato l'APK 6A con SHA-256 `b7dcaa667b213e6ef62eca8fb7af300eb06787f43d5e640b07b8b2ee1af2053d`. ADB ha verificato che è lo stesso pacchetto installato. Il documento Hub ricevuto dopo la prova descrive l'immagine Bridge `sha256:0f578a9670260548e0daaf1122147fd583cb660b2bde8d833068d26443dc0226` e riporta 12 test con SoulSync simulato. È una revisione successiva a quella usata per compilare l'APK. Le modifiche di allineamento sono nel working tree. La richiesta è di fermare le build in attesa del coordinatore.

## Evidenza del problema

| Prova del 28 novembre 2026 | Evidenza |
| --- | --- |
| 5A intorno alle 17:11 CET | “Esibizionista” avviata dalla ricerca. Android ha riportato `PLAYING` a 105,1 secondi. La coda mostrava il brano iniziale con Autoplay attivo. [Screenshot 5A](../../build/Yuzic-Fase-5A-coda-Esibizionista.png) |
| 6A intorno alle 17:16 CET | “Esibizionista” in `PLAYING` a 43,6 secondi. Toggle generale attivo, un solo elemento in coda. Il proprietario ha ripetuto la prova sperimentale e ha segnalato lo stesso esito. [Screenshot 6A](../../build/Yuzic-Fase-6A-coda-Android.png) |
| Provider pubblico, prova separata | MusicBrainz ha restituito HTTP 503 per una richiesta dalla macchina di sviluppo. Il test non identifica la risposta ricevuta dal telefono. |

L'APK prima cerca candidati musicali, poi mostra i riferimenti irrisolti e solo in seguito prepara l'audio sul Bridge. Lo screenshot documenta l'assenza di righe future. Da solo non stabilisce che una richiesta di prefetch sia partita o che abbia fallito. Nel percorso installato un seed esterno senza copia di libreria aveva bisogno di un recording MBID risolvibile e del consenso alla sorgente Labs per ottenere candidati esterni. Il fallback Artist Radio era ancora assente. Le cause specifiche del tentativo Android restano da isolare con la diagnostica dell'app e con la traccia temporale dell'hub.

## Allineamento nel sorgente, successivo all'APK

- Il client conserva `retiring`, `sourceArtist`, `sourceTitle`, `sourceVersion` e `metadataOrigin`. Artista, versione e durata compatibili restano indizi dal nome del file. Un conflitto o l'assenza di evidenza sufficiente impediscono l'avanzamento esterno.
- Dopo la promozione il client attende il distacco nativo, l'ultimo progresso accettato e il rilascio del precedente slot prima di preparare un altro successore. Il nuovo Bridge conserva la risorsa in `retiring` per Range e ultimo progresso. Una terza promozione potrebbe liberare forzatamente quello slot, quindi il client aspetta la conferma del rilascio.
- L'autoplay sperimentale può ottenere candidati da Artist Radio quando il recording MBID manca ma è disponibile o corroborato l'MBID dell'artista. Usa candidati con durata, crediti e versione compatibili. L'opt-in a Similar Recordings Labs resta separato. [ListenBrainz Artist Radio](https://listenbrainz.readthedocs.io/en/latest/users/api/core.html#lb-radio) · [ListenBrainz Popularity](https://listenbrainz.readthedocs.io/en/latest/users/api/popularity.html).
- Dopo queste modifiche è stato eseguito `git diff --check`. I risultati di suite e collaudo sotto si riferiscono alla build precedente. L'allineamento richiede ancora validazione e un APK appena il coordinatore riapre la prova.

## Architettura dell'APK installato

- Client aggiornato dal documento completo del Codex Hub. L'avvio manuale mantiene `onAudio`. Il successore sperimentale usa `explicit`, conserva `selectionId` e `selectedSource`, attende evidenza nativa di avanzamento prima di `activate` e usa le rotte `lease`. La richiesta di creazione usa una nuova chiave per ogni preparazione e la stessa chiave per i retry. Una sessione scaduta o scomparsa rientra nell'avanzamento limitato verso il candidato seguente.
- La coda vive in `PlaybackSession`. Il prefisso contiene risorse risolte, il suffisso contiene riferimenti musicali irrisolti con occorrenza distinta. Gli elementi in attesa sono visibili, riordinabili fra loro e rimovibili. Il motore riceve soltanto le risorse risolte. La modalità sperimentale resta disabilitata in modo predefinito.
- Il coordinatore conserva il seed, mantiene un pool di 16 e mira a quattro elementi futuri. Tra i batch usa lo storico recente, deduplica e limita le query con cooldown e arresto dopo due batch vuoti. Preferisce la libreria. Il seed esterno può utilizzare un lookup MusicBrainz esatto, limitato e annullabile. Una corrispondenza ambigua o una risposta incompleta resta senza MBID. La verifica pubblica di Artist Radio ha restituito HTTP 200 e righe con recording MBID, artista e conteggi. Un adapter per il fallback richiede ancora arricchimento e filtro delle versioni. [MusicBrainz](https://musicbrainz.org/doc/MusicBrainz_API/Search#Recording) · [ListenBrainz](https://listenbrainz.readthedocs.io/en/latest/users/api/core.html#lb-radio).
- La continuazione mantiene un solo successore e usa un margine iniziale di 55 secondi. Occorrenza logica, tentativo, ID del media nativo, sessione e selezione sono distinti. Il diagramma e le transizioni aggiornate sono in [Universal Autoplay](../universal-autoplay.md). La patch del motore aggiunge ID e stato playing al campione nativo su Android e iOS e impedisce il crossfade con una risorsa temporanea. La protezione di snapshot e cache della 5A rimane nella stessa patch versionata.

## Reporting e confini

La cronologia SoulSync resta disponibile in tutte le modalità. Sul percorso manuale, il valore corrente dell'impostazione definisce se SoulSync debba inviare now-playing e scrobble a ListenBrainz. In modalità Direct, Yuzic conserva la cronologia SoulSync; il direct esterno attende un'identità audio corroborata. L'autoplay sperimentale invia solo la cronologia per sorgenti compatibili ma non corroborate. Un aggiornamento successivo applica l'impostazione corrente e una promozione già avvenuta rimane acquisita. L'identità dichiarata nel catalogo non viene attribuita ai byte restituiti dal Bridge.

Durante la preparazione e il buffering il reporter rimane inattivo. Un successore esplicito riceve progressi solo dopo la promozione. Il distacco nativo precede il rilascio. Avanzamento, tempo ascoltato, posizione e durata restano separati.

## Verifiche dell'APK installato

- Suite completa, 434 suite e 3.644 test passati con codice 0. Test dedicati a retry, lease, modalità, candidato tardivo, attivazione, identity gate e progressi con ID obsoleto. TypeScript, lint e controllo whitespace passati.
- Gate strutturali. Restano i tre rilievi preesistenti. `createEngineBackend.ts` è sceso da 451 a 437 righe significative. `resolveQueueFillProvider` e `mapPreviewTrack` mantengono l'uso limitato ai test.
- 10 test JVM Android passati. Nove coprono i codec di ripresa e uno verifica che il crossfade si disattivi in entrambe le direzioni quando una traccia è temporanea.
- Il motore iOS è coperto dalla patch applicabile. Compilazione e prova su hardware Apple restano da confermare.
- Il giro completo produce ancora un avviso di Jest per un worker che tarda a terminare. Il percorso con `--detectOpenHandles` è stato usato per le verifiche mirate senza cambiare il runner.

## Dipendenze per abilitare l'uso regolare

- Concordare una singola prova con stesso APK e stessa immagine Bridge, annotando seed, ora locale, stato del toggle generale, stato dell'autoplay esterno, uso Labs e disponibilità in libreria. Raccogliere il numero dei candidati prima della preparazione e, se parte, la sequenza `create → ready → GET audio → activate → retiring → ultimo playback → DELETE`, senza token, cookie o URL audio.
- Il documento Hub riporta la disponibilità dei metadati euristici e dello slot `retiring`. La prova sul telefono deve stabilire quanti risultati reali sono compatibili e se le vecchie Range e l'ultimo playback terminano prima del rilascio. Titolo e artista compatibili non dimostrano l'identità della registrazione.
- Occorrenze di repeat nativo, ricostruzione del reporter con service sopravvissuto, native skip/Android Auto e affidabilità delle attivazioni con JS sospeso richiedono altro lavoro. Con un successore risolto il motore può avanzare alla sua risorsa, ma attivazione, lease e riempimento successivo dipendono ancora dalla disponibilità di JS.
- Nessuna misura di continuità udibile può essere dedotta dal solo stato `playing`. Il client registra durate di POST→ready e ready→proiezione, senza URL o credenziali. La latenza osservata in precedenza sul Bridge per “Stronger” era 23,1 secondi. I tempi del nuovo percorso e il gap tra tracce sono da misurare sul telefono in coordinamento con l'hub.

## Artefatti

- [APK 6A firmato installato](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A-arm64.apk). SHA-256 `b7dcaa667b213e6ef62eca8fb7af300eb06787f43d5e640b07b8b2ee1af2053d`.
- [Archivio verificato della stessa build, 130 file](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A-incrementale.zip). SHA-256 `da5514852d2e274fa441da04d277a072e3a7838c3eac931f7deed3cc69e3f1be`. L'archivio precede l'allineamento al nuovo contratto.
