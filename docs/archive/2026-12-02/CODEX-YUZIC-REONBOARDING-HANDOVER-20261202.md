# Yuzic Test — Presa in carico del 2 dicembre 2026

> Stato documentale: studio o snapshot storico; pianificazione e stato di allora superati. Per lo stato corrente: [indice](../../README.md) e [roadmap](../../roadmap/current.md). Originale locale conservato: [CODEX-YUZIC-REONBOARDING-HANDOVER-20261202.md](../../../build/CODEX-YUZIC-REONBOARDING-HANDOVER-20261202.md).

## Sintesi

Yuzic offre già ricerca unificata, riproduzione local-first, audio esterno SoulSync e una coda che combina candidati musicali e risorse riproducibili. L'Autoplay esterno resta sperimentale. La 6A.5 ha dimostrato sul telefono il passaggio naturale tra brani esterni durante il blocco e il recupero del reporting dopo una conferma tardiva. Il giro odierno sulla closure-r1 ha provato Artist Radio, due passaggi a suggerimenti esterni e copertine in coda e player. La 6A.6.1 resta aperta sul delta di codice successivo alla build e sui limiti nativi. [Collaudo odierno](../../phases/closure-r1-reonboarding/ANDROID-CHECK-20261202.md)

La baseline più recente installata secondo l'agente Windows è **6A.6.1-closure-r1**. Il checkout contiene una correzione MusicBrainz successiva. Le due revisioni hanno evidenze diverse e possono condividere il commit di base e il versionCode.

## Visione e architettura corrente

- **Music First e Local First.** Il catalogo personale è la prima scelta per la riproduzione. Ricerca e Discovery possono trovare musica esterna. Il resolver usa una corrispondenza affidabile prima di delegare la preparazione audio a SoulSync.
- **Identità, sorgente e sessione.** `MusicIdentity` descrive la registrazione. `RecordingReference` e `PlaybackSession` governano occorrenze e coda logica. La risorsa riproducibile porta URL e header effimeri in memoria. `PlayerBackend` proietta la coda nativa in yuzic-engine. [Architettura](../../architecture.md) · [Continuous Discovery](../../continuous-discovery.md)
- **Bridge.** `prepareBridgeRecording` riusa la risoluzione e la valutazione testuale per Play e Autoplay. `bridgeContinuation` prepara un solo successore esterno e ne governa l'attivazione. `bridgePlaybackReporter` lega tempo ascoltato, media ID, occorrenza, sessione e selezione. Il motore misura durante la sospensione, mentre attivazione, HTTP e generazione della continuazione dipendono da JavaScript. Le sessioni effimere restano escluse dalla ripresa durevole. [Universal Autoplay](../../universal-autoplay.md) · [Contratto client Bridge](../../integrations.md#soulsync-bridge--your-instance-v1)
- **Arte e profilo.** La risoluzione artwork lavora per soggetto musicale con cache positiva/negativa, richieste condivise e retry per guasti transitori. Il modello ascoltatore locale già informa alcune raccomandazioni. L'importazione generale e la riconciliazione della cronologia ListenBrainz sono attività future. [Studio delta](../../design/CODEX-YUZIC-TECHNOLOGY-AND-DELTA-STUDY.md)

## Repository

| Dato | Valore osservato |
| --- | --- |
| Checkout e remote | `origin` LuigiVessella/yuzic e `upstream` yuzicapp/yuzic |
| Branch e HEAD | `feature/soulsync-streaming`, `c272454b4398a9cbad548982824939eb02c5216f` |
| Commit pertinenti | `c272454b` fix gpt & codex 1, `c4139236` preparazione 2.19.0-lv.1, `7bc5036c` rifinitura Studio/playback, `4b566ad8` identità della libreria, `c88c87e7` merge upstream 2.18.0 |
| Stato a inizio audit | 127 file tracked modificati, 1 eliminato (`yuzik-test.zip`), 68 file non tracciati. Il conteggio comprende report e archivi nella radice, oltre a sorgenti e test. |
| Dipendenze risolte | Expo 55.0.23, React Native 0.83.4, Reanimated 4.3.0, yuzic-engine 1.3.2. Media3 1.9.0 da Gradle del motore. |
| Package APK | `com.arinora.rawarr.test`, `2.19.1-lv.1-test`, code 59, min SDK 24, target SDK 36, ARM64. Certificato Test `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`. |

Il working tree comprende modifiche condivise a configurazione Android, Studio, ricerca, identità, provider, playback, discovery, cover, traduzioni e controlli architetturali. Tra i file aggiunti figurano la coda universale e i reporter Bridge, i moduli ListenBrainz per raccomandazioni e artwork, i relativi test e le specifiche Music First. Presenti le patch versionate `expo-router+55.0.13` e `yuzic-engine+1.3.2`. La patch del motore include FFmpeg e build, Android Auto, reti protette, sessioni effimere e campioni nativi. Il manifest dell'archivio cumulativo identifica i 185 percorsi della baseline modificata; il confronto puntuale con il checkout è nello [studio delta](../../design/CODEX-YUZIC-TECHNOLOGY-AND-DELTA-STUDY.md). L'origine dei singoli file è attribuita solo quando documentata. [Configurazione fork](../../../fork.config.json) · [Patch motore](../../../patches/yuzic-engine+1.3.2.patch)

## Contratti operativi e stato Hub

