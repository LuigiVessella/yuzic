# Single Worktree + Single Test APK — 4 dicembre 2026

**SINGLE WORKTREE + SINGLE TEST APK — PARTIAL: installazione verificata su Mi MIX 2S.**
Collaudo visuale/riproduzione del proprietario ancora da effettuare.

## Stato operativo

Unico checkout: `C:/Users/vesse/Progetti/yuzic`, branch `feature/6c-studio-ui`.
6B → 6C resta PASS, senza ripetere il merge. 6B storica conservata a
`031fd4fa`; 6C.0/6C.1 e il fix Repeat One/All sono antenati del ramo operativo.
6C.2A Qwen è preservata nel commit `ba2032b1` (5 file: Search/Library,
due regressioni e report), sopra `a9c9728c`. Nessuna modifica funzionale
aggiunta a player, consensi, provider o reporting.

## Protezione e rimozione standard

Backup esterno: `C:/Users/vesse/Progetti/yuzic-preservation-20261204-single/`.
Snapshot iniziale verificata SHA-256: principale pulito, 2.377 file ignorati
(4.346.248.103 byte prima della deduplica); secondario 5 file delta e 38
ignorati (5.113.021 byte). Sorgenti tracciati 6C.2A archiviati separatamente,
bundle Git verificato e relativo manifest SHA-256. Cache riproducibili del
principale escluse e lasciate intatte.

Tutte le voci ignorate residue del secondario, incluse dipendenze, route
generate e log, sono conservate fuori dai checkout tramite spostamento
atomico; file utili verificati SHA-256, cache ricostruibili escluse dagli hash
su precisazione del proprietario. Manifest `ignored-relocation.json` e
percorso cache in `removal-ready.json`; nessuna duplicazione della cache.
Prima della rimozione: commit completo, nessun delta o file non tracciato/
ignorato residuo; prova `removal-ready.json`. Rimozione con
`git worktree remove`, senza force/clean/reset. Successivo switch del
principale a `feature/6c-studio-ui`, senza creare worktree o branch.

## Gate automatici nel checkout principale

Jest mirati: **145 suite / 1.313 test PASS**; completo: **450 suite / 3.825
test PASS**. Route/TypeScript, lint, architecture **8/8**, patch-package e
diff check **PASS**, senza modifiche alle allowlist.

Il primo typecheck e unused-export gate includevano i sorgenti di riferimento
del vecchio export `build/6c-review-export-20261204/package/src`. L’intero
export è stato archiviato, senza cancellazioni, nel backup esterno sotto
`review-export-20261204`; successivi typecheck e architecture PASS.
Il Jest mirato iniziale aveva tutti i test PASS ma restava aperto per handle
pendenti: processo completato interrotto, recheck `--forceExit` exit 0. Anche
il completo exit 0 segnala un worker terminato forzatamente. Log iniziali e
recheck conservati; nessuna modifica applicativa per silenziare i gate.
Il gate Qwen pregresso riporta 450 suite / 3.825 test (non 448 suite).
Log correnti in `build/single-test-20261204/`.

## Unica APK corrente e Samsung

Candidata prevista: `6C-test-r1`, package `com.arinora.rawarr.test`,
certificato Test esistente, stessa versione/code; builder ufficiale.
Il puntatore locale `build/current-test-apk.json` identificherà l’unico
artefatto corrente dopo la verifica, senza cancellare APK o manifest storici.
Builder ufficiale: **BUILD SUCCESSFUL**, input a commit `90ea19ef443539c191a2e405da1fc6134f5f0633`.
Artifact: `build/Yuzic-Test-2.19.1-lv.1-fase-6C-test-r1-arm64.apk`. Versione `2.19.1-lv.1-test`, codice **59**.
SHA-256 APK prodotta e verificata (non ancora installata):
`b9a80c8619ae6054c51be4af8923da862eb38804eb07909c67f50b64658cc19a`.
Certificato SHA-256 Test invariato:
`fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`.
Manifest/package/firma e ARM64 standalone verificati; nessun dev launcher.
Bytecode DEX conferma helper Repeat Media3 OFF chiamato dall’engine e
contratto occurrence nativo/JS. Bundle JS release rigenerato dai sorgenti
6C consolidati; input protetti e file temporanei builder ripristinati byte
per byte. Nessuna modifica di versione/identità.

