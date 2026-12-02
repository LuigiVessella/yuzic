# Yuzic — Music First Provider Responsibility Audit

> Stato documentale: studio o snapshot storico; pianificazione e stato di allora superati. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md).

**Stato:** audit in sola lettura del checkout corrente. Nessuna modifica applicativa, delle preferenze, dei consensi o dei servizi; nessun commit, push o release.

## 1. Sintesi esecutiva

**[CODE]** Yuzic non ha un unico “provider musicale”. Il server attivo possiede la libreria e resta il percorso ordinario di riproduzione; le integrazioni opzionali aggiungono ricerca, identità, copertine, raccomandazioni, testi o reporting. AudioMuse e SoulSync Bridge sono servizi configurati dall’utente, non cataloghi pubblici equivalenti a Deezer.

**[CODE]** La separazione principale è buona: `ApiAdapter` per i server, `IntegrationProvider`/capability broker per alcune integrazioni keyless, registry di usi per i consensi e un resolver condiviso per le copertine. Non è però ancora un solo confine eseguibile. La ricerca passa dal broker, il browsing esterno da un secondo registry, e alcuni lookup avviati da raccomandazioni chiamano direttamente MusicBrainz o ListenBrainz senza passare dalla policy degli usi.

**[CODE] P1 — informativa/consenso:** il lookup d’identità nelle raccomandazioni può inviare titolo e artista a MusicBrainz anche con `musicbrainz.search` spento. La lookup di copertina per una registrazione invia il recording MBID a ListenBrainz pubblico quando è attiva solo la copertura CAA. La UI non descrive questi due percorsi con precisione sufficiente.

**[CODE] P1 — artwork:** il mapper MusicBrainz assegna direttamente una cover CAA a ogni album con MBID, senza aver verificato che CAA abbia una copertina. Il resolver considera quella cover “propria” e non tenta i backup. Un 404 può quindi finire nel placeholder invece di passare a Deezer.

**[CODE] P2 — recovery:** errori temporanei del lookup artwork hanno un backoff di cinque minuti, ma non programmano una nuova richiesta quando scade. Una superficie già montata può restare sul placeholder finché non cambia contesto o viene rimontata.

**[DEVICE, evidenza storica]** Una prova precedente ha mostrato “A Te” di Jovanotti cercato fuori libreria, riprodotto tramite SoulSync, con artwork in Queue, mini player e player completo. Non ha verificato una raccomandazione Artist Radio reale, l’attribuzione del risultato a un provider, una seconda traccia esterna accodata, l’artwork della notifica Android o l’accettazione di uno scrobble. Riferimento: [recheck Android 6A.6.1](../phases/Yuzic-Fase-6A.6.1-android-recheck.md).

## 2. Perimetro e baseline

- **[CODE]** Branch corrente: `feature/soulsync-streaming`; worktree già sporco con 170 voci prima di questo report. Tutte le modifiche preesistenti sono state lasciate intatte.
- **[CODE]** La sola modifica di questo audit è questo documento. Nessun test o controllo build è stato eseguito: non è stato modificato codice.
- **[CODE]** Il report descrive il codice del checkout letto durante l’audit; non usa `project-state.json` come prova dello stato corrente.
- **[DEVICE]** Le prove del telefono citate sono quelle già registrate nel report 6A.6.1; il dispositivo e i servizi non sono stati interrogati di nuovo in questo audit.
- **[DOC]** Regole di prodotto e contratti di riferimento: [architecture.md](../architecture.md), [integrations.md](../integrations.md) e [Music-First-Implementation-Sequence.md](../archive/2026-12-02/Music-First-Implementation-Sequence.md).

## 3. Scala delle evidenze

