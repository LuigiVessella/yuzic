# Yuzic Test — Fase 6A.6.1 Closure

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md). Originale locale conservato: [Yuzic-6A.6.1-Closure-Final-Report.md](../../build/Yuzic-6A.6.1-Closure-Final-Report.md).

## Esito storico prima dell'ultimo collaudo

Il primo giro aveva verificato implementazione, APK e ricerca esterna.
Artist Radio, coda e riproduzione hanno ricevuto la loro prova nel giro
conclusivo riportato in fondo al documento.

## Correzioni applicate

- Separati l'MBID della registrazione, l'identità della release e il
  riferimento Artwork. Artist Radio conserva `release.mbid` come identità
  dell'album e usa `caa_release_mbid` per la copertina solo quando ListenBrainz
  riporta anche un `caa_id` positivo. L'MBID del release group resta tipizzato
  come tale; non viene trattato come release. La copertina non cambia
  l'identità della registrazione né l'audio selezionato.
- La risoluzione Artwork ritenta una volta, dopo il backoff di cinque minuti,
  solo finché una superficie osserva ancora la copertina. Le richieste restano
  condivise; il timer si annulla all'unmount, alla revoca della sorgente o
  quando l'app va offline. Errori temporanei non diventano miss negativi.
- Conservata la corrispondenza CAA esatta per release/release-group e limitato
  il fallback Deezer agli album con metadati corroboranti. Aggiunta una
  regressione per cache MMKV positiva dopo il reload del resolver.
- Aggiornati [architecture.md](../architecture.md) e
  [integrations.md](../integrations.md), inclusi il limite di aggiornamento
  tardivo della MediaSession e l'endpoint ListenBrainz usato per l'artwork.

Il codice dimostra due difetti di affidabilità: l'identità Artwork poteva
finire al posto dell'identità della release e un errore temporaneo non
innescava un nuovo tentativo mentre la superficie restava montata. **Non è
dimostrato che uno dei due sia la causa esatta del difetto osservato sul
telefono**: l'osservazione live attuale riguarda una voce di libreria distinta
dalle raccomandazioni esterne.

## Verifiche automatiche

| Verifica | Esito |
| --- | --- |
| Test Artwork/raccomandazioni mirati | **PASS** — 7 suite, 56 test |
| Jest completo (`jest --runInBand`) | **PASS** — 442 suite, 3.774 test |
| TypeScript (`tsc --noEmit`) | **PASS** |
| ESLint sui file modificati | **PASS** |
| Otto controlli architetturali | **PASS** — cicli, export inutilizzati, rami provider, forma file, unsafe, console, shim, export test-only |
| `git diff --check` sui file di questa correzione | **PASS** |
| `git diff --check` globale | **FAIL preesistente** — righe vuote con trailing whitespace in `patches/yuzic-engine+1.3.2.patch`; il file era già modificato nel worktree. Non l'ho riscritto |
| Verifica patch engine (`git apply --reverse --check -- patches/yuzic-engine+1.3.2.patch`) | **PASS** |
| ESLint globale | **FAIL preesistente** — `build/fase-6a4.1-hermes-regex.js:1` (`no-var`) e `tools/fork/test-workflows.cjs:6` (`__dirname`); entrambi i file sono invariati |

`npm run lint` non è stato eseguibile: il Node temporaneo disponibile contiene
un'installazione npm incompleta (`MODULE_NOT_FOUND` per
`npm/lib/commands/run-script.js`) e `npx` non è disponibile. Ho eseguito
direttamente ESLint; la verifica mirata è pulita e quella globale segnala solo
i due problemi preesistenti sopra elencati.

## Verifica reale Android e prove residue

- **APK installato:** ADB ha rilevato un dispositivo. Package
  `com.arinora.rawarr.test`, versione `2.19.1-lv.1-test`, versionCode `59`.
  L'APK estratto dal dispositivo e quello locale
  `Yuzic-Test-2.19.1-lv.1-fase-6A.6.1-arm64.apk` sono identici: 47.889.358 byte,
  SHA-256
  `6d7c01faae714cbd86f78756f765a631d0538a2f20b4b2cd6b5399f9b6d349c5`.
