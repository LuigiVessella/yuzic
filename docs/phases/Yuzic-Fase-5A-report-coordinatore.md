# Yuzic Test 5A · Report per il coordinatore

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md). Originale locale conservato: [Yuzic-Fase-5A-report-coordinatore.md](../../build/Yuzic-Fase-5A-report-coordinatore.md).

## Stato dell'incremento

Base `feature/soulsync-streaming`, HEAD `c272454b4398`. Confrontati byte per byte tutti i 100 file dell'archivio 4A con il working tree iniziale, con zero differenze. La versione Test e l'identità Android restano quelle esistenti per conservare i dati installati. Il lavoro rimane locale e il Bridge resta al contratto già installato.

- **Riproduzione singola.** `usePlayingCommands` avvia subito la risorsa e conferma la selezione al coordinatore dopo il caricamento della coda. Con Autoplay attivo, `autoplayCoordinator` costruisce un pool di 16 candidati al massimo e mantiene fino a quattro elementi futuri. Soglia di riempimento a tre. La selezione, il server e il sink proteggono le risposte tardive. Pool vuoti e pool esauriti vengono riusati per l'intera selezione.
- **Sorgenti e qualità.** `useRecommendationCandidates` condivide la raccolta con la Home e riutilizza il ranker 4A. Chiama server e AudioMuse con un ID di libreria appartenente al server attivo. Usa Similar Recordings con l'opzione Labs e un MBID esplicito o corroborato dal match locale. Il fallback usa artista e generi di catalogo e in assenza di rete considera i download. La generazione esplicita funziona con una cronologia vuota.
- **Identità e coda.** I segmenti di `PlaybackSession` e `RecordingReference` separano registrazione, contesto, occorrenza e risorsa. Il pool dei candidati non ha un cursore di riproduzione. I primi elementi proiettati nel motore sono brani della libreria. La UI mostra la traccia corrente, le raccomandazioni e il toggle Autoplay condiviso con Impostazioni. Le raccolte continuano a usare avvio, modalità e proiezione esistenti.
- **Resolver e ascolti.** `prepareBridgeRecording` prepara una risorsa senza toccare coda o cronologia. L'avvio esplicito sceglie prima il download o una copia di libreria affidabile, poi il Bridge. Il reporter rimane ancorato ai campioni nativi e alla durata effettivamente osservata. Continua il percorso Bridge → SoulSync → ListenBrainz. Per un replay nella stessa sessione resta la semantica cumulativa esistente.
- **Protezione nativa.** La patch `yuzic-engine+1.3.2.patch` aggiunge `ephemeral` al confine PlayerBackend. Esclude i brani temporanei da snapshot Android, cache dei byte Android e iOS e cache HTTP persistente iOS. Android migra gli snapshot con i vecchi ID Bridge. Su entrambi i sistemi la cache riconosce il prefisso storico per rimuovere le relative voci. La persistenza JS conserva l'ultimo stato di libreria durante la traccia esterna.