| Etichetta | Significato |
|---|---|
| **[CODE]** | Percorso verificato nel sorgente del checkout corrente. |
| **[DOC]** | Dichiarazione presente nella documentazione del progetto; non equivale a prova runtime. |
| **[DEVICE]** | Osservazione realmente fatta sul telefono, con il limite indicato. |
| **[INFERENZA]** | Conseguenza del codice o di un contratto non posseduto dal checkout; non verificata sul servizio. |
| **[PROPOSTA]** | Intervento suggerito, non autorizzato né implementato. |

## 4. Modello di responsabilità

| Responsabile | Autorità e ruolo effettivo | Limite da non oltrepassare |
|---|---|---|
| Server attivo: Navidrome/Subsonic, Jellyfin, Emby, Plex o file locali | **[CODE]** Fonte della libreria, dei relativi ID nativi, dei file/stream e delle API di playback. Implementazioni sotto `src/providers/server/`, unificate da `ApiAdapter`. | Un ID di catalogo esterno non è un ID del server; non va inviato al server come se lo fosse. |
| MusicBrainz, pubblico o indirizzo self-hosted | **[CODE]** Catalogo canonico e origine di artist/release/recording MBID. Client pubblico condiviso, rate limit minimo 1.100 ms e cooldown su 503; un indirizzo personale sostituisce quello pubblico per il client scelto. | Un MBID identifica un’opera/catalogo, non prova quale audio abbia selezionato SoulSync. |
| ListenBrainz pubblico/Labs | **[CODE]** Grafi di artisti, Artist Radio, Similar Recordings e metadata di release per collegare un recording a CAA. I percorsi pubblici non richiedono il token account. | Non confondere endpoint pubblici con il lookup identità autenticato o con lo scrobbling. |
| Account ListenBrainz | **[CODE]** Mix personalizzati, lookup identità autenticato dopo opt-in e scrobbling diretto quando la route lo sceglie. Token conservato separatamente da Redux. | Connessione/account non equivale al consenso metadata o al consenso scrobble. |
| Cover Art Archive (CAA) | **[CODE]** Copertine per MBID di release o release-group; è un servizio immagini/lookup, non un catalogo di brani. | Release e release-group non sono intercambiabili. |
| Deezer | **[CODE]** Ricerca pubblica, pagine album/artista, copertine, chart/top tracks, artisti correlati e sample di 30 secondi. Nessun OAuth nel percorso app verificato. | La preview non è il brano completo; il servizio non fornisce lo stream full-length usato dal Bridge. |
| Last.fm | **[CODE]** Biografia/tag e artisti simili attraverso API pubblica con chiave applicativa inclusa nel build; le relative righe vengono nascoste quando la chiave manca. | L’app non implementa scrobbling diretto Last.fm; l’eventuale inoltro può appartenere al server dell’utente. |
| AudioMuse-AI | **[CODE]** Similarità acustica self-hosted basata sugli ID nativi del server attivo; la risposta è riconciliata alla libreria. Token e indirizzo appartengono alla configurazione del servizio. | Non è un’identità canonica esterna né una sorgente di stream da riprodurre. |
| LRCLIB | **[CODE]** Testi quando il server non ne ha; ricerca per titolo/artista, senza account. | Non fornisce immagini o audio. |
| Radio Browser | **[CODE]** Logo stazioni, prima per URL stream e poi per nome esatto; servizio pubblico. | Non risolve copertine di album o artisti. |
| SoulSync Bridge | **[CODE]** Hub esterno configurato dall’utente: riceve metadati descrittivi per preparare audio e restituisce una risorsa stream. Token Bearer; URL configurato deve essere HTTPS. | Il Bridge dichiara la sorgente selezionata come `unverified`; non certifica MBID/ISRC né l’identità dell’audio con una prova canonica. |
| Downloader (Lidarr, slskd, Soulseek, altri supportati) | **[CODE/DOC]** Percorso separato di acquisizione/importazione, non fonte di discovery o autorità d’identità. | Una ricerca o richiesta accettata non significa che il file sia stato importato nella libreria. |

## 5. Registry, capability broker e doppio percorso

