# Yuzic Test 6A.6-W — Risoluzione condivisa delle copertine

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md). Originale locale conservato: [Yuzic-Fase-6A.6-W-report-coordinatore.md](../../build/Yuzic-Fase-6A.6-W-report-coordinatore.md).

I suggerimenti conservano il riferimento alla copertina o all'edizione del catalogo. Coda, riepilogo, player e mini player leggono lo stesso riferimento dopo il passaggio a SoulSync. La risoluzione e la cache operano sul riferimento musicale. La preparazione audio e il reporting 6A.5 restano indipendenti.

## Evidenza e causa

Nel giro Android 6A.5 «Luce» ha mantenuto le iniziali dopo Successiva. «Searching», «Che t’o dico a fa’», «Crush» e «Come&Sit» mostravano le iniziali nella coda. «Esibizionista», aperto dalla ricerca, aveva la copertina. «Formica» e «Treno in corsa» avevano già mostrato lo stesso difetto nella 6A.4.1. [Screenshot prima](../../build/engine-6a5/queue.png) · [Player da Ricerca nella 6A.5](../../build/engine-6a5/phone.png)

Il mapper Artist Radio teneva soltanto il nome della release. Il mapper della raccomandazione attribuiva a brano e album lo stesso soggetto di ripiego dell'artista. SoulSync riceveva i metadati musicali e preparava l'audio, mentre la risorsa Yuzic copiava il riferimento grafico incompleto all'handoff. [Artist Radio](../../src/providers/integration/listenbrainz/recommendations/getArtistRadio.ts) · [Mapper dei candidati](../../src/features/recommendations/useRecommendationCandidates.ts) · [Preparazione Bridge](../../src/features/external-streaming/prepareBridgeRecording.ts)

## Riferimenti e ordine di risoluzione

| Percorso | Riferimenti e comportamento |
| --- | --- |
| Catalogo e libreria | Un'immagine già fornita resta disponibile. La riconciliazione musicale esistente può scegliere il brano di libreria con il suo artwork. Per i nuovi soggetti di release, un album di libreria deve avere lo stesso ID e lo stesso tipo. |
| Ricerca MusicBrainz | Il mapper di registrazione associa un album quando può identificare un solo release group. Il flusso di Ricerca rimane compatibile con i riferimenti preesistenti. |
| ListenBrainz Artist Radio | Riusa la risposta già richiesta per le raccomandazioni. Conserva separatamente l'ID della registrazione e l'ID della release. Se manca la release, può usare un release group esplicito. Un riferimento esplicito all'immagine è applicato subito quando appartiene alla stessa release e Cover Art Archive è abilitato. |
| Candidato con solo recording MBID | Le immagini richieste dalle superfici dell'app usano `GET /1/metadata/recording/?inc=release` in gruppi fino a 20 ID. Una release esplicitamente nominata deve concordare con il nome restituito. Il percorso usa un front confermato per la stessa edizione. |
| Fallback | Il risolutore può usare l'immagine dell'artista nella libreria e altrimenti mostra le iniziali. Le richieste Deezer esistenti rimangono circoscritte alle superfici e ai soggetti già supportati. |

Un recording MBID identifica la registrazione e i due tipi di MBID di album identificano entità diverse. Se Artist Radio fornisce un ID di release senza indicazione di una copertina, il risolutore può interrogare Cover Art Archive per quell'ID. La nuova risoluzione evita confronti per titolo di album e URL di artwork derivati dalla sorgente audio. Foto di artista e copertine di edizioni differenti restano fonti distinte. [Contratto ufficiale ListenBrainz](https://listenbrainz.readthedocs.io/en/latest/users/api/metadata.html#get-1-metadata-recording/) · [Backup artwork](../../src/providers/registry/coverBackups.ts)

## Cache, aggiornamenti e limiti

Il lavoro asincrono parte quando serve un'immagine. Per Artist Radio il riuso dei metadati elimina una seconda richiesta ListenBrainz. Le richieste per recording MBID sono raggruppate e intervallate. Il risolutore riusa coalescing, MMKV e cache delle immagini. Le risposte temporaneamente indisponibili usano il backoff esistente e possono essere ritentate. Nessuna nuova richiesta MusicBrainz o Deezer è introdotta. Cover Art Archive può ricevere una verifica per ciascuna release distinta priva di conferma della copertina. [Batch ListenBrainz](../../src/providers/integration/listenbrainz/recordingArtwork.ts) · [Cache e risolutore](../../src/features/artwork/coverResolution.ts)

