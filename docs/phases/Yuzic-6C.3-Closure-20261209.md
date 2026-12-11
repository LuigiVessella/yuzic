# Chiusura del branch `feature/6c-studio-ui` · incremento 6C.3 / 6C.3.1 + TASK A1 / A2

**Data:** 9 dicembre 2026 · **Branch:** `feature/6c-studio-ui` → `develop`
**Esito:** **PARTIAL** — chiusura *amministrativa* del branch (commit, documentazione,
consolidamento locale su `develop`), **non** PASS funzionale della fase 6C.

## 1 · Identità del branch

| Elemento | Valore |
| --- | --- |
| Branch di lavoro | `feature/6c-studio-ui` (unico dal 4 dicembre, worktree del repo principale) |
| Branch di base | `develop` (punta locale e remota `c4139236`, *Prepare Yuzic Test 2.19.0-lv.1*) |
| Commit iniziale | `90ea19ef` — *Establish single operational checkout and Test APK workflow*; è il dodicesimo commit sopra `c4139236`, quindi il consolidamento su `develop` porta con sé anche i dodici commit 6B/6C precedenti del branch, documentati nei report del 4 dicembre e non riaperti da questa chiusura |
| Incrementi | `3f34c38f` Home feed + scoperta contestuale (6C.3 / 6C.3.1) |
| | `b0c54782` diagnostica H1 e credito dichiarato nel titolo (TASK A1 / A2) |
| | `e4aa2eb1` documentazione dei contratti |
| | `e07a150c` `-OutputDirectory` nel builder Test |
| | commit di chiusura (documenti e indices) — è la punta di `develop` dopo il fast-forward del 9 dicembre, e quindi il commit finale del branch |
| Parentele verificate | `git rev-list --left-right --count develop...HEAD` = `0 16` → `develop` era antenato stretto, consolidamento in fast-forward, nessun conflitto; `git merge-base --is-ancestor develop master` = vero e `git diff develop master` vuoto → `master` contiene `develop` e ne ha lo stesso tree |
| Stato remoto (`git ls-remote`, sola lettura, 9/12) | `origin/develop` = `c4139236` (allineato al locale), `origin/master` = `f8afa777`, `origin/feature/studio-ui` = `7bc5036c`; **`feature/6c-studio-ui` non esiste su `origin`** — il branch di lavoro non è mai stato spinto. **`origin` non ha alcun tag** |
| Tag | l'ultimo tag raggiungibile è `2.18.0`, che viene da `upstream` (`git describe --tags HEAD` = `2.18.0-25-ge07a150c`); **nessun tag `-lv.N` è mai esistito**, nemmeno per la release `2.19.0-lv.1` (`f8afa777`, 26 novembre 2026), che quindi non ha seguito la convenzione di `docs/fork-releases.md` |
| Versione nel manifest | `2.19.1-lv.1`, codice Android **59**, package `com.arinora.rawarr.test` (`fork.config.json` porta identità, codice e firma) |

## 2 · Obiettivo dell'incremento

Portare la Home da un insieme di shelf che chiedevano dati propri e si
ripetevano, a un **feed allocato** con scoperta contestuale a chip
(6C.3 / 6C.3.1), e chiudere i due task ponte aperti dal collaudo: leggere la
diagnostica H1 del Bridge e non rilasciare una sorgente già pronta perché il
titolo richiedente dichiara da solo il proprio co-credito (TASK A1 / A2).

La fase 6C **non** è conclusa: questo incremento copre Home e Settings
(6C.1 + 6C.3) e la ricerca/libreria integrate in 6C.2A. Restano **6C.2B**
(dettaglio Artist/Album) e la verifica visiva reale contro il mockup.

## 3 · Cosa è davvero completato

**6C.3 · feed allocato.** `useHomeFeed` consuma le shelf esistenti e
`allocateHomeFeed` assegna gli item per priorità editoriale (Scelte rapide →
Recenti → Consigliati → Mix → Scoperta → Libreria), con riempimento a cascata
dai candidati inutilizzati; rimosse `MostPlayedAlbums`, `RecentlyAdded` e
`SetAsideAlbums`; aggiunti `PickCard`, `HomeMoodBar`, `ContextDiscoveryFeed`,
`LibraryAlbumShelf`, `SettingsDisclosure`, `homeGrid`.

