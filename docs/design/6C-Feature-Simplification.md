# Yuzic 6C · Controlli e capacità automatiche

Baseline `90ea19ef`, branch `feature/6c-studio-ui`, con Music Intelligence,
ListenBrainz CF e Studio già presenti nel checkout. I valori nella matrice
sono i default o il valore in assenza del campo. I controlli modificati
continuano a usare i dati salvati, salvo quando cambia l'account a cui
appartiene il consenso.

## Controlli prima e dopo

| Prima, etichetta e dato | Effetto, rete e dipendenza | Dopo |
| --- | --- | --- |
| **Server**, riga Avanzate e scheda profilo. Nessuna preferenza della riga | Entrambe aprivano la stessa configurazione del server. Il tap non fa una richiesta | **REMOVE** riga duplicata. Il profilo apre Server e comunica la destinazione al lettore di schermo |
| **Username / User token / Connettività** ListenBrainz. `listenbrainz.byServer[serverId].username/isAuthenticated`, vuoto/falso. Token in keystore | Validazione esplicita o dopo modifica con `GET /1/validate-token`. Il token resta necessario per le funzioni autenticate | **KEEP** account e configurazione. Il solo username basta al CF se autorizzato |
| **Risoluzione identità**. `listenbrainz.byServer[serverId].metadataLookupEnabled`, falso | `GET /1/metadata/lookup/` invia titolo, artista, album se noto e token nell'header. Interviene se l'identità necessaria resta insufficiente. Non restituisce una release che Yuzic possa assegnare come certa | **KEEP / FALLBACK** sotto *Privacy e autorizzazioni* nell'account. Il testo esplicita i dati. È revocabile anche se la connessione dell'account è scaduta |
| **Raccomandazioni collaborative personali**. `collaborativeUsername`, assente | GET CF pubblica con username e lookup batch dei recording non risolti localmente. Richiede consenso per quell'account, rete e metadati sufficienti | **KEEP** interruttore distinto. Cache RAM e attribuzione Home già implementate |
| **Scrobbling / destinazioni ListenBrainz e Last.fm**. `settingsScrobbling.serverScrobbleEnabled=true`, `scrobbleRoutes[serverId][destinazione]` con fallback storico | Server o invio diretto autorizzato dell'ascolto e now-playing. Gli enum e i flag storici seguono il routing esistente | **KEEP** sotto Privacy e autorizzazioni, stesso routing e stessi valori |
| **Home / ListenBrainz**. `settingsSources.uses['listenbrainz.homeShelves']`, falso | Playlist created-for pubbliche per username, poi dettaglio JSPF per playlist. Controllo Home, username e accesso online. Le disponibilità delle rail possono essere cambiate anche in Organizza | **KEEP / AUTO** l'autorizzazione Home resta separata. Lettura, ordinamento predefinito e risoluzione locale dei mix automatici, anche senza CF |
| **Home / Deezer**. `deezer.homeShelves=false` | Classifiche e affinità con nome del seed artista o genere. Rete e uso Home abilitato | **KEEP / AUTO** candidato, filtro della libreria e shelf automatici dopo consenso |
| **Song Radio / ListenBrainz Labs**. `listenbrainz.songRadio=false` | `similar-recordings/json` riceve il recording MBID. Home richiede anche il consenso Home. Autoplay e Song Radio mantengono le proprie condizioni. Risoluzione metadata separata dal consenso Labs | **KEEP** autorizzazione di sorgente distinta. L'identificazione mancante è automatica anche dopo una selezione di libreria quando External Autoplay e Labs lo permettono |
| **Artisti simili / ListenBrainz**. `listenbrainz.similarArtists=false` | Labs usa l'MBID artista. Home ha anche il proprio interruttore | **KEEP / AUTO** recupero con seed disponibile. Nessun master Labs |
| **Artisti simili / Deezer**. `deezer.similarArtists=false` | Ricerca per nome e affinità per ID catalogo, secondo superficie | **KEEP** consenso di rete separato |
| **Artisti simili / Last.fm**. `lastfm.similarArtists=false` | `artist.getSimilar` con nome artista, dipende dalla chiave dell'integrazione | **KEEP** consenso di rete separato |
| **Brani popolari / Deezer**. `deezer.popularTracks=false` | Identificatore artista o ricerca per nome, poi catalogo dei brani | **KEEP** consenso Pages |
| **Anteprime / Deezer**. `deezer.previews=false` | Catalogo e URL di clip. La selezione può consumare rete | **KEEP** scelta di contenuto e rete |
| **Consigli / Deezer**. `deezer.recommendations=false` | Catalogo esterno per album o playlist. L'affinità artista fornisce i seed quando disponibili | **KEEP / AUTO** il consenso resta separato. La raccolta automaticamente ignora fonti inaccessibili |
| **Info artista / Last.fm**. `lastfm.artistInfo=false` | `artist.getInfo`, nome artista, chiave del servizio. Backup quando il server manca di bio o tag | **KEEP / FALLBACK** opt-in in Metadata |
| **Artwork / Cover Art Archive**. `coverartarchive.artwork=false` | MBID release/release-group e, per raccomandazioni abilitate, batch recording → release ListenBrainz. Dipende da un'identità adatta | **KEEP / FALLBACK** artwork proprio, copia locale, poi backup abilitati. Search riusa la cache recording esistente |
| **Artwork / Deezer**. `deezer.artwork=false` | Nome artista e titolo album, matching controllato prima di usare la cover | **KEEP / FALLBACK** backup consentito, cache e retry limitati automatici |
| **Artwork / Radio Browser**. `radiobrowser.artwork=false` | Nome o URL della stazione per scegliere il logo | **KEEP / FALLBACK** nessun lookup per una stazione con immagine propria |
| **Testi / LRCLIB**. `lrclib.lyrics=false` | Titolo, artista e metadati disponibili per il lookup, dopo i testi della libreria | **KEEP / FALLBACK** consenso Metadata |
| **Ricerca / Deezer / MusicBrainz**. `deezer.search=false`, `musicbrainz.search=false` | Query ai tipi scelti, con MusicBrainz pubblico o host proprio. I risultati parziali restano disponibili | **KEEP** sorgenti revocabili direttamente nella schermata Ricerca |
| **Dove cercare nella libreria**. `settingsSearch.searchScope='server'`, alternativa `client` | Server riceve la query nella modalità server. L'indice locale serve la modalità client e il fallback offline | **ADVANCED** preferenza dietro Avanzate. I filtri rapidi `resultScope='all'`, `sourceIds=null`, `entityTypes` restano nella ricerca |
| **MusicBrainz / Indirizzo server**. `settingsSources.serverUrls.musicbrainz`, assente | Sceglie la base per le chiamate autorizzate. Check connessione esplicito, senza cambiare consenso | **ADVANCED** già nei dettagli sorgente. Il valore resta intatto |
| **AudioMuse / server URL, token, Connessione**. `audiomuse.byServer` con URL vuoto e `isEnabled/isAuthenticated=false`, token in keystore | `/api/health` per verifica e `/api/similar_tracks` con ID nativi. La funzione dipende dal servizio configurato sul server attivo | **KEEP / AUTO** configurazione necessaria. Non c'è un toggle di ranking. La similarità è selezionata quando la connessione esiste, saltata altrimenti |
| **Autoplay**. `settingsPlayback.autoplayEnabled=true` | Riempie coda con sorgenti autorizzate e disponibili. Modifica il comportamento di ascolto | **KEEP** Player e Queue |
| **Autoplay esterno (sperimentale)**. `externalAutoplayEnabled=false` | Autorizza suggerimenti MusicBrainz/ListenBrainz e uso Bridge per audio compatibile. Dipende da Bridge, rete, output e policy della coda | **KEEP** visibile con Bridge configurato. Una scelta salvata resta sempre revocabile. Fuori da queste condizioni il percorso è inattivo |
| **Bridge / URL, token, connessione**. Keystore `externalStreaming`, assente | Verifica Bridge ed endpoint `/v1` per preparazione compatibile e sessioni audio. L'account e l'host sono necessari | **KEEP** in Connessioni. La configurazione non attiva Autoplay esterno |
| **Riprendi brani lunghi**. `resumeLongTracksEnabled=true` | Memoria della posizione secondo policy esistente; nessun nuovo endpoint | **KEEP** comportamento |
| **Qualità Wi‑Fi, cellulare, download**. `wifiStreamQuality=original`, `cellularStreamQuality=high`, `downloadQuality=high` | Parametri di transcodifica dove supportata. Dati e spazio possono cambiare | **KEEP** scelta di costo e qualità. Nessun nuovo default |
| **Codec Opus**. `preferredCodec=mp3`, opzione Opus | Adatta richiesta al server transcodificante quando dispositivo e adapter supportano Opus | **ADVANCED** dietro Avanzate in Player. Valori storici ancora letti |
| **Svuota cache streaming**. Nessuna preferenza | Operazione di manutenzione locale con conferma | **ADVANCED** dietro Avanzate. Stessa conferma |
| **Crossfade, loudness ed equalizzatore**. `crossfadeSeconds=0`, `crossfadeAlways=false`, `loudnessNormalization=false`, `loudnessPreampDb=0`, `equalizerEnabled=true`, curva piatta e custom assente | Mix e volume locali, guadagni server dove disponibili. Modificano il suono | **KEEP** controlli di ascolto |
| **Sincronizza coda / Chi sta ascoltando**. `queueSyncEnabled=true`, `serverNowPlayingShelfEnabled=true` | Endpoint del server per salvataggio/lettura della coda e attività attuale, solo con supporto del server | **KEEP** privacy del server |
| **Sincronizza all'avvio / Auto-download / Solo Wi‑Fi**. `syncOnAppStart=true`, `autoDownloadNewSongs=false`, `downloadOnWifiOnly=true` | Catalogo e download dal server attivo, con costi di rete e archiviazione | **KEEP** scelte esistenti |
| **Organizza Home, dimensioni e visibilità shelf**. `homeShelfVisibility={}`, `homeShelfOrder={}`, `homeShelfLength=standard`. `homeServerSectionsEnabled=true` storico | Ordine e visibilità locali. Le shelf esterne seguono la propria autorizzazione | **KEEP** composizione Home. Il valore storico del gruppo server resta letto |
| **Aspetto e controlli Player visibili**. `settingsAppearance`, `showVolumeSlider/showJumpButtons/showPlaybackSpeed=false`, `showRating=true` | Impostazioni di presentazione. Background, densità, forma, accenti e accessibilità restano gestiti da Aspetto | **KEEP** scheda Aspetto separata |
| **Downloaders / host, chiavi e preferenze slskd**. Config e credenziali per server. In `downloaders.byServer[serverId].slskd.preferences`, formato `auto`, bitrate minimo 0 e precedenza agli slot liberi attiva | Servizi self-hosted, invio titolo/criteri e operazioni di acquisizione. Le scelte influenzano download reali | **KEEP** area Connessioni, configurazione necessaria |
| **Diagnostica sviluppatore / Labs**. Nessun nuovo flag | Diagnostica descrive lo stato. Il consenso Song Radio è in Pages. Il controllo CF è nell'account | **ADVANCED** diagnostica in gruppo proprio. Home non ha un master Labs né un menu sperimentale vuoto |