Samsung SM-S9420: collegamento ADB passato offline prima del controllo
finale del target. Nessuna installazione avviata. Riconnessione al precedente
endpoint fallita, nessun device o servizio mDNS rilevato. Richiesta al
proprietario la riconnessione USB/debug Wi-Fi; firma e package dell’APK Test
precedente sono già verificati compatibili. La r2 resta installata.

Ripresa: verificare nuovamente modello/seriale, eseguire il controllo e
l’installazione con `build/single-test-20261204/install-candidate.ps1` sul
transport effettivo, poi rileggere package/versione/hash. Nessun nuovo build
o gate JS richiesto se i sorgenti restano identici. Nessun ascolto avviato.
Destinazione esclusiva Samsung SM-S9420; solo `adb install -r`, preservando
dati/preferenze. Nessun ascolto reale o modifica dei consensi.

6C resta in sviluppo: 6C.2B Artist/Album e verifica visiva/riproduzione del
proprietario sono gate separati. Nessun push, tag o release.

## Installazione su Mi MIX 2S — 4 dicembre 2026 (ridirezione del proprietario)

Il proprietario ha reso disponibile il **Mi MIX 2S** al posto del Samsung
offline: «c'è il mi mix 2s per installare l'ultimo apk prodotto». La
destinazione esclusiva Samsung decade per questa installazione; nessun'altra
modifica al flusso.

- Target ADB: `192.168.1.34:42499`, `product:polaris model:Mi_MIX_2S`, stato
  `device` (autorizzato), debug Wi-Fi.
- APK installata: `build/Yuzic-Test-2.19.1-lv.1-fase-6C-test-r1-arm64.apk`
  (la più recente prodotta), commit `90ea19ef`, dirty=false.
- Comando: `adb -s 192.168.1.34:42499 install -r …` → **Success** (streamed).
  Solo `-r`: dati/preferenze preservati, nessuna disinstallazione/clear.