**6C.3.1 · chip di contesto.** Registro intents (`contextDiscovery`), query
tag LB Radio e collaborativa MusicBrainz (`collaborativeQuery`, solo RAM,
scopata per account e consenso), `contextRanking` con gate su evidenza tag di
recording o release-group, `settleCatalogueSearch` che conserva i risultati
delle gambe riuscite senza dichiarare completa la ricerca, `QueryKeys.ContextDiscovery`
escluso dalla disidratazione su disco, un request/s condiviso e cooldown su 429.

**TASK A1 · diagnostica H1.** `attemptCount` / `rejectedReasons` /
`fallbackLevel` opzionali lato client; esito `incompatible` = «sorgenti
esaurite» invece di «identità non risolta» quando l'Hub non ha ancora
delegato H1; cooldown per motivo (120 s `incompatible`, 45 s `unmatched`,
nessuno per i transitori) che non si arma mai su abort, senza toccare
`lastBridgeLookupAt`.

**TASK A2 · credito dichiarato.** Un co-credito che il titolo richiesto scrive
da sé («Amica (con Madame)») **corrobora** la sorgente invece di
contraddirla; restano rifiuti l'ospite dichiarato solo dalla sorgente, un
ospite diverso, solo/live/remix. Titolo mostrato, attesa e percorso di
rilascio invariati.

**Tooling e documenti.** `build-apk.ps1 -OutputDirectory build/<sotto>` per
le sole build Test senza sovrascrivere l'artefatto; `docs/architecture.md`,
`docs/integrations.md`, `docs/universal-autoplay.md` aggiornati ai contratti
reali; quattro documenti di design (tra cui
`docs/design/6C.3-Home-Feed-Reconstruction.md`) e le chiavi di localizzazione
en/it/de/fr/es.

## 4 · File toccati (sintetico)

135 file tra `90ea19ef` e HEAD; il commit di chiusura ne aggiunge altri 7
documentali (142 totali).

| Area | File |
| --- | --- |
| `src/features` | 84 — di cui 40 sotto `features/home`, poi recommendations, settings, theme, search, library, player, playback, downloads, external-streaming |
| `src/providers` | 24 — `integration/externalStreaming` (client H1), `integration/listenbrainz` (LB Radio tag, collaborative, created-for), `integration/musicbrainz` (mapping e ricerca), `registry/contextDiscovery`, `registry/collaborativeDiscovery`, `registry/settleCatalogueSearch`, `registry/homeDiscovery`, `contracts/Capabilities` |
| `src/locales` | 5 · `src/components` 4 · `src/state` 3 · `src/domain` 2 · `src/app` 1 |
| `docs` | 11 (7 contratti/indici aggiornati, 4 design doc nuovi) |
| `tools` | 1 (`tools/fork/build-apk.ps1`) |
| **Test** | **35 file `*.test.ts(x)`** |
| Nuovo / rimosso | 35 file aggiunti, 3 rimossi (`MostPlayedAlbums`, `RecentlyAdded`, `SetAsideAlbums`) |

## 5 · Gate automatizzati

Si applicano all'albero consolidato (HEAD dopo i quattro commit). Node
portable in `.local/node-v22.23.5-win-x64`, dev dependency ripristinate dopo il
prune richiesto dalla build APK.

| Gate | Comando | Esito |
| --- | --- | --- |
| diff whitespace | `git diff --check 90ea19ef..HEAD` | **PASS** (vuoto) |
| TypeScript | `npx tsc --noEmit` | **PASS** (exit 0, log vuoto) |
| Lint | `npm run lint` (expo lint) | **PASS** (exit 0, nessun output) |
| Jest completo | `npx jest --ci` | **PASS** — 460 suite / **3.951** test, exit 0, 116 s |
| Architecture | `npm run architecture:check` | **PASS** — 8/8 ok, allowlist invariate (3 file-shape, 2 test-only-exports) |
| Integrità patch | `tools/verify-patches.sh` + `git apply --reverse --check` | **PASS** — 2/2 patch applicate (`expo-router+55.0.13`, `yuzic-engine+1.3.2`) |
| Preflight APK | `tools/fork/build-apk.ps1 -Channel Test -CheckOnly` | **PASS** in stato pruned (identity, signer `fac61745…`, codice 59) |