- **[CODE]** `src/providers/registry/sources.ts` dichiara gli usi opzionali (`artwork`, `search`, `songRadio`, `homeShelves`, ecc.), il loro ordine e le chiavi informative. `settingsSources.uses` è per-uso, assente = off; `stopUsingSource` rimuove gli usi dichiarati di una sorgente.
- **[CODE]** `src/providers/contracts/Capabilities.ts` e `capabilityBroker.ts` offrono capability concrete, attualmente soprattutto `catalogue.search`, `catalogue.album`, `catalogue.song` ed `artist.enrich`. L’enumerazione non deve fare richieste di rete.
- **[CODE]** Il server non è un integration provider del broker: usa l’adapter obbligatorio per il server attivo. AudioMuse e il Bridge restano feature/service con i loro contratti, non vengono forzati nel catalogo keyless.
- **[CODE]** La ricerca usa `providers/registry/keyless.ts` + broker. La risoluzione e apertura di artisti/album esterni usa anche `features/sources/registry.ts`, che dichiara nuovamente Deezer/MusicBrainz e fa lookup/candidati propri. Le due registrazioni non sono perfettamente ridondanti (capability diverse), ma si sovrappongono su ricerca e risoluzione; policy, risultati parziali e gestione errori possono divergere.
- **[CODE]** `ExternalResolutionProvider.tsx` converte gli errori di ogni sorgente in array vuoto. Se tutte le richieste falliscono, il messaggio risultante dice che l’album/artista “non è stato trovato”, senza distinguere un 503 o una rete assente. È meno affidabile della Search, che mantiene lo stato e il retry per sorgente.

## 6. Ricerca e navigazione esterna

- **[CODE]** `searchLegs.ts` pianifica tre gambe distinte: indice locale, server attivo, cataloghi esterni. Se il server non è raggiungibile, lo scope libreria ricade sull’indice locale; l’indisponibilità del server non spegne i cataloghi pubblici quando il dispositivo è online.
- **[CODE]** `searchPolicy.ts` interroga i provider abilitati e pubblica ogni risposta indipendentemente. Deezer e MusicBrainz sono le due sorgenti di catalogo attuali; per una query con un solo provider in errore, i risultati dell’altro restano visibili. Una Search MusicBrainz che richiede più tipi di entità può però perdere l’intera risposta MB se una delle sue richieste interne rifiuta la `Promise.all`.
- **[CODE]** Playlist sono ricercate dall’indice locale; non sono un tipo di risultato esterno. Le selezioni esterne sono brani, album e artisti.
- **[CODE]** Deezer può restituire brani con `contentKind: preview` e URL sample. La riga Search offre azione Play via Bridge e menu con Preview/Want/Get; preview e riproduzione full-track sono percorsi separati.
- **[CODE]** `SearchResult` conserva `externalSource`, ma le righe `SongResult`/`ResultRow` non lo mostrano. **[DEVICE]** Nella prova precedente l’origine provider delle singole righe non è stata registrata né risultava esposta visivamente.
- **[DEVICE]** Il menu esterno provato non offriva “Add to queue” separato. “A Te” è apparso come elemento corrente, ma la prova non mostra l’accodamento di una seconda traccia esterna.

## 7. Identità musicale e raccomandazioni

