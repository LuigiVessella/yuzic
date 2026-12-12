# P1/P2/P3 · Playback Reliability & MediaSession — 12 dicembre 2026

Branch `feature/6c.2b-details-visual`, baseline iniziale `135a1ab0`. Incremento
richiesto dal proprietario dopo W1. Nessun cambio di branch, versione, tag, push
o merge. W1 non viene riaperta; SoulSync e Bridge server non vengono modificati.
Il catalogo resta nel modello attuale: viene aggiunto soltanto un benchmark.

**Perimetro delle prove:** le fixture JavaScript e i test JVM dimostrano i
contratti esercitati, non il comportamento su Samsung, lock screen, notifica o
Android Auto/DHU. La compilazione di un APK non è un collaudo funzionale.

## P1 — Queue Integrity

### Causa verificata e riproduzione

`resourcesFromPlayerQueue` trattava membership e ordine dello snapshot nativo
come l'intera coda logica. Quando il motore conteneva soltanto la parte già
preparata, i successori logici venivano eliminati. La mappa per `localId`
riutilizzava inoltre la prima risorsa per ogni duplicato, mentre il coordinator
usava direttamente l'indice nativo: con una proiezione ridotta poteva puntare
all'occorrenza sbagliata o attribuire l'evento al brano occupante quello slot.

La regressione automatizzata precedente al fix è conservata in
`build/p1p2p3/p1-red.txt`: **5 fallimenti, 52 pass** sui due moduli interessati.
Comprende coda ridotta locale/esterna, successore esterno, duplicati e snapshot
obsoleto. Un controllo aggiuntivo ha poi impedito la soluzione opposta: una
rimozione nativa di una riga senza riferimento logico deve restare una rimozione,
non essere resurretta soltanto perché un'altra riga ha un riferimento.

### Fix

`playingQueue.projectPlayerQueue`:

- associa ogni elemento nativo a una distinta occorrenza logica, senza aliasing
  dei duplicati;
- conserva la coda intenzionale soltanto quando lo snapshot è non vuoto,
  ordinato, strettamente ridotto e **ogni** riga omessa porta un recording
  reference;
- restituisce `resourceIndices` per mappare la posizione nativa nella coda
  logica;
- lascia vincere code native sconosciute o riordinate e rimozioni di righe non
  referenziate. Gli snapshot vuoti restano transienti nei caller.

`playbackCoordinator` usa quella mappa e verifica anche che la risorsa trovata
abbia il media ID annunciato dall'evento prima di muovere il puntatore.
PlaybackSession resta il proprietario della coda logica; Engine quello delle
risorse preparate; Redux quello della sola proiezione persistibile; Bridge quello
delle sessioni remote.

Test mirati finali: **2 suite, 60 test PASS**, inclusi:

- locale → esterno → locale;
- esterno → esterno;
- duplicati con occurrence differenti;
- coda nativa ridotta e snapshot obsoleto;
- rimozione nativa genuina di una riga non referenziata.

Le suite preesistenti coprono inoltre ended tardivo, occurrence duplicate,
ritorno foreground e reporting attribuito all'occorrenza.

## P2 — Android MediaSession

### Cause e fix nella patch `yuzic-engine+1.3.2`

- Next usava `nextIndex`, che risponde alla ripetizione naturale, invece di
  `skipNextIndex`, che risponde al comando premuto. Ora repeat-one non espone un
  Next che ricarica il brano.
- La costruzione dei comandi aggiungeva quelli disponibili senza rimuovere
  esplicitamente una risposta nativa obsoleta. `MediaSessionTransport.kt`
  calcola una disponibilità pura e rimuove/aggiunge entrambe le spelling Next e
  Previous in modo coerente.
- Un avanzamento manuale o il crossover non notificavano sempre il cambio dei
  comandi. Ora queue edit, avanzamento e midpoint chiamano la stessa
  notifica; append, remove, setQueue e repeat continuano a usarla.
- Previous e PreviousMediaItem non sono sinonimi: il primo può riavviare la
  traccia corrente, il secondo seleziona soltanto un predecessore reale ed è
  disabilitato a indice zero.
- Gli eventi iniziali `setQueue` e selezione controller portano ora il tag
  `occurrence`, come le transizioni successive.