- **Ricerca Android:** cercando `Jovanotti` in “All sources” sono comparsi
  risultati come “A Te — Jovanotti · Safari”, “Buon Vento” e “Come Musica”,
  con copertine visibili. Nel pannello filtri risultavano selezionati Deezer e
  MusicBrainz; Song, Album e Artist erano inclusi. Le opzioni di “A Te”
  esponevano “Play preview”, coerente con il percorso esterno Deezer e il suo
  audio preview. Non ho modificato filtri, consensi o preferenze.
- **Impostazioni osservate in sola lettura:** Cover Art Archive e Deezer
  Artwork sono attivi; Radio Browser e LRCLIB sono spenti. Autoplay ed
  External Autoplay sono attivi. ListenBrainz risulta connesso, ma il consenso
  “Identity lookup” è spento. Nelle Pages sono attivi Similar artists
  (ListenBrainz e Deezer), Popular tracks e Previews Deezer; Song Radio
  ListenBrainz è spento, con informativa che invia un recording ID a
  ListenBrainz Labs. Song Radio OFF blocca Similar Recordings Labs, non Artist
  Radio: la conclusione precedente che li trattava come un unico percorso era
  errata. Nessun interruttore è stato cambiato.
- **Voce in riproduzione:** l'elemento già presente era “Esibizionista”,
  “Unknown Artist”, in pausa. Mini-player mostrava il placeholder verde, non
  una copertina; MediaSession riportava la stessa descrizione e coda di un
  elemento. È il caso di libreria locale indicato in precedenza, non una
  raccomandazione Artist Radio.
- **Riproduzione/coda:** con autorizzazione esplicita ho avviato “Play preview”
  su “A Te”. Il player è fallito prima dell'audio:
  `ExoPlaybackException: Source error`, causa
  `HttpDataSource.InvalidResponseCodeException: Response code: 403`.
  Dopo l'errore MediaSession aveva metadata null e coda vuota; la UI mostrava
  “No song playing”. L'azione ha quindi sostituito la precedente coda di un
  elemento (“Esibizionista”, in pausa) e non l'ho ripristinata. La preview
  Deezer è classificata `preview`, non scrobbleable; il possibile reporting
  della traccia uscente era incluso nell'autorizzazione, ma non ho verificato
  l'esito remoto. Non è partito audio Jovanotti e non è stato generato uno
  scrobble della preview. Non ho provato altri brani.
- **Ancora da verificare:** Artist Radio reale, coda esterna riuscita,
  player completo con audio, riavvio e aggiornamento tardivo MediaSession.
- **API live:** la ricerca nell'app ha confermato una risposta catalogo esterna
  Deezer. La documentazione ufficiale ListenBrainz conferma endpoint, parametri
  `recording_mbids`/`inc=release` e struttura annidata dei campi release. Le
  richieste dirette reali a ListenBrainz e Cover Art Archive erano andate in
  timeout; le relative risposte HTTP restano non validate.

La [PlayerBackend](../../src/features/player/backend.ts) non espone un
aggiornamento metadata-only dell'artwork. Una risoluzione tardiva aggiorna le
superfici React montate, ma non una MediaSession già proiettata; aggiornarla
richiederebbe una capacità del motore. Non è stato modificato né ricreato
l'audio per aggirare questo limite.

## Build Test closure-r1 e verifica successiva

L'identificativo `6A.6.1-closure-r1` è stato approvato e la build Test locale
della fork è stata installata:

- APK: `Yuzic-Test-2.19.1-lv.1-fase-6A.6.1-closure-r1-arm64.apk`
- JSON build: `Yuzic-Test-2.19.1-lv.1-fase-6A.6.1-closure-r1-arm64.json`
- Package/versione: `com.arinora.rawarr.test`, `2.19.1-lv.1-test`,
  versionCode `59`, fase `6A.6.1-closure-r1`