- **[CODE]** ListenBrainz Similar Recordings (`labs.api.listenbrainz.org/similar-recordings/json`) riceve il recording MBID seed; client con cache in memoria di 24 ore, intervallo di circa 1.050 ms, backoff 429 e categorie diagnostiche. I candidati sono identificati da recording MBID e non contengono audio.
- **[CODE]** Artist Radio riceve un artist MBID, poi chiede metadata batch dei recording candidati. Filtra recording/artist MBID, credito artista singolo, titolo/versione, durata e contenuti parlati/mix. `recordingReleaseArtwork` mantiene separati `release.mbid`, `release_group_mbid` e `caa_release_mbid`; se CAA conferma un front cover usa il CAA release MBID e `caa_id`.
- **[CODE]** `resolveMusicIdentity` usa nell’ordine ID esistenti, cache persistente/memoria MMKV di 30 giorni, MusicBrainz `searchRecordingCredit`, poi ListenBrainz metadata autenticato solo se account e `metadataLookupEnabled` sono attivi. Un 503/429 non viene scritto come risultato negativo persistente.
- **[CODE]** Il mapping di un candidato conserva l’identità del recording, quella dell’artista e quella della release separatamente. La risorsa audio Bridge viene creata solo al playback e non eredita MBID come prova della sorgente audio.
- **[CODE]** `rankRecommendations` deduplica con identità corroborata, fonde i voti provider con peso limitato, applica il listener model locale e limita la concentrazione per artista. I candidati esterni non diventano automaticamente riproducibili: si prova prima una corrispondenza nella libreria, poi il Bridge se consentito/configurato.
- **[CODE]** Limite del resolver: se una canzone ha solo recording MBID **o** solo artist MBID, `resolveMusicIdentity` ritorna presto il valore parziale e non cerca il campo mancante. Anche un risultato parziale già cache-ato può impedire il completamento dell’altro identificatore. Questo può lasciare incompleto Artist Radio o Similar Recordings senza falsificare l’audio; non è un problema di 503.
- **[CODE]** L’esistenza di un ID o la cache possono evitare nuove richieste anche quando il relativo uso viene successivamente disattivato. Il cache è metadato locale, non una nuova trasmissione; la politica di cancellazione dei risultati già ottenuti non è esplicitata.

## 8. Artwork: autorità, dipendenze, cache e rendering

Il percorso comune è: cover propria dell’entità → copia libreria corrispondente → backup abilitati in ordine → placeholder. `useResolvedCover` e `MediaImage` condividono `coverResolution`; Queue/player non devono avviare un resolver parallelo.

| Passo | Comportamento verificato |
|---|---|
| Identità del soggetto | **[CODE]** `CoverSubject` distingue artist, album, recording e stazione. Gli album esatti portano MBID e tipo (`release`/`release-group`); il recording non viene confuso con la release. |
| Copia locale | **[CODE]** Prova prima la copia della libreria, per MBID o matching nome/titolo; per album “exact” richiede MBID e tipo identici. |
| CAA backup | **[CODE]** Un album prova listing CAA per tipo dichiarato e, quando non esatto, l’altro tipo. `404`/`400` significa “nessuna cover per questo ID/tipo”; altri errori sono transitori. |
| CAA da recording | **[CODE]** Se è attivo il backup CAA, `lookupRecordingArtwork` invia il recording MBID al metadata endpoint pubblico ListenBrainz (`/metadata/recording/?recording_mbids=…&inc=release`), poi risolve `caa_release_mbid`/`caa_id`. È una dipendenza provider distinta dal lookup autenticato. |
| Deezer backup | **[CODE]** Query per lead artist e album; accetta solo titolo e lead artist normalizzati corrispondenti. Il match per nome può comunque non distinguere edizioni diverse con stesso titolo/credit. |
| Cache | **[CODE]** Risposta positiva MMKV per 30 giorni, miss definitivo per 7 giorni; errore non è miss persistente, ma mette un backoff volatile di 5 minuti. Risposte positive sono riutilizzabili anche offline. |
| Immagini | **[CODE]** TurboImage usa cache persistente con chiavi stabili; URL che falliscono sono ricordati in memoria per 30 secondi. Il placeholder distinguе assenza e caricamento. |

**[CODE] Problema verificato:** `musicbrainz/mapAlbum.ts` costruisce direttamente `{ kind: 'coverartarchive', mbid: releaseGroupId }` per qualsiasi release-group con ID. `resolveCoverNow` restituisce ogni cover non `none` come propria, senza CAA listing né fallback; se l’URL CAA manca/404, l’immagine fallisce e non passa a Deezer. Questo percorso usa CAA anche senza `coverartarchive.artwork` abilitato. Può essere intenzionale per una cover intrinseca di un risultato MusicBrainz, ma non rispetta una lettura universale del toggle “Artwork” e lascia un 404 non recuperabile dagli altri backup.

