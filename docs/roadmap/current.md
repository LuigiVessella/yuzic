# Roadmap corrente — 15 dicembre 2026

Fonte corrente per sequenza, gate e decisioni. Gli snapshot precedenti sono
nell'[archivio](../archive/README.md) e mantengono i risultati osservati allora.
La chiusura amministrativa dichiarata dal proprietario non sostituisce una
prova mancante sul binario specifico.

| Filone | Stato corrente | Prova o prossimo gate |
| --- | --- | --- |
| 6A.6.1 Artwork Reliability | **PASS** | Chiusura acquisita dal proprietario; [Closure finale](../phases/Yuzic-6A.6.1-Closure-Final-Report.md). I precedenti PARTIAL rimangono storici. |
| 6A.7 Final Playback Stabilization | **Sorgenti validati; gate finale r4 da verificare** | [Fixture e patch client](../phases/Yuzic-6A.7-Final-Playback-Stabilization-Report.md). r4 disponibile, hash e firma verificabili; la sola build riuscita non costituisce PASS Android finale. |
| 6B Native Autonomous Playback | **Chiusa per lo scope attuale, con limitazioni note** | [Tre incrementi e r2](../phases/Yuzic-6B-Native-Playback-Report.md): build/install Android PASS, Repeat One/All PASS manuale del proprietario. Next esterno, glitch nero, suspend/recovery estesi, iOS e DHU non certificati da questa chiusura. |
| 6C Studio UI 2.0 | **In sviluppo: 6C.1, 6C.2A e 6C.3/6C.3.1 integrati; 6C.2B a code-complete sul branch** | [Chiusura 6C.3](../phases/Yuzic-6C.3-Closure-20261209.md) — **PARTIAL**: gate JS verdi e APK `A2-test-r1` installato sul Samsung, ma il collaudo device del nuovo feed e dei casi Bridge non è eseguito. [6C.2B Artist/Album e coerenza visiva](../phases/6C.2B-Artist-Album-Visual-Completion.md) — **PARTIAL**: tre commit su `feature/6c.2b-details-visual`, gate automatici verdi e APK `6C.2B-test-r1` installata sul Samsung l'11 dicembre; collaudo a schermo in carico al proprietario. Checkout operativo unico `C:/Users/vesse/Progetti/yuzic`, baseline `develop` dal 2026-12-09; [consolidamento, gate e APK Test](../phases/Yuzic-Single-Worktree-Test-APK-20261204.md). 6B già riconciliata PASS; la verifica visiva reale di 6C.2B resta pendente. |
| Android Auto | **Controlli nativi allineati; collaudo DHU/device pendente** | Next/Previous condividono `EngineCore` con lock screen e notifica; soltanto i successori nativi pronti sono comandabili senza JS. [Report P1/P2/P3](../phases/Yuzic-P1P2P3-Playback-Reliability-20261212.md). Nessuna deduzione di compatibilità dalla sola presenza del servizio o dalle fixture. |
| Studio UI 2.0 — sviluppi successivi | **Oltre Home/Settings: progettazione separata** | [Design e audit](../design/README.md); 6C.1 e 6C.3 integrate, ulteriori redesign richiedono un mandato circoscritto. |
| Music Intelligence, profilo e raccolte unificate | **W1 wish list unificata integrata sul branch (Hub reale); resto oltre Home/Settings e progettazione separata** | [W1 — integrazione Hub reale](../phases/Yuzic-W1-Unified-Wishlist-20261211.md) — **SOURCE PASS**: contratto `/v1/acquisitions` implementato e testato su fixture, gate automatici verdi, nessun Get reale inviato e collaudo device aperto. Nessuna nuova importazione della cronologia né route di reporting. Gli studi e le dipendenze dal feed di contesto restano nel §13 della [chiusura 6C.3](../phases/Yuzic-6C.3-Closure-20261209.md); ulteriori redesign richiedono un mandato circoscritto. |
| Preferiti Universali — raccolta unica e cuore riconciliato | **SOURCE PASS con correzioni · APK sospesa per decisione del proprietario · collaudo device aperto** | [Implementazione e correzioni](../phases/Yuzic-Favorites-Unified-Collection-Implementation.md). La prima stesura e il commit `93f233df` non erano verdi: nove regressioni di comportamento più tre difetti che i gate non avevano misurato — `src/locales/it.json` **non parsabile** (quindi `locales.test.ts` rossa su quel commit), un `ids.deezerId` nel codice di feature e `app/_layout.tsx` fuori budget di forma, questi ultimi due mai eseguiti perché `architecture:check` è una catena `&&`. Ora una sola lettura (`useFavoriteRecord`), un solo scrittore (`useSongFavorite`), Want reso `Bookmark` e non un secondo cuore, marcatore di migrazione persistito e validato. Jest 471 suite / 4.149 test, TypeScript e lint senza output, architecture 8/8 davvero. Commit locale separato su `feature/6c.2b-details-visual`: nessun push, merge, tag o build. |
| P1/P2/P3 — integrità coda, MediaSession, Android Auto | **SOURCE PASS · APK `P1P2P3-test-r1` costruita · collaudi Samsung/DHU aperti** | [Report P1/P2/P3](../phases/Yuzic-P1P2P3-Playback-Reliability-20261212.md): P1 conserva la coda logica davanti a snapshot nativi ridotti senza resurrezione di rimozioni genuine; P2 allinea Next/Previous alla coda preparata e P3 mantiene il confine pending/JS. Jest 466/4.098, engine JVM 10/55 e architecture 8/8 verdi. APK dal commit `80f66d6f`, `dirty:false`, SHA-256 `9814c0f207a6d63d0af55c46551ce9efe56bc6b4590ebf310e770022d8b1d5c2`. Nessun dispositivo collegato: nessuna installazione o PASS funzionale dedotto. |