Note di fedeltà. Il commit di chiusura tocca solo markdown, quindi i numeri
sopra restano la misurazione valida dell'albero. Il conteggio Jest reale è **3.951**, non i 3.925
riportati nel documento di design: su quel totale si sono aggiunti i test A1/A2
dopo quell'ultima misurazione. E `tools/verify-patches.sh` eseguito con un
`bash` a PATH ridotto (senza `dirname`) stampa *«No patches/ directory —
nothing to verify»* e **esce 0**: un PASS vacuo, non un PASS. La verifica ha
senso solo con coreutils nel PATH o controllore equivalente — è il motivo per
cui il check è riportato qui con entrambe le modalità.

## 6 · Stato dispositivo / artefatto (livello 3 ≠ livello 4)

| Artefatto | SHA-256 | Dispositivo | Collaudato? |
| --- | --- | --- | --- |
| `6C.3-test-r1` | `f1a4c8a6…` | Mi MIX 2S | navigazione Home/Scoperta/dettagli verificata il 6/12 |
| `6C.3.1-test-r1` | `f6597bbc…` | Mi MIX 2S | nessun crash all'avvio; feed contestuale **non** collaudato |
| `A1-test-r1` | `a45ba175…` | Samsung SM-S9420 | caso `Instant Crush` non riaperto dopo il fix |
| `A2-test-r1` | `ee767bff…` | Samsung SM-S9420 | installato `adb install -r` (Success), hash sul dispositivo corrispondente, `firstInstallTime` invariato, processo vivo senza FATAL/AndroidRuntime; **collaudo del caso `Amica` non ancora effettuato dal proprietario** |

Nessun gate JS attestato verde autorizza a dichiarare PASS APK, device o
Android Auto. L'ultimo APK installato è l'`A2-test-r1`, che contiene l'intero
albero di questo branch. Il **Mi MIX 2S è fermo a `6C.3.1-test-r1`** e quindi
non ha né A1 né A2.

## 7 · Limiti noti e regressioni aperte

**Gap visivi osservati sul Mi MIX 2S** (ricognizione del 6 dicembre, ancora
aperti perché non si sono ripetuti i passi in UI senza una build che li
contenga): copertina di *Madreperla* due volte nel collage del mix; *Ciao
Baby* con la superficie neutra; titoli/crediti troncati nelle Scelte rapide;
*Più ascoltati* e *Da riascoltare* non visibili in fondo alla Home; *Recenti*
apre la raccolta generica ordinata per «Più recente», che include artisti oltre
ad album e playlist; chip mood disabilitati indistinguibili da quelli attivi,
senza motivo dichiarato.

**Lato Bridge.** L'Hub **non ha ancora delegato H1**: la risposta continua a
non esporre `attemptCount`/`rejectedReasons`/`fallbackLevel`, quindi il
raffinamento A1 resta speculativo in produzione. I record diagnostici del
Bridge non portano `sessionId`/`occurrenceId`, quindi due tentativi sulla
stessa resource non si distinguono dal log. L'APK release non scrive in
logcat: la prova viene dalla schermata **Diagnostica** in app.

**Debiti ereditati, non risolti da questo branch.** 6A.7 r4 non ha mai avuto
conferma del proprietario su quel binario; per la 6B restano non certificati
Next esterno, glitch nero, suspend/process-death estesi, iOS e DHU; la
riproduzione Android Auto non è mai stata verificata su head unit (gate
separato e ancora aperto).

## 8 · Gate Android / device / DHU pendenti

1. Collaudo dell'intento contestuale su dispositivo reale: latenza, qualità
   percepita e tasso di play restano ipotesi misurate solo come pool ammesso.
2. Ripetere la ricognizione Home sui 360/390/412 pt, con font amplificato,
   TalkBack e contrasto, su una build che contenga A1 e A2 anche sul Mi MIX.