**[CODE] Problema di recovery:** il catch del resolver registra l’ora del fallimento ma non notifica i subscriber né installa un timer per ripetere la richiesta. L’expiry del backoff da solo non riattiva `requestCoverBackup` sulla stessa cover montata. Il test esistente invoca esplicitamente di nuovo il resolver dopo sei minuti; non prova il recupero autonomo della schermata.

**[DEVICE]** In ricerca Jovanotti sono state viste immagini arrivare dopo qualche secondo. Non è stata registrata la provenienza di ogni riga e non dimostra che CAA, anziché Deezer o cache immagini, abbia prodotto quel ritardo.

## 9. Audio esterno, Bridge e identità della sorgente

- **[CODE]** `prepareBridgeRecording` invia al Bridge titolo, artista, album opzionale, durata, occurrence ID, activation mode e `listenBrainzMode`. Non invia recording MBID, release MBID o artwork.
- **[CODE]** La risposta porta `selectedSource` con provenienza dei campi e `identityStatus: unverified`. `bridgeSourceEvidence` confronta titolo/credit/versione/durata: `compatible` significa corrispondenza testuale e temporale, non verifica MBID/ISRC.
- **[CODE]** La risorsa risultante conserva artwork e descrizione del candidato ma azzera gli ID esterni e il vecchio stream ID; audio URL, occurrence e session Bridge sono identità separate. Nessuna copertina viene aggiornata ricreando la risorsa audio.
- **[CODE]** I `ContentKind` di `externalStream` e `preview` non sono scrobbleable nel coordinatore Yuzic. Il Bridge riceve comunque `listenBrainzMode` all’avvio e progressi; l’effetto reale di ciascuna modalità sul reporting del servizio non è verificabile dal client.
- **[DOC]** `integrations.md` descrive i successori automatici non verificati come history-only. **[CODE]** `prepareSuccessor` può però impostare `listenBrainzMode: direct` quando la route utente è direct; solo la modalità `server` sembra esplicitamente abilitare submission Bridge secondo il contratto documentato. Non è prova che un listen sia stato inviato: il comportamento Hub va confermato sul suo contratto/log, fuori da questo audit.
- **[DEVICE]** “A Te” è partito da SoulSync e ha mostrato copertina e metadati in Queue, mini player e player. Era in pausa intorno a 2:30/4:23; route di reporting e accettazione ListenBrainz non verificate.

## 10. Scrobbling e listener model

- **[CODE]** Yuzic mantiene un ListenerModel locale derivato dagli eventi di ascolto; il modello non è un endpoint di provider e non implica invio della cronologia.
- **[CODE]** `settingsScrobbling` sceglie per destinazione/server fra disabled, through-server e direct (ListenBrainz). Server e direct non si sommano per la stessa destinazione. Direct ListenBrainz invia artista, traccia, release opzionale, timestamp e dati durata/ascolto.
- **[CODE/DOC]** Il percorso through-server dipende dal protocollo: Subsonic `scrobble`, MediaBrowser/Plex session events e plugin server hanno semantiche diverse. Il server può inoltrare verso Last.fm/ListenBrainz; Yuzic non può attestare la configurazione lato server.
- **[CODE]** Il Bridge gestisce un percorso separato per l’audio esterno; non equiparare le conferme Bridge `historyRecorded`/`scrobbleEligible` all’accettazione di ListenBrainz.

## 11. Impostazioni, consensi, dati e persistenza