## Chiusura dell'incremento 6C.3 — 9 dicembre 2026

`feature/6c-studio-ui` è stato chiuso e consolidato su `develop` con
fast-forward: nessun push, nessun merge su `master`, nessun tag. Quattro commit
nell'ordine — feed Home allocato con scoperta contestuale (6C.3/6C.3.1),
diagnostica Bridge H1 e confronto del credito dichiarato dal titolo (TASK
A1/A2), documentazione dei contratti, `-OutputDirectory` nel builder Test — più
il commit di chiusura documentale. Esito **PARTIAL**: verdi TypeScript, Expo
lint, Jest (460 suite, 3.951 test), architecture 8/8, integrità delle patch e
preflight APK; restano aperti il collaudo device del nuovo feed, i casi `Amica`
e `Instant Crush` sull'APK `A2-test-r1`, il Mi MIX 2S fermo a `6C.3.1-test-r1`
e i gate DHU/iOS. Dettaglio ed evidenze in
[Yuzic-6C.3-Closure-20261209.md](../phases/Yuzic-6C.3-Closure-20261209.md).
Prossimo branch proposto: `feature/6c.2b-details-visual` dalla baseline
`develop`, per il dettaglio Artist/Album e la verifica visiva reale.

## Chiusura dell'incremento 6C.2B — 11 dicembre 2026