- Dimensione APK: `47.891.898` byte
- SHA-256 APK locale: `ce8555c10d66e9740ba3d65c7d03a6c230a59820020f5f7b307d1faf47bcc30c`
- Certificato Test: `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`
- Il JSON registra il commit base `c272454b4398a9cbad548982824939eb02c5216f`
  e `dirty: true`; la build include quindi le modifiche locali non committate.

ADB ha estratto l'APK installato: byte, dimensione e SHA-256 coincidono con
l'artefatto locale. L'app è stata avviata dopo l'installazione. Nella nuova
build la ricerca Android di `Jovanotti` mostra l'artista e `A Te` con artwork
visibile. L'attribuzione del singolo risultato a un provider non è stata
registrata. Questo conferma soltanto la superficie di ricerca: non prova la
risoluzione Artwork di Artist Radio né il passaggio a coda/player.

Dopo l'installazione, senza toccare controlli, sono stati riletti: Cover Art
Archive ON, Deezer Artwork ON, Autoplay ON, External Autoplay ON, ListenBrainz
Identity lookup OFF e ListenBrainz Song Radio OFF. I valori sono rimasti
invariati. La coda è rimasta vuota su richiesta precedente dell'utente; non è
stata riprodotta un'altra traccia e non è stata modificata.

Il `403` della preview Deezer riportato sopra è avvenuto sulla build baseline
6A.6.1. La preview non è stata ritentata sulla closure-r1 e non si attribuisce
quell'esito alla build nuova. Nessun audio è stato avviato durante questa
verifica successiva.

La fase resta aperta: il percorso Artist Radio non è stato verificato dal vivo,
e non sono stati verificati il candidato reale, coda/player, riavvio o
aggiornamento tardivo MediaSession. Il motivo non è Song Radio Labs OFF: vedi
l'addendum, che corregge la conclusione precedente. Nessuna preferenza,
consenso, coda o dato utente è stato cambiato in questa verifica. Non è stato
creato alcun commit o release, né effettuato push/tag/pubblicazione. La build
e gli artefatti sono esclusivamente per la fork `LuigiVessella/yuzic`; nessuna
attività è stata svolta sul progetto upstream.

Artefatti della closure-r1:

- ZIP incrementale cumulativo:
  `Yuzic-Test-2.19.1-lv.1-fase-6A.6.1-closure-r1-incrementale.zip`
  (include il precedente incrementale 6A.6.1 e il manifest interno; SHA-256
  `90f0dfdc06e5ac80bc2810e0f34806191fca948a1a3ccc8c1d81f9eb1e2d50ee`)
- Manifest SHA-256 esterno:
  `Yuzic-Test-2.19.1-lv.1-fase-6A.6.1-closure-r1-SHA256.txt`
  (manifest della consegna closure-r1, non di questa revisione del rapporto).
- Le dipendenze di sviluppo sono state ripristinate con
  `npm install --include=dev`; `package.json` e `package-lock.json` sono
  rimasti invariati e le patch `expo-router`/`yuzic-engine` sono state
  riapplicate.

## Addendum — verifica dei blocker, 2026-12-02

### Artist Radio: flusso e autorizzazioni

- **Attivazione:** `usePlayingCommands.startSingle` parte quando viene avviato
  un brano singolo e Autoplay è attivo. Dopo l'avvio del seed, inizializza la
  selezione e chiama `fillQueueIfLow`.
- **External Autoplay:** `PlayingContext` lo passa a `usePlaybackEngine` come
  `canStageExternal`; `usePlaybackResources.singleCandidates` lo passa a
  `collectForSeed` come `useArtistRadio`. `useRecommendationCandidates` tenta
  Artist Radio solo se i provider precedenti lasciano meno di quattro
  raccomandazioni utilizzabili. Quindi Autoplay ed External Autoplay devono
  entrambi essere attivi. L'ultimo stato letto sul dispositivo era ON per
  entrambi; non è stato riletto in questa verifica perché ADB è tornato
  offline.
- **Song Radio Labs:** `listenbrainz.songRadio` governa solo
  `readRecordingAffinity` / Similar Recordings Labs. OFF non disabilita
  `readArtistAffinity` / Artist Radio. Non è stato cambiato.
