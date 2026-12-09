# 6C · Music Intelligence e affidabilità della scoperta

Baseline `90ea19ef`, branch `feature/6c-studio-ui`, con il lavoro Studio
preesistente nel checkout. I PNG del handoff mostrano Rkomi e *Taxi Driver*
ripetuti in Home, omonimi e «Unknown Artist» in Search, risultati parziali e
due tile senza cover dei The Kolors in Queue. Sono evidenza visiva. Il provider
in errore, la risposta che ha prodotto il credito «Unknown Artist» e il
motivo delle due cover mancanti richiedono ancora una traccia runtime.
La scheda Artists dello screenshot cercava un titolo, *Esibizionista*.
La regressione corrispondente cerca il nome *Annalisa*.

## Provenienza e riproducibilità

| Superficie | Acquisizione e accesso | Profilo, selezione e fallback | Audio |
| --- | --- | --- | --- |
| Quick Picks e Recents | Catalogo sincronizzato, conteggi e cronologia del server/dispositivo | Storia di ascolto, senza modello remoto. Riapertura di contenuti ascoltati | Libreria, con file scaricati quando disponibili |
| Recommended for you | `useDiscoveryRecommendations` → `useRecommendationCandidates`. Seed recente del server attivo, `api.similar.getSimilarSongs`, AudioMuse se configurato, Labs Similar Recordings se Home e Song Radio sono attivi e il seed ha un MBID | `ListenerModel` costruito da eventi e rollup locali. Fusione dei rank, affinità artista, rifiuto, esclusione dei recenti e diversità. «Library picks» se il modello o i candidati idonei mancano | Download/server. Un risultato esterno nella rail richiede il Bridge configurato. La compatibilità si verifica al play |
| Your Mix | `useLocalMix` sceglie fino a due seed giornalieri dai play count e chiede similarità al server raggiungibile | Gusti rappresentati dai seed. I rank dei seed competono, con deduplica recording e penalità per album/artista ripetuti. Uno dei due seed può bastare | Libreria, preview Home e schermata completa condividono la stessa lista |
| Daily Jams, Weekly Jams, Weekly Exploration | `homeDiscovery` → `LBCreatedForSection` → `getCreatedForPlaylists`. Username dell'account del server attivo, `listenbrainz.homeShelves`, visibilità della shelf e rete | Mix personali prodotti da ListenBrainz, query condivisa per username e refresh. Ordine del mix conservato, registrazioni duplicate rimosse e tipo MBID verificato. Shelf vuota nascosta; i mix personali precedono gli artisti simili nell'ordine predefinito | Matching locale all'apertura. La selezione di un brano esterno segue `playRecording` e la verifica compatibilità del Bridge |
| Because you like e classifiche | Seed artista della libreria con permessi Home. Similar Artists Labs e sorgenti Deezer di affinità, generi e classifiche | I suggerimenti per seed dipendono dall'artista. Le classifiche sono editoriali. Le rail Deezer filtrano gli album già posseduti | Navigazione catalogo. File locali o risoluzione esplicita dove supportati |
| Search All / Tracks / Albums / Artists | `SearchContext` → piano locale/server/esterno → broker `catalogue.search`. Deezer ricerca per tipo. MusicBrainz query `/recording`, `/release-group`, `/artist`; l'indice locale resta disponibile offline | `searchRanking` unisce risultati per chiavi e identità corroborata prima dei filtri UI di `useSearchScreenModel`. Risultati parziali visibili, Retry delle sorgenti fallite e nessuna cache per risposte incomplete | Il riferimento di navigazione/play sopravvive alla fusione. Metadati esterni passano al resolver di riproduzione, con preferenza per una copia locale |
| Brano singolo con Autoplay | `usePlaybackResources` raccoglie server, AudioMuse, Labs autorizzato e, con sperimentazione e Bridge configurati, Artist Radio quando i candidati esterni scarseggiano | Seed originale e contesto recente, `ListenerModel`, rank unico, raccolta locale di completamento per artista/genere, deduplica e soglia artista nella coda | Risorsa di libreria quando costruibile, download offline. I recording esterni idonei entrano come pending, poi si risolvono just-in-time |
| Album, playlist e coda manuale | Raccolta o elementi espliciti in `PlaybackSession`. Riempimento ordinario, quando ammesso, via `queueFillProviders` | L'ordine scelto resta di proprietà della sessione. La pipeline per il brano singolo usa il suo contesto distinto | Risorse esplicite esistenti. Repeat, Shuffle e proiezione nativa seguono il percorso preesistente |
| Song Radio / Artist Radio / Discovery | Song Radio esplicita usa il MBID seed, Labs abilitato e match di libreria. Artist Radio usa il seed artista corroborato; un brano Discovery avviato da solo può iniziare la pipeline per singolo | Affinità per seed. Con Autoplay spento nessun nuovo riempimento automatico | Locale per Song Radio. Selezione esterna o pending tramite i percorsi Bridge esistenti |
| Artwork in Search, Album, Player e Queue | Il mapper conserva entità, tipo di release e soggetto cover. `useResolvedCover` → `coverResolution` → copia di libreria e backup autorizzati. `MediaImage` usa `imageCache` per URL/cache nativa e fallback | Search può riusare una cover recording verificata e già risolta dalla discovery. URL fallito: fallback o placeholder e un retry sul tile montato dopo 30 s | Percorso grafico |