Il dettaglio Artist/Album e le rifiniture Home derivabili dal collaudo del 6
dicembre sono su `feature/6c.2b-details-visual` dalla baseline `develop`
(`a8faf22e`), in commit locali: nessun push, nessun merge su `master`, nessun
tag, nessun bump. Esito **PARTIAL** con i sorgenti **PASS**: verdi TypeScript,
Expo lint, Jest (461 suite, 3.957 test), architecture 8/8, `git diff --check` e
integrità delle patch confermata con reverse-apply su entrambe. L'APK Test
`6C.2B-test-r1` è costruita in `build/6c2b-apk` — SHA-256
`4614dc55d6aa5919b1ee58741b73f5b9b1e9c8e2c1eaac0b8f639f4e95057e7e`,
`com.arinora.rawarr.test`, `2.19.1-lv.1`/59 e certificato immutati — e
installata l'11 dicembre sull'SM-S9420 con `adb install -r`, con `versionName`,
`versionCode` e firma ricontrollati dopo l'installazione. Il collaudo a schermo
non è eseguito da questa sessione: il 10 dicembre `adb devices` non elencava
telefoni e l'11 il proprietario ha riservato a sé le verifiche visive. Restano aperti i sette gate elencati
nel report — artista esterno `Amica (con Madame)`, `Instant Crush`, chip di
intenti, Scelte rapide, collage del mix, destinazioni di *Recenti*, artwork di
*Ciao Baby* — insieme ai collaudi 6C.3 già pendenti su `A2-test-r1` e ai gate
DHU/iOS. La 6C nel suo insieme non è conclusa. Dettaglio ed evidenze in
[6C.2B-Artist-Album-Visual-Completion.md](../phases/6C.2B-Artist-Album-Visual-Completion.md).
Prossimo mandato annunciato: wish list unificata e continuità di playback, sullo
stesso branch e con commit distinti; lì va risolto dal proprietario il conflitto
fra il divieto di toccare Bridge/SoulSync/engine (6C.2B §6) e gli item di
integrità della coda, MediaSession esterno e Android Auto, che di quel livello
hanno bisogno.

## Integrazione W1 — wish list unificata sul Hub reale — 11 dicembre 2026

Il backend è distribuito (`arrsuite/yuzic-bridge:unified-wishlist-rc2-20261211`)
e l'Android è integrato su `feature/6c.2b-details-visual` dalla baseline
`develop` (`a8faf22e`): nessun nuovo branch, nessun push, nessun merge su
`master`, nessun tag, nessun bump — `2.19.1-lv.1`/versionCode 59 e identità
`com.arinora.rawarr.test` immutati. Esito **SOURCE PASS · APK installata ·
collaudo device aperto · nessun Get reale inviato**. Cinque commit locali
(`05f82362`, `9c1c2e6a`, `2d01e38f`, `e9dca3b5`, `d40ea06c`). Verdi TypeScript,
Expo lint, Jest (466 suite, 4.090 test), architecture 8/8, `git diff --check` e
integrità delle patch confermata con reverse-apply su entrambe. L'APK Test
`W1-test-r1` è costruita da sorgenti puliti (`dirty: false`) in `build/w1-apk/` —
SHA-256 `5a4139acc0532cf77ac5fbbc28b874dcc7d16ee815376edfd260c14d36ae4e8c` — e
installata l'11 dicembre sull'SM-S9420 con `adb install -r`: `versionName`,
`versionCode` e firma ricontrollati dopo l'installazione, `firstInstallTime`
invariato (dati preservati) e `sha256sum` del `base.apk` a bordo coincidente; il
puntatore `build/current-test-apk.json` passa a `W1-test-r1`. La capacità del Hub è
letta da
`GET /v1/health`, mai dedotta dalla presenza della rotta; la chiave di
idempotenza è scritta prima che la richiesta parta e letta indietro dopo un
timeout; un album è un Get per traccia, aggregato sul telefono. Da questo PC
sono verificate le sole due cose possibili senza credenziali: 8447 e 8448
rispondono in HTTPS, health, GET e POST di acquisizione rispondono `401
UNAUTHORIZED`. Dettaglio, contratto e collaudo preparato in
[Yuzic-W1-Unified-Wishlist-20261211.md](../phases/Yuzic-W1-Unified-Wishlist-20261211.md).
Prossimo gate: i sette casi 6C.2B e la singola Get reale sul Bridge di
produzione, entrambi in carico al proprietario; P1/P2/P3 restano da iniziare.

## Preferiti Universali — correzioni completate — 15 dicembre 2026