Lock screen, notifica e Android Auto entrano nello stesso `EngineCore` usato dai
controlli nativi. Un successore **già pronto nella coda nativa** abilita Next;
un candidato Bridge **pending**, che esiste soltanto in JavaScript, non abilita
un pulsante finto. Preparazione, attivazione, lease e reporting dei pending
restano dipendenti da JavaScript. Nessun URL, header, cookie o lease Bridge viene
aggiunto alla persistenza.

Test nuovi `MediaSessionTransportTest`: **6/6 PASS**. Suite JVM completa
dell'engine: **10 suite, 55 test, 0 failure/error**. Log in
`build/p1p2p3/p2-green.txt` e `engine-jvm-full.txt`.

## P3 — Android Auto e continuità

La selezione da Auto e i comandi successivi usano la coda nativa e gli stessi
invarianti P2. Il ritorno nell'app continua a passare da adozione/riconciliazione
del backend, con snapshot obsoleti ignorati se una transizione più recente li ha
superati. La correzione P1 evita che una proiezione nativa ridotta cancelli i
successori logici al ritorno.

Restano distinti:

- **background/sospensione JS con servizio vivo:** il nativo può avanzare soltanto
  fra risorse già preparate; l'app riconcilia al foreground;
- **force-stop:** non è una sospensione. Le risorse Bridge effimere non vengono
  resuscitate da URL persistiti;
- **pending esterno:** nessuna promessa di avanzamento autonomo senza JS.

I test host playback/player/external-streaming hanno raggiunto **71 suite, 868
test PASS** prima degli ultimi due casi di sequenza, inclusi nella suite completa
finale. Coprono avanzamento nativo durante sospensione, ritorno foreground,
snapshot superato, coda effimera conservata per identità, ended tardivo e
fallimenti senza perdita dei candidati validi.

## Correzioni documentali verificate

- `DownloadsScreen` contiene soltanto transfer remoti; i file sul dispositivo
  sono in Library → Downloaded.
- Appearance persiste profili multipli e `activeProfileId`; il primo edit del
  profilo default crea e attiva una copia.
- Il broker keyless contiene Deezer, MusicBrainz e Last.fm. LRCLIB resta nel
  registry lyrics, non viene aggiunto al broker.
- Le risorse caricate sono cinque: `en`, `fr`, `it`, `ja`, `zh`; commenti e
  istruzioni sono allineati, senza cambiare feature.

## PERFORMANCE — benchmark riproducibile

Tool in `tools/performance/`, comando e limiti nel relativo README. Ogni taglio
usa un processo Node 22 separato e fixture deterministiche; mapper Navidrome,
persistenza chunkata, condivisione riferimenti e indici sono quelli reali.
Soltanto MMKV nativo e diagnostics sono sostituiti. Non vengono scritte fixture
né cambiato il modello dati.

Misure reali **desktop Node/V8**, non Hermes né dispositivo:

| Tracce | JSON catalogo | JSON.parse | Idratazione lavoro / wall | Indici catalogo / identity | Heap / RSS finale* |
|---:|---:|---:|---:|---:|---:|
| 5.000 | 5,75 MiB | 29,56 ms | 63,14 / 122,29 ms | 6,94 / 16,10 ms | 37,97 / 147,32 MiB |
| 20.000 | 22,97 MiB | 128,09 ms | 225,19 / 288,93 ms | 22,21 / 54,33 ms | 76,46 / 193,82 MiB |
| 80.000 | 91,79 MiB | 611,87 ms | 806,48 / 831,19 ms | 79,68 / 207,92 ms | 230,21 / 372,83 MiB |

\* Include indici e stringhe JSON trattenute dal `Map` che simula MMKV; non è
memoria MMKV nativa. A 80k le tracce occupano 86,74 MiB in 16 chunk; i valori
serializzati dei riferimenti artista/album sono 30,67 MiB, il 35,36% del JSON
tracce. È una proprietà misurata della fixture, non una stima del risparmio di
una normalizzazione.

**Conclusione:** la duplicazione rende una futura normalizzazione candidata a un
benchmark/schema separato. Questo incremento non la implementa, non ne quantifica
il risparmio e non dimostra latency, responsività o OOM safety su device.