- **[CODE]** Gli usi keyless sono spenti per default. Il prompt contestuale propone uno specifico `SourceUseId`, mostra descrizione d’uso e testo `sends`, e attiva solo quell’uso. La scheda sorgente permette ispezione e revoca degli usi dichiarati.
- **[CODE]** ListenBrainz identity lookup è un interruttore separato per server, predefinito `false`, mostrato solo ad account autenticato. Usa lo stesso token account e non abilita lo scrobbling.
- **[CODE]** Scrobbling, discovery, metadata identity e playback esterno sono decisioni distinte. `externalAutoplay` è spento per default; Autoplay interno è un altro stato.
- **[CODE]** Token ListenBrainz e AudioMuse sono letti dal credential cache/keystore; la slice Redux contiene stato e username, non il token. Il Bridge richiede token e connessione configurata dall’utente.
- **[CODE] Divario d’informativa:** la stringa `coverartarchive.sends` dichiara album/artist names per trovare copertine, ma la copertina di un recording può inviare il recording MBID a ListenBrainz. `listenbrainz.sends` non specifica questo uso artwork e “Stop using ListenBrainz” rimuove solo le use key dichiarate, non l’endpoint chiamato dal backup CAA.
- **[CODE] Divario d’informativa:** `listenbrainz.songRadio` dichiara l’invio di un recording ID a ListenBrainz Labs; la risoluzione può prima inviare titolo/artista a MusicBrainz. `musicbrainz.search` è un uso separato e `useArtistMbid` lo rispetta per impostazione predefinita, ma `musicIdentityResolver` non lo consulta.
- **[CODE] Comportamento da chiarire:** il test `useRecommendationCandidates.test.tsx` afferma che Artist Radio può operare con Labs off. Nel codice la Similar Recordings Labs segue `listenbrainz.songRadio`, mentre Artist Radio è attivato dal chiamante (External Autoplay) e non da una use ListenBrainz dedicata. È una scelta codificata dai test, ma non esposta come controllo indipendente con descrizione dati.
- **[CODE]** La preferenza `metadataLookupEnabled` resta nella slice per-server quando si disconnette l’account; i lookup non partono senza autenticazione/token, ma possono riprendere al successivo reconnect sullo stesso server. Va confermato se il consenso è per servizio/server o per account.

## 12. Limiti di resilienza e cache

| Area | Stato verificato | Implicazione |
|---|---|---|
| MusicBrainz pubblico | **[CODE]** Client unico, 1.100 ms, cooldown dopo 503, nessun retry generico nel client. `useArtistMbid` ritenta alcuni 503; il resolver raccomandazioni cattura l’errore e può provare LB autenticato se opt-in. | Un 503 non equivale a “nessun MBID”; il resolver non persiste il fallimento. |
| Search | **[CODE]** Fan-out per provider con `Promise.allSettled`; status e retry per provider nella UI. | Un provider indisponibile non deve eliminare il risultato dell’altro. |
| Deezer | **[CODE]** Cache in memoria, TTL differenti; liste vuote con TTL più breve; errori non convertiti in “nessun match” dal cache helper. | Refresh Home invalida discovery, conservando lookup identità. |
| ListenBrainz Labs recording | **[CODE]** Cache in memoria 24h; 429 backoff; errori riportati in diagnostica; nessun token. | Un errore non deve esaurire il pool o interrompere il fallback server. |
| Cover backup | **[CODE]** MMKV positivo/miss; backoff errore solo volatile. Il failure non diventa un miss di sette giorni. | La persistenza negativa e il retry live sono concetti diversi; il secondo non è pianificato automaticamente. |
| Immagine | **[CODE]** Fallimento URL ri-provabile in una render successiva dopo 30s. | Un rendering successivo può riprovare, ma non c’è un timer che garantisca quel rendering. |

## 13. Superfici Music First