Mandato di completamento delle correzioni avviate dalla revisione: nessun
reset, nessuna riscrittura dell'architettura, nessuna modifica ai file del
prefetch esterno. Su `feature/6c.2b-details-visual` dalla baseline `develop`:
nessun nuovo branch, nessun push, nessun merge su `master`, nessun tag, nessun
bump — `2.19.1-lv.1`/59 e `com.arinora.rawarr.test` immutati. Esito **SOURCE
PASS · APK non prodotta (sospensione decisa dal proprietario) · collaudo device
in carico al proprietario**.

Nove regressioni di comportamento più tre difetti che nessun log aveva misurato.
Quelle di comportamento: album e artisti preferiti fabbricati come `Song` e messi
in coda, cuore del Player che lasciava la copia esterna salvata o la mostrava
vuota, nessun Get per chi ha solo il Hub, secondo Get offerto mentre un lavoro è
vivo, `CirclePlus` legacy senza cuore nel `RecommendedSection`, doppio cuore nei
fogli esterni. Il più grave dei tre restanti è invisibile ai gate dichiarati:
`93f233df` ha scritto `src/locales/it.json` con `"detail": {` aperto due volte,
quindi **il file non è JSON valido** — `HEAD~1` e `HEAD~2` parseano, `HEAD` no.
Poiché `locales.test.ts` importa quel JSON, la suite era rossa su quel commit e i
suoi gate verde-non-erano. Gli altri due li nascondeva la catena `&&` di
`architecture:check`, che si fermava alla prima violazione: un `ids.deezerId`
scritto a mano nel codice di feature (`provider-branches`) e
`src/app/_layout.tsx` a 404 righe su 400 (`file-shape`), toccato proprio dalle
quattro righe della migrazione. Il primo passa da `ID_FIELDS`, la lista canonica
di `domain/identity/matching`; il secondo riporta `useImageMemoryCleanup` in
`features/artwork`, dove sta la cache che governa.

Ciò che resta come modello: il marcatore `migratedByServer` è un tombstone
persistito (sopravvive alla rimozione del Preferito e a
`clearFavoritesExternalForServer`, sparisce solo con il server) e non una copia
dei Wants; la migrazione è additiva e non tocca `jobRef` né l'idempotenza del
Get, verificato-driving il riduttore reale di `wantsSlice`; la lettura del cuore
è `useFavoriteRecord`, la scrittura `useSongFavorite`, la regola d'identità
`favoritesForIdentity` — `useIsFavoriteReconciled.ts` e `useIsFavoriteSong` sono
eliminati perché erano seconde risposte alla stessa domanda. Un `Want` è
`Bookmark`, non un secondo `Heart`; un solo `Heart` per foglio, vincolato da test.
Le righe della raccolta mista separano `songs`/`albums`/`artists`: premere play
non mette in coda un album.

Gate misurati l'ultima volta dopo ogni correzione, comprese le tre di cui sopra:
Jest **471 suite / 4.149 test** passati, zero falliti; `npx tsc --noEmit` senza
output con sentinella `VERDE` dal ramo `&&`; `npm run lint` senza problemi con la
stessa sentinella; `npm run architecture:check` **8/8**, che per la prima volta
significa che tutti e otto i controlli sono girati davvero, con allowlist
invariata (nessuna nuova entrata, nessuna rimozione). `git diff --check` senza
errori di whitespace. Dettaglio, evidenze e
log in `build/favorites-review/` nel [report di fase](../phases/Yuzic-Favorites-Unified-Collection-Implementation.md).
Un solo commit locale, *«Completa le correzioni dei Preferiti Universali»*, su
`feature/6c.2b-details-visual`; le modifiche del prefetch
esterno (`bridgeContinuation`, `PlayingContext`, `usePlayerSetup` e la loro doc
di fase) restano fuori dal commit e intatte nel working tree.

Prossimo gate, in carico al proprietario: coerenza del cuore fra Home, Discovery,
Search, Album, Artist, Playlist, Coda e Player; riproduzione della playlist
mista; un Get reale dal `RecommendedSection` con solo il Hub; poi la decisione
se rimuovere l'ingresso separato *Desideri*.