Il diagramma e il contratto dei riferimenti sono in [Continuous Discovery](../continuous-discovery.md). I candidati esterni rimangono irrisolti e l'avanzamento che richiede una nuova sessione Bridge resta inattivo. La latenza di circa 23 secondi appartiene alla misura server precedente, su un brano diverso da “Esibizionista”. Una ricerca pubblica MusicBrainz ha restituito due righe esatte tra i primi cinque risultati per quel titolo e artista. Il codice richiede un identificativo già presente o corroborato dal match locale prima di usare Similar Recordings. Una richiesta Artist Radio con tutti i parametri documentati ha risposto HTTP 200 e quattro gruppi sul seed pubblico di prova. Il fallback richiederebbe ancora l'arricchimento dei metadati e filtri di qualità. [MusicBrainz recording search](https://musicbrainz.org/doc/MusicBrainz_API/Search#Recording) · [ListenBrainz Artist Radio](https://listenbrainz.readthedocs.io/en/latest/users/api/core.html#lb-radio).

## Validazione automatica

| Verifica | Esito |
| --- | --- |
| Jest completo, seriale con `--detectOpenHandles` e ultimo giro a 2 worker | Entrambi 431 suite e 3.633 test passati, codice 0, senza opzione `--forceExit`. Il secondo giro ha rilevato un worker che Jest ha terminato per mancata chiusura. |
| Suite mirate | 8 suite e 120 test passati, inclusi seed esterno senza cronologia, disattivazione, pool vuoto, risposta tardiva, persist e coda |
| TypeScript | `tsc --noEmit` passato |
| Lint | ESLint del sorgente passato |
| Architettura | Restano i tre rilievi preesistenti di 3A. `createEngineBackend.ts` supera 400 righe e i due export `resolveQueueFillProvider` e `mapPreviewTrack` sono usati soltanto dai test |
| Patch riproducibile | Applicazione verificata con `git apply` e `patch-package --error-on-fail` |
| Android JVM | 9 test di `BrowseTreeCodecTest` passati, inclusa la rimozione di ID, URL e header temporanei dallo snapshot di ripresa |
| iOS | Lettura del sorgente e verifica applicazione patch. Build e test richiedono un host Apple |

La suite seriale ha atteso dopo il riepilogo e `--detectOpenHandles` non ha identificato l'handle. Una riproduzione isolata di `catalogSync.test.ts` ha superato i 15 test e ha lasciato Jest aperto per più di cinque secondi. Tre fixture creavano QueryClient fuori dal teardown. Dopo aver riusato il helper `client()` esistente, la stessa suite chiude con codice 0 senza intervento sul runner. La correzione riguarda le fixture di test. Il giro completo successivo conserva un avviso di chiusura dei worker, con una seconda causa ancora da isolare.

## Verifica sul dispositivo

Build release ARM64 completata, APK Test firmato installato via ADB. L'hash del pacchetto installato coincide byte per byte con l'artefatto. Il dispositivo è rimasto sulla schermata di blocco dopo l'installazione e l'avvio del processo. Questo ha impedito la prova UI di “Esibizionista”, le verifiche da Home, Ricerca, recenti e album, le prove offline e in tema scuro, il confronto di continuità a schermo spento e lo screenshot. La disponibilità del titolo nella libreria privata resta da verificare sul dispositivo. Nessuna misura nuova di audio o scrobble.

## Prerequisiti per la fase successiva

1. Il Codex dell'hub deve confermare coesistenza, espirazione, idempotenza, cleanup Range e momento di promozione di una sessione successiva, oltre all'identità verificata dell'audio e alla modalità ListenBrainz per ogni occorrenza. Le domande esatte sono nella sezione [Hub contract](../continuous-discovery.md#hub-contract-required-for-external-autoplay).
2. Validare MediaSession, comportamento a processo terminato, riaggancio dell'interfaccia con il servizio vivo e correlazione degli eventi a ogni occorrenza, insistentemente in presenza di skip, repeat, riordino, cambio server, cambio uscita, perdita della rete e avanzamento a schermo spento.
3. Solo dopo le due verifiche, risolvere il prossimo candidato esterno mantenendo una sola preparazione e misurare `POST → ready`, `ready → caricamento`, `fine A → primo audio B`, cancellazioni e risorse inutilizzate. Per la finestra anticipata conviene partire dalle latenze osservate per il dispositivo e la rete e riservare una sola risorsa futura.
4. Per il profilo musicale, associare ogni ascolto a un'identità corroborata e a una chiave di occorrenza. Usare un solo canale di scrobbling per ogni evento, includendo nel dedup gli import da Jellyfin e SoulSync.

## Artefatti

- [APK Test firmato](../../build/Yuzic-Test-2.19.1-lv.1-fase-5A-arm64.apk), SHA-256 `5721c40dff9f60394278742f30f6a2e39e66b599bbc4e4f54d0dbad8883a84fa`.
- [Metadati della firma e della build](../../build/Yuzic-Test-2.19.1-lv.1-fase-5A-arm64.json).
- [Archivio incrementale](../../build/Yuzic-Test-2.19.1-lv.1-fase-5A-incrementale.zip), 117 file verificati contro il working tree, incluso il sorgente 4A cumulativo, i file untracked e la patch del motore. SHA-256 `781e5d425830889b9bcffc8c1842cbc5c469af8d7289de9d13140b6c203fc106`.