| Superficie | Concetto musicale verificato | Infrastruttura ancora visibile / limite |
|---|---|---|
| Home | **[CODE]** Resume, raccomandazioni unificate, mix ListenBrainz, discovery Deezer e sezioni libreria/server. Discovery esterna usa opt-in; servizi non disponibili degradano. | Etichette/provider badge spiegano parte della provenienza; Quick Picks e raccomandazioni unificate dipendono da history e server. |
| Search | **[CODE]** Libreria, server, cataloghi esterni e filtri per fonte/tipo. | Non mostra il provider nella riga; playlist solo locale; azione full-track dipende dal Bridge e la preview è distinta. |
| Library | **[CODE]** Raccolte exhaustive del server attivo. | Non è un indice di cataloghi esterni né una ricerca universale. |
| Queue | **[CODE]** Brani libreria e occorrenze external stream condividono il player; raccomandazioni esterne riconciliate/local-first. | Bridge può preparare/attivare una successione; un candidato non è necessariamente disponibile o identico all’audio selezionato. Nessuna azione dedicata “Add external to queue” osservata nel menu provato. |
| Player/Mini player | **[CODE/DEVICE]** Copertina del candidato e artwork risolto vengono mantenuti sulle superfici app; late artwork non richiede ricreare l’audio. La prova A Te ha mostrato immagini in mini/player completo. | Notifica Android/MediaSession non verificata nella prova precedente; il Bridge non certifica MBID/ISRC dell’audio. |

## 14. Problemi ordinati per impatto

### P1 — Consenso e confini provider

1. **MusicBrainz identity lookup non gated da `musicbrainz.search`. [CODE]** `resolveMusicIdentity` chiama `searchRecordingCredit(title, artist)` senza leggere l’uso MusicBrainz; i caller sono Artist Radio/Similar Recordings. Esiste già il pattern opposto in `useArtistMbid`, che blocca la ricerca quando l’uso non è attivo. **Conseguenza:** un opt-in a una funzione ListenBrainz può inviare metadata a un secondo provider non selezionato per tale uso.
2. **CAA artwork dipende da ListenBrainz pubblico. [CODE/DOC]** Il recording MBID viene inviato a `/metadata/recording/` per trovare la release CAA. Il flusso è documentato in `integrations.md`, ma i testi Settings non descrivono chiaramente la dipendenza né la associa a un uso ListenBrainz revocabile.
3. **Artist Radio non ha una propria use dichiarata. [CODE]** Il test codifica che continua con Labs off; il chiamante lo abilita con External Autoplay. Necessita una decisione sul fatto che External Autoplay implichi anche la richiesta ListenBrainz pubblica e il lookup MBID.
4. **Immagini MusicBrainz bypassano il toggle CAA e non hanno fallback sul 404. [CODE]** `mapAlbum` emette una CAA URL come cover intrinseca senza validare il front; il resolver non interroga i backup per cover non-`none`.

### P2 — Correttezza, chiarezza e resilienza

5. **Risultato identità parziale impedisce di cercare il campo mancante. [CODE]** L’early return su uno dei due MBID può impedire recording-only o artist-only enrichment.
6. **Errore di navigazione esterna mascherato da “non trovato”. [CODE]** `ExternalResolutionProvider` scarta eccezioni sorgente senza stato degraded/retry.
7. **Errore artwork non si riprende autonomamente su superficie già montata. [CODE]** Backoff scade, ma nessuna richiesta/re-render è programmata.
8. **Attribuzione provider Search assente nella riga. [CODE/DEVICE]** L’app conserva `externalSource`, ma la UI non lo rende; rende più difficile capire origine, limiti (preview) e prossimo passo.
9. **Registry Search/browsing duplicati. [CODE]** Broker e `features/sources/registry.ts` espongono percorsi parzialmente sovrapposti per Deezer/MusicBrainz; aggiungere provider o correggere errori richiede coerenza in entrambi.
10. **Reporting Bridge non provato end-to-end. [CODE/DOC/DEVICE]** `externalStream` non è scrobbleable per Yuzic, e la conseguenza di `listenBrainzMode` sul Bridge non è verificata dal repository. La prova sul telefono non ha confermato route o accettazione del listen.

### P3 — Duplicazioni/minori