## Ingresso in 6B — baseline storica del 2 dicembre

1. Consolidare codice verificato, documentazione corrente e storico in commit
   locali separati, conservando il delta originale e le prove.
2. Verificare il gate finale dell'APK `6A.7-test-r4`: identità, firma, hash,
   corrispondenza con i sorgenti e riscontro operativo riferito proprio alla
   r4. Non riutilizzare il PASS di Ricerca/Next r3 come collaudo r4.
3. Registrare commit di consolidamento, manifest dei sorgenti e artefatti
   immutati come baseline recuperabile.
4. Su indicazione successiva del proprietario, preparare il branch
   `feature/6b-native-autonomous-playback` dalla baseline consolidata senza
   attendere la redazione del verbale. La preparazione non sostituisce il
   gate operativo né definisce il primo intervento nativo.

La r4 locale dichiara package `com.arinora.rawarr.test`, versione
`2.19.1-lv.1-test`, codice 59, certificato Test esistente e SHA-256
`6304abef37a1e8916b5b2b82c1fcf8386041effb0c61ecb6599982da61a4bcb8`.
Metadati e prove originali restano in `build/`. Il gate operativo finale r4
e un mandato che identifichi esattamente il primo delta 6B non risultano nei
documenti inventariati. Il verbale verrà fornito separatamente; il codice
6B non parte per deduzione da uno studio. [Consolidamento](../phases/Yuzic-6A.7-Consolidation-20261202.md).

## Versioning

La versione corrente rimane `2.19.1-lv.1`, codice Android 59, con base upstream
`2.18.0` (`cf891505`). `2.20.0-lv.1` è una possibile
versione futura, non adottata: un nuovo branch non richiede un bump.
Preparare un'eventuale release con il [tooling del fork](../fork-releases.md),
aggiornando insieme package, lockfile, codice Android e note. Nessun cambio
di identità o certificato; nessun tag o rilascio durante il consolidamento.

Alla chiusura del 9 dicembre l'assessment non ha prodotto alcuna azione: nessun
bump e nessun tag, perché `2.19.1-lv.1`/59 è già la copia firmata installata e
verificata, e un tag `*-lv.*` attivo innescherebbe `fork-apk-release.yml` — che
costruisce un artefatto e poi fallisce il controllo di ascendanza da `origin/master`,
non pubblicando nulla ma producendo un rilascio mezzo creato. Nessuno dei tre
scenario (solo consolidamento, tag checkpoint, nuova release) richiedeva il
terzo: i commit sono raggiungibili da `develop` e la storia è lineare.

Nessuna azione nemmeno alla chiusura 6C.2B del 10 dicembre: la build Test di
quel branch riusa `2.19.1-lv.1`/59 e il suffisso `-Phase 6C.2B-test-r1` cambia
solo il nome del file e il JSON delle prove, non package, codice Android o
certificato.

## Decisioni aperte

- Proprietà degli intenti e dell'handoff nativo di una risorsa già pronta;
  mantenere una sola sessione e una sola titolarità del reporting.
- Confine fra ripresa durevole e sessioni Bridge effimere; comportamento con
  JS sospeso, Activity ricreata e processo morto da verificare separatamente.
- Artwork nativo tardivo con soli metadata: studio da isolare, senza
  cambiare URI, playhead o contatore ascoltato; non è il mandato implicito 6B.
- Accettazione DHU/Auto e gerarchie Studio 2.0 hanno gate separati.
- Download SoulSync dichiarato pronto mentre incompleto e file temporanei
  dopo annullamento restano limiti Hub esterni alla patch client 6A.7.

Il rapporto Hub `Yuzic-Hub-6A.7-EndedEarly-Reporting-Correlation.md` non è
presente nel checkout: la diagnosi acquisita resta attribuita al riepilogo
del proprietario, senza inventare ulteriori prove.