- **MBID seed:** `readArtistAffinity` usa prima `song.artist.externalIds.mbid`;
  se manca, chiama `resolveMusicIdentity`. Un artist MBID già presente evita
  MusicBrainz Search: il resolver restituisce subito gli identificativi
  esistenti. Se è presente soltanto un recording MBID, però, il resolver
  restituisce quell'identità parziale e non cerca il MBID artista; il
  successivo Artist Radio resta senza seed ID e non parte. Senza alcun MBID,
  il resolver cerca titolo/artista su MusicBrainz senza consultare
  `musicbrainz.search`. Questo è un divario di gating e informativa già
  identificato nell'audit; non è stato corretto in questo mandato e non è
  stato invocato.
- **Richieste previste:** con l'artist MBID disponibile, il client chiama
  `GET api.listenbrainz.org/1/lb-radio/artist/{artist_mbid}` senza token.
  Se la radio restituisce recording MBID, fa un secondo GET
  `/metadata/recording/?recording_mbids=…&inc=artist%20release`, anch'esso
  senza token. La risposta viene validata e trasformata in
  `RecommendationCandidate`; `candidateSong` conserva recording, release e
  riferimento artwork separati.
- **Informativa:** il testo External Autoplay dice che usa MusicBrainz e
  ListenBrainz per suggerimenti; è una disclosure di provider e finalità.
  Non menziona però l'invio dell'artist MBID né esiste un uso sorgente
  `listenbrainz.artistRadio`. La disclosure `listenbrainz.songRadio` riguarda
  invece l'invio del recording ID a ListenBrainz Labs e non copre questo
  endpoint. Valutazione: **provider/finalità dichiarati; campo inviato e
  separazione dei consensi non sufficientemente specificati**.
- **Interruzione verificabile nel checkout:** con artist MBID mancante e
  recording MBID presente, pipeline ferma alla risoluzione identità parziale.
  Senza identificativi tenta MusicBrainz Search; un errore temporaneo lascia
  l'artist ID irrisolto quando Identity Lookup ListenBrainz è OFF. Con un
  artist MBID valido la pipeline prosegue alla chiamata Artist Radio; senza
  una chiamata live non è possibile dire se ListenBrainz restituisca candidati.
- **Dopo la risposta:** i candidati vengono classificati/rankati; quelli non
  locali diventano pending solo se External Autoplay consente lo staging.
  `BridgeContinuation` prepara il successore con SoulSync e lo attiva al
  passaggio di playback. Nessuno di questi passaggi è stato attivato in questa
  verifica.

Non ho eseguito una nuova richiesta a ListenBrainz: la preferenza External
Autoplay era già ON, ma la relativa disclosure non specifica l'artist MBID e
il proprietario ha vietato nuove trasmissioni prive di autorizzazione. ADB è
risultato `offline` durante `dumpsys package`; il tentativo di riconnessione
ha reso il dispositivo disponibile solo temporaneamente. Non è stato avviato
il client, né modificata la coda, né avviato audio. Non esiste quindi un log
live di Artist Radio da allegare; non invento candidati o risultati.

### Mapper MusicBrainz → Artwork

Il mapper effettivo del checkout era già passato da una cover CAA diretta a un
`CoverSubject` gap. Restava però a propagare il flag MusicBrainz
`cover-art-archive.front` come `archiveFront: true`. `coverBackups.known`
trattava quel flag come una cover CAA già risolta: `MediaImage` costruiva
direttamente `front-250`, senza chiedere il listing CAA. Se l'immagine
restituiva 404, il resolver non vedeva un gap e quindi non provava Deezer.

Il nuovo test end-to-end deterministico ha riprodotto il difetto prima della
correzione: `MediaImage` riceveva
`https://coverartarchive.org/release-group/<id>/front-250`, senza chiamata
listing né lookup Deezer. La correzione minima rimuove `archiveFront` dal
mapper MusicBrainz. Ora il mapper produce un gap esatto e il resolver verifica
il listing:

1. CAA listing 404 (mock locale);
2. fallback Deezer solo se abilitato e con titolo, lead artist, anno e tipo
   release corroborati;