| Componente | Evidenza e confine |
| --- | --- |
| Jellyfin | Catalogo, libreria e audio server, con priorità alle copie locali utilizzabili. L'integrazione con SoulSync importa la cronologia per l'utente Jellyfin configurato. La distinzione tra download completato e importazione Jellyfin è operativamente rilevante. |
| SoulSync e Bridge | Audio integrale preparato come file temporaneo, lease, Range e attivazione. La risposta di reporting distingue cronologia SoulSync, idoneità e consegna ListenBrainz. Quest'ultima richiede log Hub. |
| MusicBrainz e ListenBrainz | MusicBrainz identifica. ListenBrainz fornisce Artist Radio, Similar Recordings Labs, mix, lookup autenticato e cronologia. I percorsi hanno requisiti e consensi diversi. I 503 storici e l'identità parziale possono impedire una richiesta. |
| Deezer e CAA | Deezer contribuisce a catalogo, discovery, preview e backup artwork a seconda dell'uso. CAA fornisce copertine con un riferimento tipizzato. Il 403 della preview 6A.6.1 precedente è distinto dal Play SoulSync. |
| AudioMuse | Similarità acustica su tracce della libreria, vincolata alla configurazione effettiva. Nessuna prova nuova su un'istanza reale. |

I dati Hub riportati nel mandato indicano 251 file, 42 album Jellyfin iniziali e 14 MP3 Rkomi ritaggati come «Taxi Driver». La vista Android riferita mostra 29 album, 251 brani e 57 artisti. SoulSync ha un importatore host con timer di circa 30 secondi e voci pending storiche. Questi numeri provengono da osservazioni diverse. Il consolidamento di directory, l'associazione dei record SoulSync e l'impatto sui vecchi riferimenti richiedono conferma Hub. Durante l'audit non sono stati interrogati né modificati servizi o database privati. [Report provider](../../design/Yuzic-Music-First-Provider-Responsibility-Audit.md) · [Documentazione integrazioni](../../integrations.md)

## Baseline verificata e prove distinte

- **Artefatto.** Calcolati gli hash locali e verificati package e firma. SHA-256 APK `ce8555c10d66e9740ba3d65c7d03a6c230a59820020f5f7b307d1faf47bcc30c`. SHA-256 ZIP `90f0dfdc06e5ac80bc2810e0f34806191fca948a1a3ccc8c1d81f9eb1e2d50ee`. Verificati 185 file dello ZIP contro il manifest interno. [APK](../../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.6.1-closure-r1-arm64.apk) · [Metadati](../../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.6.1-closure-r1-arm64.json) · [Archivio](../../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.6.1-closure-r1-incrementale.zip)
- **Automatici dichiarati per closure-r1.** 442 suite, 3.774 test, TypeScript, lint mirato e otto controlli architetturali, con allowlist. Il lint globale e il whitespace globale hanno le segnalazioni pregresse descritte nel report. Dopo la correzione del mapper sono dichiarate due selezioni Jest da 48 e 50 test, TypeScript e lint mirato. La suite completa post-delta resta da eseguire. [Closure e addendum](../../phases/Yuzic-6A.6.1-Closure-Final-Report.md)
- **Android storico.** Verificati sul dispositivo su release precedenti i tre passaggi 6A.4.1 e il reporting 6A.5. Il recheck della 6A.6.1 precedente ha riprodotto «A Te» via SoulSync con artwork nel player. Sulla closure-r1 l'agente ha verificato byte dell'APK installato e ricerca «Jovanotti» con copertine. Quel riscontro non comprendeva riproduzione e Artist Radio. [6A.4.1](../../phases/Yuzic-Fase-6A.4.1-collaudo-telefono-prova.md) · [6A.5](../../phases/Yuzic-Fase-6A.5-W-report-coordinatore.md) · [6A.6.1 recheck](../../phases/Yuzic-Fase-6A.6.1-android-recheck.md)

## Documenti, problemi e decisioni

Letti i report di fase da 5A a Closure, le regole e i riferimenti di architettura correnti. Nel checkout sono presenti le quattro specifiche Music First e l'handover del 29 novembre con visione, roadmap, contratto, intelligence e UI. L'allegato corrente contiene il mandato testuale. Gli screenshot 2 dicembre citati nel mandato e i report Hub integrali non erano nell'allegato o nella raccolta di screenshot `build` esaminata. Le osservazioni a essi attribuite sono riportate come dichiarate.

- **6A.6.1** ha un gate aperto per APK corrispondente al codice corrente, verifica post-delta, fine integrale e riavvio. Il giro odierno ha verificato il passaggio da candidati in coda a player sulla closure-r1. La notifica tardiva ha un limite distinto. Il mapper album è corretto nel checkout. Il mapper delle tracce MusicBrainz richiede una verifica separata. [Delta](../../design/CODEX-YUZIC-TECHNOLOGY-AND-DELTA-STUDY.md)
- **Consensi.** Decidere se Artist Radio pubblico debba avere un proprio uso oppure un'esplicita informativa e gate di External Autoplay. Chiarire il riuso dell'endpoint ListenBrainz per artwork su recording MBID e l'uso MusicBrainz nella risoluzione d'identità. Nessuna preferenza è stata cambiata.
- **6A.7** richiede la decisione di chiusura o accettazione esplicita dei limiti 6A.6.1, una baseline riproducibile e il via libera del proprietario. Android Auto può partire dallo studio del servizio corrente. Studio 2.0 e 6B hanno perimetri distinti. [Roadmap](CODEX-YUZIC-ROADMAP-REBASE-20261202.md)

Audit del repository in sola lettura, con collaudo Android autorizzato dopo la stesura iniziale. Nessun test automatico rieseguito, APK sostituito, sorgente applicativo o servizio Hub modificato. La prova ha avviato brani reali sul telefono di test e aggiornato la coda.