La coda conserva la copertina sul `Song` della propria occorrenza. La preparazione audio copia il riferimento nella risorsa, e la UI si aggiorna tramite la sottoscrizione esistente per soggetto. Una risposta tardiva aggiorna la cache di quel soggetto senza mutare la traccia corrente. L'ID di occorrenza, gli URL audio e il ciclo del reporter continuano a seguire la 6A.5. La notifica MediaSession usa l'URL disponibile al momento della proiezione. Un'immagine risolta successivamente aggiorna le superfici dell'app, con la notifica da verificare su Android. Il motore attuale non espone un aggiornamento della sola copertina per una risorsa già caricata.

## Verifiche

- Jest completo, 441 suite e 3.763 test passati. Il worker chiuso forzatamente al termine era già segnalato nella 6A.5. [Log Jest](../../build/fase-6a6-jest.log)
- Le regressioni coprono copertina esplicita, ID di release distinti, recording MBID, assenza di riferimenti, corrispondenza esatta di libreria, cache e richieste duplicate, guasti transitori, cambio di soggetto durante l'attesa e mantenimento del riferimento Bridge. Le suite prefetch e reporting 6A.5 sono incluse nel giro completo. [Test risolutore](../../src/features/artwork/coverResolution.test.ts) · [Test ListenBrainz](../../src/providers/integration/listenbrainz/recordingArtwork.test.ts) · [Test handoff](../../src/features/recommendations/useRecommendationCandidates.test.tsx)
- TypeScript e lint completati. Sei controlli architetturali superati su otto. Restano le tre violazioni già presenti in `createEngineBackend.ts`, `queueProviders.ts` e `deezer/mapSong.ts`.

## Collaudo Android

Il proprietario ha rinviato il collaudo e ADB non vedeva il dispositivo. Lo screenshot dopo la modifica è quindi in attesa. Il giro previsto usa Esibizionista da Ricerca con Autoplay generale ed esterno attivi. Occorre verificare la configurazione di Cover Art Archive e confrontare coda, Next, selezione dalla coda, riepilogo, player, mini player e notifica. Per un caso senza evidenza grafica, verificare che il fallback resti coerente.

## Artefatti

- [APK Test firmato ARM64](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.6-arm64.apk). Package `com.arinora.rawarr.test`, versione `2.19.1-lv.1-test`, codice `59`, firma Test verificata (`fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`). SHA-256 `53385c5d92187a4037a49db11fb09fc9240bfb8c4fed65dd2714b2ccd5eaffd1`. [Metadati JSON](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.6-arm64.json) · [Output build](../../build/fase-6a6-android-build.log)
- [ZIP incrementale cumulativo](../../build/Yuzic-Test-2.19.1-lv.1-fase-6A.6-incrementale.zip). Base `c272454b4398a9cbad548982824939eb02c5216f` e 177 file sorgenti/documenti verificati voce per voce contro `MANIFEST-YUZIC-6A.6.txt` (`0` rimozioni documentate; include i 169 file del manifest 6A.5 e gli 8 nuovi file 6A.6, oltre agli aggiornamenti di `docs/` e dei file esistenti). SHA-256 archivio `b5d0faf6692fd8238a45c3a193a2d0550e8d7fd380573d5df1b927ec386cf199`. [Script archivio](../../build/archive-fase-6a6.ps1)
- Il builder ha ripristinato byte per byte i quattro file temporaneamente adattati per l'APK (`app.json`, `android/app/build.gradle`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/res/values/strings.xml`), verificati con SHA-256 identici a [pre-build](../../build/fase-6a6-before-build.json) e al backup in `.local/fork/native-backup/`.
- Verifica post-subentro (Antigravity): verificati direttamente sull'albero corrente assenza di modifiche ai sorgenti successive a `fase-6a6-jest.log`, integrità di `Yuzic-Test-2.19.1-lv.1-fase-6A.6-arm64.apk` (`aapt dump badging`, `apksigner verify --print-certs`, SHA-256), applicazione pulita delle patch (`git apply --reverse --check`), `tsc --noEmit` con 0 errori sui sorgenti applicativi (le devDependencies `eslint`, `madge`, `ts-prune`, `jest-expo`, `@types/jest` risultano già rimosse via `npm prune --omit=dev` prima della build APK), i 6 controlli architetturali indipendenti dalle devDependencies (le stesse 3 segnalazioni preesistenti) e la generazione/verifica dello ZIP incrementale. Il collaudo reale su Android (Mi MIX 2S) resta aperto.