3. `MediaImage` renderizza la URL Deezer risultante.

Un secondo test disabilita CAA e conferma che non viene richiesto; Deezer
abilitato continua a renderizzare la cover corroborata. Test e sorgenti:
[mapAlbum.ts](../../src/providers/integration/musicbrainz/mapAlbum.ts),
[mapAlbum.test.ts](../../src/providers/integration/musicbrainz/mapAlbum.test.ts) e
[musicBrainzAlbumArtwork.test.tsx](../../src/features/artwork/musicBrainzAlbumArtwork.test.tsx).
Sono mock deterministici: **non** attestano un nuovo HTTP 404 reale CAA o una
risposta Deezer live.

### Matrice finale dei criteri

| Criterio | Stato | Evidenza |
| --- | --- | --- |
| Trigger Artist Radio e dipendenza da Autoplay/External Autoplay | **PASS** | Flusso statico ricostruito nei call site; entrambe le preferenze erano ON nell'ultima lettura precedente. |
| Song Radio Labs OFF disabilita Artist Radio | **FAIL** | Non è così: la preferenza governa solo Similar Recordings Labs. La conclusione precedente è corretta in questo addendum. |
| Artist MBID già presente evita MusicBrainz Search | **PASS** | `resolveMusicIdentity` ritorna gli ID esistenti prima del provider. Non è stato verificato un seed reale in questa sessione. |
| Seed reale con artist MBID affidabile | **NOT TESTED** | Dispositivo non interrogabile stabilmente e nessun brano seed selezionato. |
| MusicBrainz Search rispetta `musicbrainz.search` nel fallback senza ID | **FAIL** | Il resolver chiama `searchRecordingCredit` senza leggere quell'uso sorgente. Nessuna richiesta è stata inviata in questa verifica. |
| Disclosure dell'artist MBID a ListenBrainz | **FAIL** | External Autoplay dichiara provider/finalità, non l'identificativo; manca un uso `listenbrainz.artistRadio` separato. |
| ListenBrainz restituisce candidati reali | **NOT TESTED** | Nessuna richiesta live autorizzata/eseguita. I test unitari usano fixture HTTP. |
| `RecommendationCandidate` → `candidateSong` → Artwork | **PASS** | Test unitari mirati; non prova la risposta live del provider. |
| Candidato → Queue → Bridge/SoulSync → Player/Mini Player/MediaSession | **NOT TESTED** | Nessun candidato reale, nessuna modifica coda e nessun audio avviato. |
| Mapper MB → CAA 404 → Deezer corroborato → `MediaImage` | **PASS** | Test d'integrazione con CAA 404 mockato e immagine Deezer effettivamente renderizzata dal componente. |
| CAA disabilitato → nessuna richiesta CAA → Deezer corroborato | **PASS** | Test d'integrazione con sola sorgente Deezer abilitata. |
| Stesso percorso su HTTP CAA/Deezer reali | **NOT TESTED** | Nessuna chiamata esterna durante questa verifica. |
| Correzione mapper installata e verificata su Android | **NOT TESTED** | La closure-r1 installata precede questa correzione; ADB è offline. |
| Preferenze, consensi, coda e reporting invariati in questa verifica | **PASS** | Nessun toggle, coda, playback o scrobble modificato/inviato. |

### Verifiche automatiche dopo la correzione

- **PASS** — Jest Artwork/mapper: 5 suite, 48 test. Comando:
  `node node_modules/jest/bin/jest.js --runInBand src/features/artwork/musicBrainzAlbumArtwork.test.tsx src/providers/integration/musicbrainz/mapAlbum.test.ts src/features/artwork/coverResolution.test.ts src/providers/registry/coverBackups.test.ts src/components/MediaImage.test.tsx`
- **PASS** — Jest Artist Radio/autoplay: 4 suite, 50 test. Comando:
  `node node_modules/jest/bin/jest.js --runInBand src/providers/integration/listenbrainz/recommendations/getArtistRadio.test.ts src/features/recommendations/useRecommendationCandidates.test.tsx src/providers/registry/musicIdentityResolver.test.ts src/features/playback/autoplayCoordinator.test.ts`