## Problemi riprodotti e correzioni

- **Search.** La fusione preferiva le stringhe non vuote, quindi lasciava il
  placeholder come credito anche con un MBID condiviso. Le fixture
  *Esibizionista* verificano il credito di Annalisa, il riferimento locale e le
  identità omonime distinte. La fixture [In Rainbows, release group](https://musicbrainz.org/release-group/6e335887-60ba-38f0-95af-fae7774336bf)
  conserva separatamente la [release](https://musicbrainz.org/release/1a33443c-3fff-450f-8298-efbc65659d32).
  Un timeout album prima annullava anche gli artisti del provider. Ora un
  provider parziale contribuisce risultati e resta retryable. Le query album
  chiedono release-group o album al catalogo, quindi un titolo che menziona
  un video può comunque essere una release legittima.
- **Artwork.** I risultati MusicBrainz senza release univoca potevano avere
  un gap senza soggetto. Il MBID recording permette di riusare l'artwork
  già corroborato dalla discovery o la foto artista di libreria. La ricerca
  resta in sola lettura della cache per questi recording.
  La cache negativa URL scadeva senza invalidare il tile già montato. Il
  retry usa lo stesso URL, la stessa cache e un solo tentativo automatico.
  Le policy di throttling e le cache positive/negative dei provider restano
  nella risoluzione condivisa. La foto artista e le iniziali sono fallback.
- **Home.** Un solo seed poteva occupare le prime posizioni di Your Mix
  perché le liste venivano concatenate. Le liste ora competono per rank.
  La rail unificata assegna il titolo personalizzato dopo esclusioni e
  verifica di disponibilità. Un catalogo con pochi candidati pertinenti
  può ancora mostrare più tracce dello stesso artista.
- **Coda.** Il ranking esauriva il budget con la libreria prima di considerare
  il catalogo. Inoltre quattro candidati locali bastavano a saltare il
  fallback Artist Radio. Adesso i segnali idonei competono insieme. La copia
  di libreria resta rappresentante di un recording duplicato. L'eventuale
  successore esterno resta pending fino alla preparazione. I locali dopo
  un pending mantengono l'ordine nel suffisso logico.

## Misure delle fixture

| Prova | Prima | Dopo |
| --- | --- | --- |
| Tre posizioni, libreria ordinata prima di una traccia esterna pertinente | 3 locali (100%), 0 esterni, 2 artisti / 2 album | 2 locali (67%), 1 esterno (33%), 3 artisti / 3 album. La seconda traccia dello stesso album scende fuori dalle prime tre. |
| Due seed Your Mix, stretta stessa release nel primo, una ripetizione del recording tra seed | I primi due posti potevano venire dallo stesso album | Le prime due posizioni vengono da due artisti/album; la ripetizione viene riconciliata |
| Seed di libreria, quattro risultati locali e Artist Radio idonea | Fallback saltato | Quattro candidati locali e uno esterno prima del ranking |
| Inserimento mixed nella coda | Il riempimento preferiva la porzione locale | La fixture di staging mantiene corrente e primo successore locale nel prefisso nativo, con riferimento esterno seguito dalle alternative locali nel suffisso |

Le fixture includono esclusioni per recording già presente, edizioni distinte,
fornitori in errore, classificazione locale/esterna e assenza di username. Le
percentuali descrivono questa selezione controllata. Disponibilità effettiva del
catalogo, tempi Bridge e popolarità degli artisti dipendono dall'installazione.

## ListenBrainz e privacy nella baseline

- **Personale, attivo nel sorgente.** `GET /1/user/{user}/playlists/createdfor`
  restituisce stub JSPF pubblici e `GET /1/playlist/{mbid}` carica tracce e
  metadati dei mix riconosciuti. Lo username configurato e l'uso Home attivo
  abilitano il percorso. I due GET non richiedono token per questi mix.
  Una risposta 204/404 equivale a contenuto assente, 429 termina il lotto
  preservando i mix già risolti. Un 5xx/timeout su un dettaglio lascia
  disponibili le altre playlist. La query vuota ha freschezza di cinque minuti, quella
  riuscita sei ore. Un recording senza MBID può restare navigabile con
  titolo e credito sufficienti e va verificato dal resolver al tap.
  [Contratto ufficiale Playlists](https://listenbrainz.readthedocs.io/en/latest/users/api/playlist.html)
- **Seed pubblico e metadati.** `similar-artists/json` e
  `similar-recordings/json` di Labs usano un MBID e i rispettivi controlli
  sorgente. Il fallback Artist Radio usa `/lb-radio/artist/{mbid}` con la
  sperimentazione già autorizzata. `GET /1/metadata/recording/?recording_mbids=…&inc=release`
  supporta il backup Cover Art Archive. L'eventuale `GET /1/metadata/lookup/`
  autenticato richiede il consenso dedicato alla ricerca dell'identità.
  `/1/validate-token` e `/1/submit-listens` appartengono a connessione,
  now-playing e scrobbling, non all'acquisizione dei candidati.
- **CF sperimentale, decisione da approvare.** Il codice non invoca
  `GET /1/cf/recommendation/user/{user}/recording`. Il contratto ufficiale
  documenta `count` e `offset`, `payload.mbids[].recording_mbid` e
  `score`, 204 se il calcolo manca, 404 per utente sconosciuto. La
  documentazione di questa GET non richiede token; il feedback è un
  endpoint separato. Per introdurre la GET, chiedere opt-in specifico per
  inviare lo username e usare il profilo collaborativo in Home. Niente
  upload di cronologia o feedback in quello scope. Riutilizzare il client
  ListenBrainz con una sola pagina `count=25&offset=0` per account.
  Scartare UUID invalidi e score non finiti, deduplicare e usare l'ordine
  degli score come rank della sorgente nella fusione locale. Tenere un TTL
  di sei ore su successo e di cinque minuti su assenza. Su 429 rispettare
  `Retry-After`/header di quota o attendere almeno 60 secondi. Su timeout
  e 5xx applicare un backoff di 30 secondi e un solo retry differito.
  Revoca e cambio account invalidano il dataset.
  Riconciliare recording MBID e release tipizzata nella libreria, quindi
  risolvere i recording senza copia via metadati e Bridge sotto i consensi
  già pertinenti. Mostrare provenienza CF e distinguere i fallback.
  [Contratto ufficiale Recommendations](https://listenbrainz.readthedocs.io/en/latest/users/api/recommendation.html)

## Verifica della baseline

I test automatici usano fixture e mock. Le regressioni sul ranking e sui
payload ListenBrainz sono state osservate in stato rosso prima delle correzioni.

- Jest mirato: 197 test in 16 suite. Jest completo: 3.842 test in 451 suite.
  La suite completa è stata chiusa con `--forceExit` dopo un avviso su handle
  rimasti aperti nel primo giro. Il mirato è terminato normalmente.
- TypeScript, Expo lint, architecture 8/8 e `git diff --check` superati.
  La verifica inversa della patch `yuzic-engine+1.3.2` è riuscita dopo
  il ripristino delle dipendenze di sviluppo. Nessun delta a piattaforme
  native, patch o manifest delle dipendenze.

Nella futura APK verificare *Esibizionista* su All, Tracks e Albums, *Annalisa*
su Artists e un Retry con un provider degradato. Verificare che un account
con mix generati mostri le rail ListenBrainz, poi ripetere senza account e
offline. Registrare la provenienza e la distribuzione dei primi suggerimenti
dopo un brano locale, con e senza Bridge compatibile. Controllare le cover
dei The Kolors tra Queue e Player, un URL temporaneamente fallito e un
recording effettivamente senza art. Verificare un advance in primo piano e
da background, la compatibilità, la conservazione di album/playlist/coda
manuale e l'assenza di doppio reporting.

## 6C-test-r2 · Personal Collaborative Discovery

- **Endpoint.** GET pubblico `/1/cf/recommendation/user/{username}/recording?count=25&offset=0`
  sul client ListenBrainz esistente. Normalizza UUID recording e score finiti,
  deduplica usando il punteggio migliore, ordina per punteggio e conserva
  l'ordine del provider a parità. Il rank relativo entra nella fusione:
  punteggi assoluti di servizi diversi non vengono confrontati.
  [Contratto ufficiale Recommendations](https://listenbrainz.readthedocs.io/en/latest/users/api/recommendation.html)
- **Consenso.** Impostazioni → Integrazioni → ListenBrainz →
  **Raccomandazioni collaborative personali**. Disponibile dopo aver configurato
  lo username. Parte spento anche sul dispositivo del proprietario. Il
  consenso è legato allo username del server attivo. Revoca, cambio username,
  cambio server e logout interrompono le richieste e rimuovono la cache
  pertinente. Il percorso usa GET pubbliche, senza token, feedback, nuovi
  ascolti o username nei log.
- **Cache.** Una query in RAM per l'account attivo, condivisa tra mount Home
  ed esclusa dal persister. Successo valido sei ore, risultati vuoti e
  204/400/404 cinque minuti, timeout, 5xx e payload illeggibile 30 secondi.
  Un 429 attende almeno 60 secondi e rispetta `Retry-After` e
  `X-RateLimit-Reset-In`. Nessun polling. Un nuovo mount, il ritorno online
  o un refresh Home possono riprovare dopo il backoff.
- **Flusso.** Il collector cerca prima copie locali per recording MBID,
  poi usa la GET batch di metadati già usata da Artist Radio per i recording
  mancanti. Il nome e il credito sono necessari per la navigazione.
  L'identità della release e la copertina sono campi distinti. I candidati
  confluiscono in *Recommended for you* con attribuzione per riga
  «Scelto per te da ListenBrainz», anche in caso di una copia di libreria.
  Possono contribuire con un ListenerModel ancora vuoto. Le copie esterne
  richiedono un Bridge configurato. La compatibilità si valuta al tap
  nel normale percorso di riproduzione.
- **Fixture.** Prima CF non contribuiva. La fixture di fusione conserva
  *Esibizionista* come prima proposta e collassa due copie di *Blackout*
  in una sola registrazione di libreria attribuita a CF. Un candidato
  privo di credito non entra in Home. Un recording esterno non è preparato
  dal collector e il resolver rifiuta l'audio incompatibile.
- **Gate sorgente.** 53 test mirati in 8 suite e 3.859 test complessivi
  in 454 suite. Il test iniziale del client era rosso prima
  dell'implementazione. TypeScript, Expo lint, architecture 8/8,
  `git diff --check` e verifica inversa della patch engine superati.
  Jest completo ha usato `--forceExit`.
- **Build verificata.** `tools/fork/build-apk.ps1 -Channel Test -Phase 6C-test-r2 -OutputDirectory build/6c-collaborative`
  ha prodotto `Yuzic-Test-2.19.1-lv.1-fase-6C-test-r2-arm64.apk`.
  Package `com.arinora.rawarr.test`, versione `2.19.1-lv.1-test`,
  versionCode 59, ABI `arm64-v8a`. SHA-256
  `5e352ad86c6d45c6065fc03cff09aa2124cae6f80872e6cb5e5c9e782393dab9`.
  Il bundle include rotta CF, chiave della cache e attribuzione Home.
  Firma confrontata con quella della Test già installata sul Mi MIX 2S.
  Configurazioni temporanee ripristinate byte per byte e patch engine verificata.
  L'artefatto r2 precedente resta nel suo percorso storico.
- **Installazione verificata.** Dopo il timeout iniziale il Mi MIX 2S
  (`polaris`) è tornato disponibile via ADB wireless. `install -r`
  ha aggiornato `com.arinora.rawarr.test` mantenendo UID 10181 e directory
  dati. Versione, versionCode e SHA-256 installati coincidono con l'APK
  verificata. L'avvio ha restituito `Status: ok` e il processo era ancora
  attivo dopo sei secondi. Il puntatore `build/current-test-apk.json` riporta
  l'installazione riuscita. L'accettazione musicale resta da verificare.
- **Samsung SM-S9420.** La stessa APK è stata aggiornata con `install -r`
  sul Samsung (`m1q`). Firma, versione e SHA-256 installati verificati.
  UID 10408 e directory dati sono rimasti invariati. Il puntatore locale
  registra entrambi i dispositivi.
- **Controlli del proprietario.** Dopo l'aggiornamento, attivare il consenso
  CF nella schermata ListenBrainz e verificare l'attribuzione nelle righe
  Home. Poi controllare le cover, Search Artist/Album, l'Autoplay dopo un
  brano locale e la compatibilità dei suggerimenti esterni.

## Feedback runtime di 6C-test-r2

### A — Provenienza in Consigliati per te

| Segnale | Accesso e ruolo |
|---|---|
| CF personale ListenBrainz | Server attivo, connessione online, username configurato e consenso CF per quell'account. Il client normalizza MBID e punteggi, verifica le copie locali e completa i metadati degli altri recording in batch. Il rank del provider entra nella fusione anche con un ListenerModel vuoto. «Scelto per te da ListenBrainz» compare solo sulle righe con un voto CF, comprese le copie di libreria. |
| Playlist created-for | Query e consenso delle sezioni Home ListenBrainz. Le playlist già compilate da ListenBrainz hanno sezioni proprie e non alimentano la fusione CF. |
| Similarità per seed | Con storico sufficiente e Home online, usa l'ultimo seed di libreria utilizzabile. Concorrono le capacità disponibili del server, AudioMuse e ListenBrainz Labs con la relativa abilitazione. |
| ListenerModel | Usa lo storico locale del server attivo per affinità artista e segnali di rifiuto. Influenza il ranking e abilita l'espansione per seed quando è informato. |
| Fallback locale | Se la fusione non produce righe riproducibili, Home mostra le scelte dalla libreria, con soli download quando il server è irraggiungibile o il dispositivo è offline. |

Il test usa consenso attivo e ListenerModel vuoto. Verifica una riga CF esterna,
una copia di libreria attribuita a CF e l'assenza del fetch per seed. Un Bridge
configurato ma inutilizzabile dall'uscita corrente fa sparire la riga esterna,
mentre la copia di libreria conserva l'attribuzione. La presenza di Rkomi,
Daft Punk o titoli esterni nella r2 non identifica la fonte. La provenienza
delle righe osservate sul dispositivo resta da confermare.

### B — Il tuo mix

Prima usava solo recording restituiti dalla similarità del server. La verifica
dei seed confrontava l'ID locale con un indice per ID nativo. Ora l'anteprima
e la vista completa condividono i seed per server, giorno e refresh. Quando
il Bridge può preparare audio, il mix condivide la query CF con Consigliati
per te e usa il consenso esistente. I recording competono per rank e affinità,
con penalità per album e artisti ripetuti e preferenza per una copia di
libreria a parità di registrazione. Il risultato dipende dalla pertinenza,
senza quote esterne. Senza CF o Bridge il mix usa la similarità del server,
includendo eventuali risultati già in cache se riproducibili.

In entrambe le viste, il tap su un recording esterno passa per il resolver
local-first e il controllo del Bridge. Un tap su una riga di libreria e i
comandi Riproduci/Casuale usano le righe di libreria del mix. La vista completa
lo indica quando sono presenti entrambe le origini. Album, playlist, coda
manuale e motore 6B conservano i percorsi esistenti.

### C — Instant Crush

- **Riferimenti pubblici.** «Instant Crush», credito Daft Punk feat. Julian
  Casablancas, recording dell'album `dbc0da50-4bc6-4230-9e7b-136b5dc2b31a`
  (circa 5:38). Radio edit (4:13) e Drumless Edition (circa 5:37) sono
  recording distinti, rispettivamente `af84a2e9-b9af-406e-960e-5744048b0c8c`
  e `22e6d3df-66d9-46e1-9d53-c1552b8d49cd`.
  [Opera MusicBrainz con registrazioni collegate](https://musicbrainz.org/work/2d3968b0-cdfb-48ab-96ef-79f0c1ce018e)
- **Tap osservato.** Il testo mostrato corrisponde a `INCOMPATIBLE_SOURCE`.
  Nel materiale disponibile mancano il MBID della riga, i metadati
  effettivamente richiesti, il `selectedSource` restituito e il motivo
  diagnostico. Il POST passa titolo, artista, album e durata quando
  disponibili. Il MBID resta nel client. Il Bridge fornisce metadati
  descrittivi senza attestare l'identità. Una durata simile non distingue
  la versione Drumless. Un suffisso come «album version» può dare una
  falsa incompatibilità se dichiarato solo nel titolo. Manca evidenza
  che sia avvenuto qui. Il validatore resta invariato.
- **Protezione.** Il client non dispone di un selettore alternativo
  verificabile o di un'esclusione per `selectionId` su un nuovo POST.
  Cancella la sessione rifiutata. Per due minuti un altro tap sullo stesso
  recording, anche da un'altra rappresentazione con lo stesso MBID, mostra
  l'errore senza ripetere il POST. Una copia locale viene cercata prima.
  Il limite si applica al tap manuale, resta in RAM e si azzera cambiando
  server o connessione Bridge. Dopo la scadenza è possibile un nuovo
  tentativo esplicito, senza retry automatici.
- **Regressione dimostrata.** La fixture usa titolo e crediti coincidenti
  con durate 338 s e 253 s. La sessione incompatibile viene cancellata,
  nessun audio parte e il secondo tap non crea una sessione. Per chiudere
  la diagnosi r2 serve il record autorizzato del tap, con i metadati
  musicali richiesti e restituiti e il motivo del verdetto.

### Verifiche

Regressioni riprodotte prima della correzione per disponibilità Bridge,
fusione e tap nel mix, stabilità dei seed e ripetizione del POST rifiutato.
Jest mirato 125/125 (9 suite), completo 3.881/3.881 (454 suite).
TypeScript, Expo lint, architecture 8/8, diff check e verifica inversa
della patch engine superati. Jest ha usato `--forceExit`.
Verifiche runtime residue: attribuzione delle righe osservate, avvio
di un recording esterno dal mix e identificazione della selezione
effettivamente respinta dal Bridge. Nessun APK, installazione, ADB,
ascolto reale o interrogazione privata in questa attività.

### APK Test successiva

Il 5 dicembre 2026 la build firmata `6C-test-r3` ha confezionato
queste modifiche per `com.arinora.rawarr.test`, versione
`2.19.1-lv.1-test`, codice 59, ABI `arm64-v8a`. SHA-256
`075b556a47494317a38b543e6996a60619562e69113ed3db8a44f3df11c53d24`.
Il certificato coincide con quello della r2 verificata sul Mi MIX 2S.
I file di configurazione temporanei sono stati ripristinati byte per byte.
ADB ha aggiornato il Mi MIX 2S (`polaris`) con `install -r` dopo il
ripristino della connessione Wi-Fi. Hash, versione e codice installati
coincidono con l'APK. UID 10181 e directory dati sono rimasti invariati.
`build/current-test-apk.json` registra la r3 sul Mi MIX 2S. La prova
musicale resta in attesa.

## 6 dicembre 2026 · Guasti di riproduzione esterna

### A · Downloader YouTube

Tra le 10:45 e le 10:54 CET, i riscontri Hub forniti riportano risultati di
ricerca seguiti da rifiuti del download con richiesta di autenticazione.
Il Bridge ha restituito `UPSTREAM_STREAM_FAILED` dopo circa 60 secondi.
Lo stato del downloader, i tre retry riferiti, i loro intervalli e la
conversione interna restano da verificare sui log Hub autorizzati. Le
evidenze disponibili non attribuiscono il rifiuto a VPN o rete di uscita.

Il client termina il polling su `failed`. Il polling di stato è a un secondo,
con scadenza nominale a 95 secondi controllata tra i cicli. Ogni richiesta
ha un timeout di 10 secondi e un solo retry di trasporto per rete, timeout
o HTTP temporaneo; quel retry non avvia un nuovo download. Il caso Hub
richiede una classificazione terminale al punto di errore del downloader,
prima della decisione di ritentare. Il contratto attuale accetta già
`UPSTREAM_AUTH_FAILED` quando la causa autentica è confermata; un nuovo
codice richiederebbe accordo e verifica tra Bridge e client.

Correzione client dimostrata con regressioni failing-first. La preparazione
manuale ora distingue autenticazione upstream e indisponibilità temporanea.
Un `UPSTREAM_STREAM_FAILED` resta generico perché il codice è condiviso
da errori diversi. La UI presenta messaggi localizzati senza eccezioni
interne né testo grezzo del provider.

### B · Instant Crush

Il riscontro Hub colloca il tap alle 10:41 CET, il file pronto alle
10:42:19 e il rilascio circa 600 ms dopo, prima di ogni `GET …/audio`.
Il [log Android 6C.3](../../build/6c3-home/runtime-20261206/diagnostica-instant-crush.txt)
registra alle 10:42:22.405 un caso manuale con `incompatible / artist-mismatch`
e 29,25 s dal POST al ready, quindi un POST stimato alle 10:41:53.155
sull’orologio Android. Gli eventi sono vicini, ma mancano un ID di sessione
comune e una misura dello scarto tra gli orologi. Il dispositivo ADB
risultava offline. Il verdetto Android non identifica il motivo del DELETE
Hub per il tentativo delle 10:41.

I metadati Android indicano `sourceResult` con titolo e artista da
`musicCatalog`, identità `unverified`, durata richiesta 337 s e restituita
334 s. La differenza rientra nella tolleranza del controllo. La fixture
accetta le forme complete `Daft Punk, Julian Casablancas` e
`Daft Punk feat. Julian Casablancas` e respinge un credito incompatibile
anche a titolo e durata equivalenti. Il valore artista effettivamente
restituito, il recording MBID richiesto dalla card e l’edizione non
sono ricavabili dal log. Il POST Bridge trasmette titolo, artista, album
e durata, senza recording MBID. La verifica d’identità resta attiva.

### Lifecycle e rami di rilascio prima dell’audio

Il tap apre un intento e cerca una copia locale. In sua assenza,
`prepareBridgeRecording` serializza il POST e interroga lo stato del
Bridge. `ready` offre metadati e URL; il resolver verifica il recording
prima dell’handoff. Solo il motore riceve l’URL audio autorizzato e apre
`GET …/audio`. Il manuale usa `onAudio`, per cui il Bridge attiva sulla
prima apertura. Un successore `explicit` viene proiettato in coda, apre
l’audio dal motore e viene attivato dopo evidenza nativa di playback.

| Ramo | Condizione che può precedere il GET audio | Proprietà tutelata |
|---|---|---|
| Preparazione | Dopo il POST acquisito, abort, timeout, stato fallito, risposta non valida o sessione esplicita già attiva/in ritiro. | Rilascia l’ID di quella preparazione. |
| Identità manuale | Incompatibilità, ambiguità rifiutata o ambiguità durante un replay. | Evita la riproduzione di una sorgente diversa o non accettata. |
| Intento manuale | Tap successivo, annullamento esplicito, cambio server, connessione o uscita, oppure unmount del provider. Una normale navigazione non equivale a tale unmount. | Invalida la generazione precedente. La risposta tardiva rilascia soltanto la propria sessione. |
| Handoff manuale | Generazione superata mentre il trasporto si assesta, uscita nel frattempo non locale, comando rifiutato o eccezione prima dell’apertura. | Rimuove la registrazione provvisoria e rilascia la risorsa priva di handoff confermato. |
| Continuation, prima della proiezione | Risposta di slot obsoleto, intenti o coda cambiati, candidato non atteso, uscita o ancora cambiate, rigetto identità, assenza di selection ID o proiezione fallita. | Evita che un successore obsoleto modifichi la coda o resti in staging. |
| Continuation, dopo la proiezione | Rimozione del successore, lease perso, cancellazione, cambio intento/coda, Repeat o smontaggio della continuation. | Ritira l’elemento nativo e riconcilia la sessione distaccata tramite il reporter. Senza campioni audio il rilascio non produce ascolti. |

La finestra tra ready e handoff è coperta da una fixture compatibile che
esige il passaggio al motore e l’assenza di DELETE, e da una con due intenti
che esige il DELETE per il solo intento superato. I test coprono inoltre
credito artista incompatibile, errore terminale, retry di trasporto
limitato, mantenimento dell’elemento già attivo, assenza di registrazione
per la preparazione fallita e un solo commit per l’elemento già avviato.
La causa del rilascio Hub resta aperta fra i rami compatibili con la
sequenza osservata. L’handoff e l’attivazione sono verificati con un
motore simulato. Il GET e i tempi Media3 su dispositivo restano da
correlare con la sessione Hub.