## Risoluzione automatica e compatibilità

Il resolver esamina l'identità **richiesta** dalla funzione chiamante. Un
MBID artista già noto può corroborare un recording mancante. Un MBID
recording già noto può corroborare l'artista. Gli ID già pronti evitano
chiamate. MusicBrainz usa il client configurato, i crediti, l'edizione,
la durata e gli identificatori disponibili. Un'ambiguità pubblica
esplicita non viene sciolta con un lookup autenticato. Per un recording
ListenBrainz servono corrispondenza di titolo, credito e nome della
release. Il release MBID restituito non viene scritto nelle entità.
[Contratto ListenBrainz Metadata](https://listenbrainz.readthedocs.io/en/latest/users/api/metadata.html#get-1-metadata-lookup/)

Il lookup autenticato legge la stessa autorizzazione salvata per account.
Verifica ancora server, username e token prima e dopo il fetch, e interrompe
una richiesta pendente al cambio account, cambio server o revoca. Lo
username non è un parametro della GET. Il token è nell'header e non
entra nella cache. Il formato di cache v2 esclude le precedenti risposte
indistinte v1 e memorizza solo evidenza pubblica corroborata per
traccia, tag e durata. Errori di rete e lookup autenticati non vengono
salvati come identità. Il cambio username e il logout azzerano soltanto
i consensi di lookup e CF legati all'account, con CF già azzerato nella
baseline. Sostituire il token richiede di riattivare il solo lookup
autenticato, perché la credenziale può appartenere a un altro account.
Il valore storico resta valido per un account e una credenziale invariati.
Nessuna migrazione Redux e nessun nuovo default o consenso.

Discovery, CF, mix, ranking e artwork continuano a usare i rispettivi
broker e cache. In Home, il seed della libreria senza MBID non innesca
un nuovo lookup. Dopo un singolo brano, le autorizzazioni preesistenti
External Autoplay e Song Radio permettono ora di identificare anche un
seed di libreria senza recording MBID. La sola autorizzazione Labs
permette di inviare l'ID e non avvia un lookup per nome, anche se il
seed arriva da un catalogo esterno. Artist Radio e la coda nativa
conservano i propri contratti.

Accorpare metadata sharing, CF, submission e usi delle sorgenti
amplierebbe le autorizzazioni. Un eventuale consenso comune e un eventuale
default esterno per nuovi utenti richiedono una decisione esplicita
con finalità, dati e revoche definiti prima dell'implementazione.

## Verifiche sorgente

- 73 regressioni mirate in 9 suite. Coprono account o consenso assenti,
  revoca e cambio account/server, token sostituito, MBID già noto,
  identificazione pubblica o autenticata, risposta ambigua e provider
  irraggiungibile. Le Settings verificano stato di espansione accessibile,
  revoca senza Bridge e conservazione della preferenza di codec.
- Jest completo, 454 suite e 3.876 test superati con `--forceExit`.
  TypeScript, Expo lint, architecture 8/8, `git diff --check` e verifica
  inversa della patch engine superati. I test di rete usano fixture.