- **PASS** — `node node_modules/typescript/bin/tsc --noEmit`.
- **PASS** — ESLint mirato su `mapAlbum.ts`, `mapAlbum.test.ts` e
  `musicBrainzAlbumArtwork.test.tsx`.
- **PASS** — `git diff --check` sui due file tracked modificati e controllo
  whitespace del nuovo test.
- **NOT TESTED** — Jest completo dopo questa correzione; il precedente esito
  442 suite/3.774 test appartiene alla build closure-r1 precedente alla
  modifica del mapper.

### Esiti distinti e decisione

- **MusicBrainz Search 503:** errore storico distinto; nessuna nuova ricerca
  eseguita.
- **Timeout ListenBrainz/CAA:** timeout storici distinti; nessun nuovo
  endpoint contattato.
- **Deezer Preview 403:** errore della preview sulla build baseline, prima
  dell'audio; non è una prova di errore SoulSync.
- **SoulSync Bridge:** nessuna richiesta Bridge in questa verifica.
- **Nessun candidato Artist Radio:** non è l'esito; l'API non è stata chiamata.
- **Audio indisponibile per un candidato valido:** non testato, perché non è
  stato ricevuto né selezionato alcun candidato.

**Esito dell'addendum r1: fase ancora aperta.** Il difetto mapper è corretto nel checkout
e coperto da test locali, ma non è nella APK closure-r1 già installata e non è
stato provato con servizi live. La verifica Artist Radio richiede un seed con
artist MBID verificato e autorizzazione esplicita a inviare l'identificativo
a ListenBrainz; ogni prova successiva che accodi o avvii un candidato richiede
un'autorizzazione separata per brano ed effetto sulla coda.

Non ho rigenerato APK, ZIP o manifest in questo aggiornamento. Il ZIP
closure-r1 esistente **non contiene** la correzione corrente a `mapAlbum.ts`
né il nuovo test; il suo hash resta quello dell'artefatto precedente. Il
manifest closure-r1 non è stato aggiornato e il suo hash del rapporto non
verifica questa revisione. Non sono stati creati commit, tag, release o
pubblicazioni; nessun contributo upstream.

## Ultimo ciclo della Closure, 2 dicembre 2026

La ripetizione su closure-r1 ha già mostrato sette candidati reali Artist
Radio, Successiva, selezione dalla coda e copertine in coda, player e mini
player. Il nuovo giro usa **6A.6.1-closure-r2**, etichetta dell'artefatto per
distinguere i byte della stessa Closure. [Collaudo r1](closure-r1-reonboarding/ANDROID-CHECK-20261202.md)

### Delta e regressione dimostrata

- Il delta preesistente rispetto allo ZIP r1 comprende `musicbrainz/index.ts`
  (flag DTO), `mapAlbum.ts`, i suoi test e il test Artwork di integrazione.
  Il mapper album aveva già rimosso la scorciatoia `archiveFront`.
- `mapRecording` proiettava comunque le tracce tramite `mapSong` e
  `mapRefs.albumRef`. Il vecchio `albumRef` costruiva una cover CAA diretta
  appena presente l'MBID. Due regressioni con CAA abilitato e disabilitato
  hanno riprodotto il difetto con il mapper precedente. [Output regressioni prima della correzione](../../build/closure-r2-artwork-regression-red.log)
- Album e tracce ora condividono `releaseGroupDetails`. Il soggetto exact
  viene risolto tramite il listing CAA soltanto con la sorgente attiva. Il
  backup Deezer richiede il suo consenso e titolo, lead artist, anno e tipo
  corroborati. La fixture senza dati sufficienti resta un placeholder e
  non fa richieste. `mapRecording` sceglie un release group solo se univoco;
  l'ID di recording e quello del gruppo rimangono distinti. I riferimenti
  `releaseIdentity` e `artworkRelease` ListenBrainz restano intatti. Nessun
  endpoint o bypass di consensi è stato introdotto.
  [Mapper](../../src/providers/integration/musicbrainz/mapRefs.ts) ·
  [Test](../../src/features/artwork/musicBrainzAlbumArtwork.test.tsx)