11. **Stato di preferenza non più collegato a un provider use. [CODE]** `legacySourceSettings.ts` può importare `lastfm.recommendations`, ma l’uso non è dichiarato in `SOURCE_USES`; la migrazione abilita comunque `lastfm.similarArtists`, che è la sorgente effettiva del seed.
12. **Coda esterna multipla non dimostrata. [DEVICE]** Il menu risultato non presenta un’azione Add to queue; la prova stabilisce solo che una traccia esterna può diventare corrente.

## 15. Decisioni richieste al proprietario

1. **Identità MusicBrainz:** se `listenbrainz.songRadio`/External Autoplay autorizza anche l’invio di titolo e artista a MusicBrainz, oppure se l’identità deve rispettare `musicbrainz.search` (e degradare quando è off). Aggiornare l’informativa in ogni caso.
2. **Metadata ListenBrainz per CAA:** se il recording MBID inviato a ListenBrainz è parte del consenso CAA artwork, o deve avere un proprio controllo/consenso revocabile. Non aggiungere una nuova preferenza implicita.
3. **Artist Radio:** se deve restare il fallback pubblico quando Similar Recordings Labs è off; in caso affermativo, quale uso e testo lo governano.
4. **CAA da album MusicBrainz:** se una ricerca MusicBrainz abilita implicitamente il caricamento CAA, o se una cover deve passare dal resolver e dai backup abilitati. Confermare anche fallback a Deezer su CAA 404.
5. **Consenso metadata al disconnect:** stabilire se `metadataLookupEnabled` è per server/servizio e quindi sopravvive reconnect, oppure per account e deve essere azzerato quando cambia utente.
6. **Reporting Bridge:** chiedere al proprietario/gestore Hub di confermare la semantica `disabled`/`direct`/`server` per audio `identityStatus=unverified`; non dedurre l’esito da `scrobbleEligible`.
7. **Attribuzione e coda Search:** approvare se il provider va mostrato nella riga e se è desiderata un’azione esplicita di accodamento per risultati esterni.

## 16. Sequenza proposta e primo intervento

**[PROPOSTA]** Non iniziare un refactor generale del broker e non modificare 6A.7. Il singolo primo intervento, dopo l’approvazione dei punti 1–3, è una **verifica eseguibile di source-use per ogni richiesta outbound**, con test che falliscano se un provider riceve metadata senza l’uso/prompt approvato. Includere solo:

1. MusicBrainz identity lookup per raccomandazioni;
2. ListenBrainz recording metadata lookup usato dal backup artwork CAA;
3. ListenBrainz Artist Radio quando Labs/Song Radio è spento.

La scelta del gate (uso esistente vs nuova use dichiarata) deve precedere il codice: non inferire consenso dal fatto che il token esista o che External Autoplay sia attivo. Aggiornare i testi Settings in inglese, italiano, francese, giapponese e cinese solo dopo aver fissato payload e policy.

**Secondo intervento, separato e subordinato alla priorità 6A.6.1:** fare in modo che un album MusicBrainz senza front CAA venga rappresentato come soggetto risolvibile, non come URL presunta, così il resolver esistente può verificare CAA e usare i backup consentiti. Aggiungere una prova di recovery per un errore temporaneo che lasci la superficie montata.

**Poi, se autorizzato:** distinguere indisponibilità e assenza nei lookup esterni; esporre la provenienza nella Search; verificare il flusso Bridge/reporting sul solo contratto Hub già esistente. Nessuna delle proposte cambia default, consenso o dati persistiti senza approvazione dedicata.

### Verifiche non eseguite in questo audit

Nessuna richiesta a servizi esterni o account, nessuna nuova riproduzione, nessun controllo ADB/APK, nessun test o build e nessuna modifica a Bridge/SoulSync/Jellyfin/VPN/Hub. Le sole evidenze dispositivo sono quelle storiche citate sopra. Le conclusioni sul codice non sostituiscono il collaudo Android né la verifica del reporting sul servizio.