3. Collaudo del caso `Amica (con Madame)` sull'APK `A2-test-r1` già installato.
4. Misura del `Instant Crush` dopo A1/A2 (attesa, esito, eventuale cooldown).
5. Gate DHU / Android Auto con head unit reale.
6. Verifica iOS del nuovo feed: la ricognizione del 6 dicembre e gli APK sono
   solo Android, quindi nessuna prova su iOS per 6C.3/6C.3.1.
7. Riaprire il confronto del credito quando l'Hub comincerà a esporre gli
   `externalIds` della risorsa risolta: oggi `identityStatus` resta
   `unverified` e tutta la corrobrazione passa dal titolo.

## 9 · Dipendenze dall'Hub

Il comportamento multi-candidato del Bridge è responsabilità del server, non
del client: il task di deploy Hub H1 + test della cascata audio è stato
rimosso dal lato app perché il server non è operativo in questo ambiente. Le
misure di fallback, tentativi ed esaurimento sono richieste all'Hub, che deve
anche esporre lo stato dell'adapter SoulSync. Resta un limite server non
client-side: SoulSync dichiara un download `ready` prima che l'import in
libreria sia completo e può lasciare file temporanei dopo l'annullamento.

## 10 · Valutazione versionamento (nessuna azione eseguita)

Nessun bump di versione, nessun tag, nessuna release. Lettura di
`docs/fork-releases.md` come autorità.

| Scenario | Cosa significa | Valutazione |
| --- | --- | --- |
| **A — soli commit di consolidamento** | `develop` avanza, `package.json` resta `2.19.1-lv.1`, codice 59 | **Coerente.** Nessuna release dichiarata; la Test app continua a installarsi con `-r` senza perdere dati. Nessun CI innescato (niente push) |
| **B — tag checkpoint** | `git tag checkpoint/…` locale, non spinto | Possibile ma **non serve**: i commit sono raggiungibili da `develop` e la storia è lineare. Un tag checkpoint ha senso solo per un lavoro in un worktree separato |
| **C — nuova release fork** | `2.20.0-lv.1` con `prepare-release.ps1` | **Non ora.** La release richiede un master pulito con note completate e gate funzionali chiusi: qui 6C è in corso, il collaudo device è aperto, e `2.20.0-lv.1` era un'ipotesi nella roadmap, non una decisione approvata |

**Base upstream** invariata: `2.18.0` / `cf891505`.

**Precedenti, verificati piuttosto che assunti.** `origin` non porta alcun tag:
esistono tre file di note (`docs/releases/2.18.0-lv.1.md`, `2.19.0-lv.1.md`,
`2.19.1-lv.1.md`) e nessuna delle release corrispondenti è mai stata taggata.
`2.19.0-lv.1` è arrivata su `master` come commit (`f8afa777`, 26/11) senza tag;
`2.19.1-lv.1` esiste nel manifest perché il bump è avvenuto dentro `c272454b`
(*fix gpt & codex 1*), non con `prepare-release.ps1`, e non ha né commit di
release né tag. Le sue note dicono peraltro *«Android device and authenticated
live bridge playback are pending»* — che è esattamente lo stato di questa
chiusura: il file descrive una versione dichiarata pronta che pronta non è, e
prima di qualsiasi release futura va ripresa insieme ai gate del §8.

**Rischio di pubblicazione involontaria**: pushando un tag che matcha `*-lv.*` parte
`fork-apk-release.yml`, che ricostruisce l'APK e crea una draft release. Il
lavoro di questo branch è su `develop`, quindi il workflow fallirebbe il
controllo «HEAD discendente da origin/master» — non pubblicherebbe nulla, ma
producendo comunque un artefatto. Un tag `checkpoint/*` non matcha il filtro.
Commit e merge **locali** non innescano nulla.

## 11 · Perché PARTIAL

Il delta è coerente, attribuibile al mandato, e verde su tutti i gate
applicabili su Windows. Ma l'oggetto funzionale non è collaudato: il feed
contestuale non ha mai avuto un play reale misurato su dispositivo, i fix A1/A2
sono installati senza che il proprietario abbia riaperto i casi, metà della
flotta Android è ferma a una build senza quei fix, e i gate DHU/iOS/TalkBack
sono aperti. Dichiarare PASS significherebbe confondere «i test JS passano» con
«l'utente può usare la Home». Chiusura amministrativa **sì**, fase 6C **no**.