### Quality gate

| Criterio | Stato | Evidenza |
| --- | --- | --- |
| Artwork, Artist Radio, MusicBrainz e policy Deezer | **PASS** | 15 suite, 105 test. [Output](../../build/closure-r2-focused.log) |
| Jest completo | **PASS** | 443 suite, 3.779 test. Il warning sul worker chiuso era presente anche nella 6A.5. [Output](../../build/closure-r2-jest.log) |
| TypeScript e ESLint mirato | **PASS** | Exit 0 per entrambi. |
| ESLint globale | **FAIL preesistente** | La traversata integrale incontra EPERM in `.local/hub-audit-deps/bcrypt`. Escludendo `.local` ritorna i due errori noti nel probe Hermes sotto `build` e in `tools/fork/test-workflows.cjs`. [Output progetto](../../build/closure-r2-eslint-project.log) |
| Otto controlli architetturali | **PASS** | Zero nuove violazioni. Allowlist esistente con tre file-shape e due export di test. |
| Patch native e router | **PASS** | Entrambe verificate con `git apply --reverse --check` e con il normale workflow patch-package del builder. |
| Whitespace mirato | **PASS** | File tracked del delta e test aggiunto senza segnalazioni. |
| Whitespace globale | **FAIL preesistente** | Righe vuote di contesto della patch motore. [Output](../../build/closure-r2-whitespace.log) |

### Build e collaudo

- Builder ufficiale con canale Test e fase `6A.6.1-closure-r2`, base
  `c272454b4398a9cbad548982824939eb02c5216f`, dirty. Package
  `com.arinora.rawarr.test`, versione `2.19.1-lv.1-test`, code 59,
  ARM64. Certificato
  `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`.
- APK SHA-256 `5d7de59a9d72a558271b935f8fed0c0825c739dedf70e2612997bf9f832a7595`.
  Verificati prima dell'aggiornamento l'hash della r1 sul telefono, la firma,
  il package e il codice compatibili. `adb install -r` ha preservato i dati.
  Lo SHA-256 installato coincide con l'artefatto locale.
- ZIP cumulativo SHA-256
  `2de2350e39f4728b78ffc8a6385b9756854321392d4d14dc8b35b7427052358b`.
  194 voci verificate contro il manifest interno, incluse tutte le voci
  della r1. Tutti e quattro i file di configurazione temporaneamente scritti
  dal builder coincidono byte per byte con i file pre-build.
  [Delta esatto rispetto allo ZIP r1](../../build/closure-r2-source-delta.txt)
- [APK ARM64](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.6.1-closure-r2-arm64.apk) ·
  [JSON](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.6.1-closure-r2-arm64.json) ·
  [ZIP](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.6.1-closure-r2-incrementale.zip) ·
  [Manifest esterno](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.6.1-closure-r2-SHA256.txt) ·
  [Build](../../build/closure-r2-android-build.log)

### Matrice Android sulla closure-r2