- Verifica post-installazione: `pm path` →
  `/data/app/~~00IFFqpfNvuhZxT525AudQ==/com.arinora.rawarr.test-…/base.apk`;
  `sha256sum` on-device =
  `b9a80c8619ae6054c51be4af8923da862eb38804eb07909c67f50b64658cc19a`,
  identico all'APK prodotta e al manifest JSON. `versionCode=59 minSdk=24
  targetSdk=36`, package `com.arinora.rawarr.test`, certificato Test invariato.
- Nessun nuovo build e nessun gate JS ripetuto: sorgenti identici al commit
  verificato. Nessun ascolto reale avviato, nessuna modifica a consensi.

Resta pendente il collaudo visivo/riproduzione del proprietario sul dispositivo
(Repeat One/All, ricerca/libreria 6C.2A, dettagli 6C.2B) come gate separato.

## Build + installazione 6C-test-r2 (creative visual pass) — 4 dicembre 2026

Il proprietario ha autorizzato build + install sul Mix per rendere visibile il
creative visual pass (SOURCE PASS / VISUAL PENDING, delta non committato).

- Prerequisito builder: `npm prune --omit=dev --ignore-scripts` (APK standalone
  senza dev launcher); le dev deps erano state ripristinate per i gate JS.
- Builder ufficiale `tools/fork/build-apk.ps1 -Channel Test -Phase 6C-test-r2`:
  **BUILD SUCCESSFUL** (2m 32s). Input commit `90ea19ef`, **dirty=true** (il
  creative pass è nel working tree): build Test di sviluppo, lecita con delta
  locale. File nativi temporanei del builder ripristinati byte per byte
  (nessun delta residuo su app.json/build.gradle/manifest/strings).
- Artifact: `build/Yuzic-Test-2.19.1-lv.1-fase-6C-test-r2-arm64.apk`.
  SHA-256 `a638e3b25c3c69b77929c8aae31f1c949c5556cd6f4cb79e22ba0f7abc23158f`,
  versione `2.19.1-lv.1-test`, codice **59**, certificato Test invariato
  `fac61745…`, package `com.arinora.rawarr.test`, ARM64 standalone.
- Installazione: `adb -s 192.168.1.34:42499 install -r …` → **Success**
  (Mi MIX 2S, dati preservati). Verifica on-device: `sha256sum` base.apk =
  `a638e3b2…` identico a APK/manifest; `versionCode=59 minSdk=24 targetSdk=36`.
- Puntatore `build/current-test-apk.json` aggiornato a 6C-test-r2
  (`sourceDirty:true`, installed/installedSha256 r2).
- Gate JS del delta creative già verdi prima della build: mirati 48/363,
  completo 451 suite/3.826 test, tsc/lint/architecture 8/8/diff puliti.

Ora sul Mix è visibile il creative pass: Quick Picks a copertina, ripresa in
evidenza, Library a card mosaico, Search a pillola. Il collaudo visivo del
proprietario su questa r2 è il gate VISUAL che chiude (o rimanda) il pass.

## Installazione dell'ultima APK sul Samsung — 8 dicembre 2026

Richiesta del proprietario: «controlla ultimo apk prodotto e installa su
samsung». Il Samsung SM-S9420 è tornato online via ADB Wi-Fi
(`192.168.1.36:41387`, m1q); due endpoint stale restano offline e non sono
stati usati.

- **Ultima APK prodotta** (ricerca ricorsiva in `build/`, non solo root):
  `build/6c31-apk/Yuzic-Test-2.19.1-lv.1-fase-6C.3.1-test-r1-arm64.apk`
  (06/12), SHA-256
  `f6597bbcdbd99f409b87375f0651f94cdda4ad6f305410fc2cbd59dbbd0209da`,
  versionCode 59, commit `90ea19ef` dirty=true, certificato Test invariato.
  Corrisponde al puntatore `build/current-test-apk.json` (aggiornato da una
  sessione successiva al creative pass).
- Nota di trasparenza: un primo controllo non ricorsivo aveva individuato la
  6C-test-r2 come «ultima»; installata per errore sul Samsung, è stata
  **subito sostituita** dalla 6C.3.1-test-r1 nello stesso passaggio. Sul
  Samsung prima c'era la 6B-test-r2 (`5e352ad8…`).
- `adb -s 192.168.1.36:41387 install -r …6C.3.1-test-r1…` → **Success**
  (dati preservati). Verifica on-device: `sha256sum` base.apk =
  `f6597bbc…` identico a APK/manifest/puntatore; `versionCode=59 minSdk=24
  targetSdk=36`.
- Puntatore aggiornato: `installedDevices` ora include Mi MIX 2S e Samsung
  SM-S9420, stesso artefatto corrente 6C.3.1-test-r1.

Il collaudo visivo/riproduzione del proprietario resta il gate pendente su
entrambi i dispositivi.

## Build + installazione A1-test-r1 (TASK A1) — 8 dicembre 2026

Richiesta del proprietario: «genera apk ed installa». L'APK contiene il delta
TASK A1 (diagnostica H1 del Bridge, cooldown per motivo, ordinamento dello
stato di discovery) sopra la stessa base `2.19.1-lv.1` non committata.

- Prerequisito builder: `npm prune --omit=dev --ignore-scripts` (le dev deps
  erano state reinstallate per i gate JS; `expo-dev-client`/`expo-dev-launcher`
  presenti avrebbero fatto rifiutare la build). `typescript` resta perché
  dipendenza di produzione. Ripristinate dopo la build.
- Preflight `build-apk.ps1 -CheckOnly`: `Ready: com.arinora.rawarr.test,
  2.19.1-lv.1-test, versionCode 59, signer fac61745…`. Richiede Node in `PATH`
  (`Initialize-ForkNode` non lo trova da solo su questa macchina).
- Builder ufficiale `tools/fork/build-apk.ps1 -Phase A1-test-r1
  -OutputDirectory build/a1-apk`: **BUILD SUCCESSFUL in 3m 53s** (920 task,
  38 eseguiti / 882 up-to-date). Log `build/a1-build.log`. Input commit
  `90ea19ef`, **dirty=true**: build Test di sviluppo, lecita con delta locale.
  File nativi ripristinati byte per byte (`git status` su `app.json` e
  `android/` pulito). Nessun commit, tag, branch o bump di versione.
- Artifact: `build/a1-apk/Yuzic-Test-2.19.1-lv.1-fase-A1-test-r1-arm64.apk`.
  SHA-256 `a45ba17573f089b87ee424b3841eb92d0bc99e75e8d4482118f93d52b5dbe410`,
  identico nel manifest JSON; versione `2.19.1-lv.1-test`, codice **59**
  (invariato: Android consente l'aggiornamento a codice uguale), certificato
  Test `fac61745…`, package `com.arinora.rawarr.test`, ARM64 standalone.
- Gate A1 già verdi prima della build: Jest completo 460 suite / 3.939 test,
  `tsc --noEmit` 0 errori, eslint pulito sui file toccati,
  `architecture:check` 8/8, `git diff --check` pulito.
- Dispositivo: solo il **Samsung SM-S9420** è raggiungibile, sulla nuova porta
  ADB Wi-Fi `192.168.1.36:33057` (la `41387` della r1 è stale). Il **Mi MIX 2S**
  non risponde più a `192.168.1.34:40229`: serve una nuova porta mostrata dal
  telefono, e il codice di associazione è interattivo, quindi non automatizzabile.
- `adb -s 192.168.1.36:33057 install -r …A1-test-r1…` → **Success**
  (streamed, dati preservati, nessuna disinstallazione).
- Verifica on-device: `sha256sum` di `base.apk` = `a45ba175…` identico a
  APK/manifest/puntatore; `versionCode=59 minSdk=24 targetSdk=36`,
  `versionName=2.19.1-lv.1-test`, `lastUpdateTime=2026-12-08 12:13:46`.
  Avvio `am start …MainActivity` → processo vivo (pid 11555), nessun
  `FATAL EXCEPTION`/`AndroidRuntime` nel logcat recente.
- Puntatore `build/current-test-apk.json` aggiornato ad A1-test-r1 con
  `previousPhase`/`previousSha256` della 6C.3.1-test-r1 conservati.

Sul Samsung è quindi installato il client che deve interpretare l'H1. Il gate
pendente è il collaudo del proprietario: **con il Bridge attivo ancora
single-candidate** l'APK deve comportarsi come la 6C.3.1-test-r1 (nessun
campo H1 richiesto, nessun secondo resolver lato client); lo stato "sorgenti
esauriti" distinto da "identità non risolta" e i cooldown per motivo si
vedono davvero solo dopo il deploy di H1 sul Bridge.

## Build + installazione A2-test-r1 (TASK A2) — 8 dicembre 2026

- Diagnosi: il rilascio a ~1 s da `ready` per *Amica (con Madame)* viene da
  `bridge source evidence outcome=incompatible reason=artist-mismatch`
  (15:33:04.266, `explicit=false`), non dal Bridge e non da un intent superato:
  `FEATURE` accetta `con` solo tra parentesi quadre, quindi il titolo richiesto
  non dichiarava il co-credito che un'altra fonte ripete come `(feat. Madame)`.
- Correzione: il confronto dei crediti ammette anche lo spelling dichiarato dal
  titolo (`statedTitleCredit`); titolo mostrato, tempi, attesa e logica di
  rilascio invariati.
- Gate A2 verdi prima della build: Jest completo 460 suite / 3.951 test,
  `tsc --noEmit` 0 errori, `architecture:check` 8/8, eslint pulito,
  `git diff --check` pulito; con il solo fix disattivato le due suite
  interessate restituiscono 4 fallimenti, quindi le regressioni lo vincolano.
- Prerequisito: `npm prune --omit=dev --ignore-scripts` (il builder rifiuta un
  APK standalone con `expo-dev-client`/`expo-dev-launcher` installati), poi
  preflight `-CheckOnly`.
- Build: `tools/fork/build-apk.ps1 -Channel Test -Phase A2-test-r1
  -OutputDirectory build/a2-apk` → BUILD SUCCESSFUL in 3m 36s, identità Test
  invariata (`com.arinora.rawarr.test`, `2.19.1-lv.1-test`, versionCode 59,
  signer `fac61745…`), commit `90ea19ef`, dirty. Artefatto SHA-256
  `ee767bff…`; dev deps ripristinati subito dopo (`npm install --include=dev`).
- Dispositivo: durante la build il Samsung è caduto dal bus (porta `43847`
  rifiutata, `33057` e `43847` in timeout 10060); riattivato il debugging
  wireless del telefono sulla porta `192.168.1.36:35673`. Il **Mi MIX 2S** non
  era presente, quindi l'APK è andato solo sul Samsung.
- `adb -s 192.168.1.36:35673 install -r …A2-test-r1…` → **Success**
  (streamed, dati preservati, nessuna disinstallazione).
- Verifica on-device: `sha256sum` di `base.apk` = `ee767bff…` identico ad
  APK/manifest/puntatore; `versionCode=59 minSdk=24 targetSdk=36`,
  `versionName=2.19.1-lv.1-test`, `lastUpdateTime=2026-12-08 16:13:51` con
  `firstInstallTime=2026-11-14 16:22:51` invariato, quindi aggiornamento
  in-place e dati dell'installazione precedente conservati. Il sorgente del fix
  è più antico del bundle (modifiche 15:47/15:51, build 16:08), quindi l'APK lo
  contiene.
  Avvio → processo vivo (pid 2672), nessun `FATAL EXCEPTION`/`AndroidRuntime`
  nel logcat recente.
- Puntatore `build/current-test-apk.json` aggiornato ad A2-test-r1 con
  `previousPhase`/`previousSha256` di A1-test-r1 conservati.

Il gate pendente è il collaudo del proprietario su *Amica (con Madame)*: deve
registrarsi `bridge source evidence outcome=compatible` seguito dal handoff, e
il cooldown `incompatible` da 120 s non deve armarsi. Le registrazioni
`bridge source evidence` e `bridge audio ready` non portano ancora `sessionId`
né `occurrenceId`, quindi il correlamento con il lato Hub resta temporale.

## Build + installazione 6C.2B-test-r1 — 11 dicembre 2026

- Scope: incremento 6C.2B (dettaglio Artist/Album e coerenza visiva di Home).
  Diagnosi, modifiche e contratti nel report
  [6C.2B-Artist-Album-Visual-Completion](6C.2B-Artist-Album-Visual-Completion.md);
  qui solo build, installazione e stato del binario.
- Gate verdi prima della build sull'albero di lavoro: `tsc --noEmit`, expo lint,
  Jest 461 suite / 3.957 test, `architecture:check` 8/8, `git diff --check`,
  integrità patch (`expo-router+55.0.13`, `yuzic-engine+1.3.2`, confermate con
  `git apply --reverse --check`). Rieseguiti dopo i commit locali: `TSC`, `LINT`,
  `ARCH` e `JEST` di nuovo verdi.
- Prerequisito: `npm prune --omit=dev --ignore-scripts`, poi preflight
  `-CheckOnly` → `Ready: com.arinora.rawarr.test, 2.19.1-lv.1-test, versionCode
  59, signer fac61745…`.
- Build: `tools/fork/build-apk.ps1 -Channel Test -Phase 6C.2B-test-r1
  -OutputDirectory build/6c2b-apk` → BUILD SUCCESSFUL in 5m 59s. Artefatto
  `Yuzic-Test-2.19.1-lv.1-fase-6C.2B-test-r1-arm64.apk`, 47.961.126 byte,
  SHA-256 `4614dc55d6aa5919b1ee58741b73f5b9b1e9c8e2c1eaac0b8f639f4e95057e7e`,
  commit `a8faf22e` con working tree sporco (le modifiche poi committate come
  `45aa318c`/`63b70edb`/`cdf62cfc`/`bdb9012b`). Dev deps ripristinati subito dopo
  con `npm install --include=dev --ignore-scripts`; `app.json` e i file Android
  `.test` tornati byte identici.
- Dispositivo: il **Samsung SM-S9420** è presente su due trasporti dello stesso
  telefono (IP `192.168.1.36:39087` e USB `RFGL638GZMY`), quindi ogni comando
  successivo usa `-s`; il **Mi MIX 2S** non è collegato e non è stato aggiornato.
- `adb -s 192.168.1.36:39087 install -r …6C.2B-test-r1…` → **Success** (streamed,
  nessuna disinstallazione).
- Verifica on-device: `sha256sum` di `base.apk` = `4614dc55…`, identico ad
  APK/manifest/puntatore; `versionCode=59 minSdk=24 targetSdk=36`,
  `versionName=2.19.1-lv.1-test`, `signatures=[51ed3f60]` (certificato Test
  esistente), `lastUpdateTime=2026-12-11 08:42:43` con
  `firstInstallTime=2026-11-14 16:22:51` invariato → aggiornamento in-place con
  dati conservati. Display 1080×2340 a 480dpi, cioè 360dp di larghezza: il caso
  stretto fra quelli da osservare.
- L'app è stata avviata e portata in foreground (`KEYCODE_WAKEUP`,
  `wm dismiss-keyguard`, `cmd statusbar collapse`, launcher intent). **Nessuna
  verifica funzionale eseguita dall'agente**: l'11 dicembre il proprietario ha
  riservato a sé le prove a schermo, quindi i sette casi del report restano suoi.
- Puntatore `build/current-test-apk.json` aggiornato a 6C.2B-test-r1 con
  `previousPhase`/`previousSha256` di A2-test-r1 conservati.

Il gate pendente resta il collaudo del proprietario, su questo binario:
`Amica (con Madame)`, `Instant Crush`, chip di intenti, Scelte rapide a 360dp,
collage del mix, destinazioni di *Recenti* e artwork di *Ciao Baby* letto
dall'anello Diagnostica.