## 12 · Rimane per completare la 6C

1. **6C.2B** — dettaglio Artist/Album e la verifica visiva reale contro il
   mockup (`docs/studio-ui.md`).
2. Chiusura dei gap visivi del §7 (collage duplicato, troncamenti, Recenti →
   raccolta generica, chip disabilitati non spiegati).
3. Collaudo device del feed allocato e degli intenti, su entrambe le flotte.
4. Decisione del proprietario sulla scoperta Deezer per Mood Discovery
   (servono prove, non una implementazione silenziosa).
5. H1 lato Hub deployato, poi re-test del percorso multi-candidato. *(Aggiornato
   2026-12-11: la prima metà è compiuta — l'immagine oggi in esecuzione porta la
   patch — resta il re-test dal telefono, che questo branch non esegue.)*

## 13 · Dipendenze della futura Unified Wishlist

Il sistema Wants/Get esiste (`docs/architecture.md` §8) e la wish list
unificata che lo attraversa non può essere costruita prima che questo branch
sia stabile perché eredita da qui quattro cose:

- **identità delle proposte.** Un pick contestuale è un MBID esterno, e
  `selectIsWanted(localId)` è chiave su un id locale: senza matching verso la
  libreria sincronizzata una wish list unificata non sa se una proposta è già
  un want o già arrivata. `findArrivedWants` è presence-based e riutilizza
  `matchToLibrary`, quindi dipende dall'indice di libreria, non dalla coda.
- **registry delle azioni.** La riga "want" deve arrivare da
  `features/entity-actions/registry` per gli enti esterni come per i locali, e
  la scoperta contestuale è il primo posto in cui un'azione di salvataggio
  nasce su un entity che non è nel database locale.
- **l'azione «allarga i criteri»** era esclusa esplicitamente dalla 6C.3.1 e
  appartiene alla stessa famiglia di intenti; la cache collaborativa in RAM e
  la sua revoca al cambio di account/consenso sono il modello che la wish list
  dovrà seguire, non un dettaglio della Home.
- Lato downloader: SoulSync non ha un endpoint album e la sua wish list accetta
  un brano alla volta (`docs/integrations.md`), quindi una wish list unificata
  che prometta album deve passare da `features/downloaders/albumByTracks.ts`,
  e non può usare `POST /api/v1/wishlist/process`, che ritenta l'intera lista.

> **Aggiornamento 2026-12-11 — la dipendenza è soddisfatta.** Il backend della
> wish list unificata non è più soltanto simulato: l'Hub in produzione esegue
> l'immagine `arrsuite/yuzic-bridge:unified-wishlist-rc2-20261211` (commit hub
> `0b4bd91`, fix `f289f94`, schema SQLite v3), che espone l'API di acquisizione su
> `/v1/acquisitions`, documentata in [`docs/integrations.md`](../integrations.md), e
> conserva H1 insieme al percorso di streaming. Il rapporto di rilascio lato Hub
> riporta 47 test Python e un'acquisizione reale seguita fino a Jellyfin: prova
> dichiarata dal Hub, non raccolta da questo checkout. L'integrazione Android è
> arrivata dopo questa chiusura, su `feature/6c.2b-details-visual` con mandato
> proprio: la riga «want» passa da `features/entity-actions/registry`, un album è un
> Get per brano con chiavi distinte aggregate sul telefono, e il processore globale
> della wishlist continua a non essere chiamato. Resta valido ciò che questo
> paragrafo sosteneva: l'arrivo è presence-based e dipende dall'indice di libreria,
> non dalla coda.

## 14 · Prossimo branch

Dalla baseline `develop` post-consolidamento: `feature/6c.2b-details-visual`
per il dettaglio Artist/Album e la verifica visiva reale, tenendo dentro lo
stesso branch il re-test dei casi `Amica` e `Instant Crush` su una build che
porti anche il Mi MIX 2S allo stato corrente. Le decisioni di release restano
in sospeso finché il collaudo device non è chiuso.