| Criterio | Stato | Evidenza |
| --- | --- | --- |
| A. Identità e hash installato | **PASS** | Mi MIX 2S, aggiornamento in-place riuscito e SHA-256 installato identico al locale. [Hash letto dal telefono](../../build/closure-r2-android/installed-sha256.txt) |
| B. Impostazioni e consensi | **PASS** | Otto valori osservati identici, inclusi Autoplay generale/esterno ON, Artwork CAA/Deezer ON, Identity Lookup OFF e Song Radio Labs OFF. Nessun consenso o route scrobbling modificati. [Prima](../../build/closure-r2-android/settings-before.log) · [Dopo](../../build/closure-r2-android/settings-after.log) |
| C. Artist Radio reale | **PASS** | «Esibizionista», riga Annalisa da Ricerca. Cache con recording e artist MBID alle 11:48:18.117. Artist Radio riconcilia 7 candidati alle 11:48:19.275. Quattro occorrenze esterne entrano in coda alle 11:48:19.281. «La vita va presa a morsi», «Smile» e «Polaroid» avanzano con tre sessioni Bridge distinte. [Diagnostica](../../build/closure-r2-android/diagnostics.log) |
| D. Artwork nel suggerimento e in coda | **PASS** | «La vita va presa a morsi» e «Smile» hanno già la copertina nella coda iniziale. I riquadri neutri di «Polaroid» e «Un giorno in pretura» si riempiono nella cattura successiva. [Coda](../../build/closure-r2-android/coda.png) · [Coda dopo Next](../../build/closure-r2-android/coda-next.png) |
| E. Successiva | **PASS** | Tap alle 11:48:35.700. Il motore avanza su «La vita va presa a morsi» alle 11:48:38.502. |
| F. Selezione dalla coda | **PASS** | Tap su «Smile» alle 11:48:49.271. Motore a 1.151 ms alle 11:48:55.645. |
| G. Player e mini player | **PASS** | «Smile» conserva la stessa copertina dell'album di coda. [Player](../../build/closure-r2-android/player.png) · [Mini player](../../build/closure-r2-android/mini-player.png) |
| H. Fine naturale | **PASS** | Nessun seek su «Smile». Ultimo campione a 138.176 ms alle 11:51:13.632, «Polaroid» in avanzamento alle 11:51:15.721. Il Bridge ha riconosciuto il report di «Smile» con 141.520 ms, cronologia positiva e modalità `disabled`. Poi «Polaroid» è stata messa in pausa. [MediaSession](../../build/closure-r2-android/player.log) · [Comandi](../../build/closure-r2-android/actions.log) · [Diagnostica](../../build/closure-r2-android/diagnostics.log) |
| I. Riavvio e artwork | **PASS** | Riavvio a freddo dopo la pausa di «Polaroid». PID cambiato, MediaSession vuota e nessuna ripresa spontanea dell'URL effimero. Una nuova ricerca mostra la copertina di «Smile» e quella distinta della versione live. Il test di regressione del resolver verifica separatamente il riuso della cache dopo reload. La ricerca dal vivo da sola non discrimina cache disco e nuova risoluzione. [Dopo riavvio](../../build/closure-r2-android/dopo-riavvio.png) · [Ricerca dopo riavvio](../../build/closure-r2-android/ricerca-dopo-riavvio.png) |
| J. MediaSession e notifica | **PASS** | Metadati di «Smile» e copertina visibile nel controllo multimediale di Android. Il valore `metadata size` passa da 8 a 10 dopo l'handoff e la schermata di sistema conferma l'immagine. |
| J. Artwork risolto solo dopo la proiezione | **NOT TESTED** | Le immagini dei brani avviati erano già visibili nella coda. Il completamento del caricamento nativo di un artwork noto è distinto da un riferimento scoperto da JavaScript dopo il caricamento nativo. |

### Limite MediaSession

Il controllo multimediale del telefono mostra la copertina quando la
risorsa proiettata porta un riferimento utilizzabile. Un riferimento
risolto soltanto in seguito aggiorna le superfici React, mentre il backend
attuale non espone un aggiornamento della sola immagine della risorsa già
caricata. La stessa lacuna può interessare Android Auto, qui non collaudato.
La 6B può valutare una sostituzione dei soli metadata con ID, URI, posizione,
sessione e reporter invariati, verificando il comportamento Media3. Il
limite è distinto dalla Closure Artwork e non blocca il caso con
immagine già disponibile al passaggio.

### Decisione finale

**READY TO CLOSE.** La build allineata riproduce il flusso Artist Radio
→ coda → player con artwork su due selezioni e prosegue alla fine
naturale. Il riavvio rispetta la durata effimera dell'audio e la ricerca
ritrova le immagini. I fallback sono coperti dalle regressioni con e
senza consenso e dal caso con dati insufficienti. I debiti globali di
lint e whitespace restano gli stessi. Il caso metadata-only tardivo è
separato e non bloccante. Il giro documenta il tempo e le transizioni
osservati dal motore, senza verifica acustica indipendente o consegna
ListenBrainz. Le prove manuali hanno modificato solo la coda di test. Non
sono stati avviati 6A.7, 6B, Android Auto o Studio UI 2.0.