Output: `build/p1p2p3/catalog-benchmark.json` e `.md`; smoke ripetibile eseguito
anche sul runner locale corrente.

## Validazione e artefatto

| Gate | Esito |
| --- | --- |
| TypeScript `tsc --noEmit` | PASS — `build/p1p2p3/typecheck.txt` |
| Expo lint | PASS — `build/p1p2p3/lint.txt` |
| Architecture | PASS 8/8 — `build/p1p2p3/architecture.txt` |
| Playback/player/Bridge mirati | PASS 71 suite / 868 test, poi casi sequenza aggiunti |
| P1 mirati | PASS 2 suite / 60 test |
| Engine JVM completo | PASS 10 suite / 55 test |
| Jest completo | **PASS — 466 suite / 4.098 test** — `build/p1p2p3/jest-full.txt` |
| Patch `patch-package --error-on-fail` + reverse-apply | **PASS su entrambe** — `build/p1p2p3/patch-apply.txt` |
| APK Test `P1P2P3-test-r1` | **PASS build e verifica artefatto** — `BUILD SUCCESSFUL in 4m 44s`, 920 task (64 executed, 856 up-to-date) |
| Samsung / lock screen / notifica | PENDING — nessun dispositivo collegato; APK non installata |
| Android Auto DHU | PENDING |
| Force-stop, lease scaduto e reporting su device | PENDING |

Il run Jest riporta exit code 0 e, dopo il sommario, l'avviso `Jest did not exit
one second after...` relativo a handle asincroni; nessun test risulta fallito e
l'avviso non viene trasformato in un device gate né attribuito senza prove ai
nuovi casi, che sono puri.

Nessun PASS device viene dedotto dalle fixture o dalla build.

### Artefatto

- File: `build/p1p2p3-apk/Yuzic-Test-2.19.1-lv.1-fase-P1P2P3-test-r1-arm64.apk`.
- Dimensione: **47.994.174 byte**, ARM64.
- SHA-256: **`9814c0f207a6d63d0af55c46551ce9efe56bc6b4590ebf310e770022d8b1d5c2`**.
- Sorgente: commit `80f66d6f4a56a630187c420e15dcb60f1723f093`, `dirty:false`.
- Package `com.arinora.rawarr.test`, versione visibile `2.19.1-lv.1-test`, code 59,
  firmatario `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`.
- `aapt dump badging` e `apksigner verify --print-certs` confermano identità e
  certificato dopo la copia dell'APK. Manifest: `build/p1p2p3-apk/...json`;
  verifica aggregata: `build/p1p2p3/apk-verification.json`.
- File non tracciati preesistenti parcheggiati soltanto per ottenere il manifest
  pulito e poi ripristinati. `app.json`, Gradle, Manifest, stringhe, package e
  lockfile non presentano modifiche residue. Dipendenze dev reinstallate.
- Dopo il ripristino: patch-package e reverse-check nuovamente PASS su entrambe;
  regressione P1 nuovamente **2 suite / 60 test PASS**.
- `build/current-test-apk.json` punta alla nuova APK con `installed:false` e
  conserva W1 come precedente installazione nota. `adb devices -l` non elencava
  dispositivi: nessuna installazione, dato utente o certificazione runtime.

## Commit e gate finali

Sorgenti dell'incremento: **`80f66d6f` — `Stabilize native playback queues and
media controls`**. Le evidenze dell'APK e della delivery vengono registrate in un
commit documentale separato, senza cambiare il contenuto del binario.

Rimangono obbligatori sul binario specifico:

1. Next/Previous da lock screen e pannello notifica con coda locale → esterna →
   locale ed esterna → esterna, sia con successore pronto sia pending.
2. Le stesse transizioni da Android Auto/DHU in foreground, background e con JS
   sospeso; ritorno nell'app dopo avanzamento nativo.
3. Sessione Bridge scaduta, errore di preparazione senza perdita della coda e
   reporting/scrobble attribuiti all'occorrenza corretta.
4. Force-stop esplicito separato dalla sospensione; nessuna ripresa da URL Bridge
   persistito e nessuna promessa di avanzamento autonomo dei pending.
