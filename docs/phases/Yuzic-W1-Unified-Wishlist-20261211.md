# W1 · Unified Wishlist — integrazione Hub reale

Branch `feature/6c.2b-details-visual`, dalla baseline `develop` (`a8faf22e`).
Nessun push, nessun merge su `master`, nessun tag, nessun bump: `2.19.1-lv.1` /
versionCode 59 e identità `com.arinora.rawarr.test` sono invariati. Cinque commit
locali, in questo ordine: `05f82362` (contratto e capacità lato provider),
`9c1c2e6a` (registrazione persistente della Get, ciclo di vita e watcher),
`2d01e38f` (foglio di revisione, registry e rotte di accesso), `e9dca3b5`
(documentazione) e `d40ea06c` (record dell'APK Test).

**Esito: SOURCE PASS · APK INSTALLATA · COLLAUDO SU DISPOSITIVO APERTO · GET REALE
NON ESEGUITO.** I sorgenti sono a repository e i gate automatici sono verdi.
L'APK Test `W1-test-r1` è costruita da solo codice commitato e installata
l'11 dicembre sull'SM-S9420 con `adb install -r`, hash del file a bordo
coincidente e `firstInstallTime` invariato (dati preservati). Il comportamento a
schermo e un'acquisizione reale sul Bridge di produzione non sono eseguiti da
questa sessione, per mandato e per scelta del proprietario.

## Mandato e perimetro

Il backend della wish list unificata è distribuito: l'immagine
`arrsuite/yuzic-bridge:unified-wishlist-rc2-20261211` (commit del Hub `0b4bd91`,
fix `f289f94`, SQLite schema v3) espone l'API di acquisizione. Questo incremento
è l'integrazione Android su quel backend, non un'analisi: nessun nuovo branch,
nessuna seconda ricognizione architetturale. Il perimetro autorizzato era P1
integrità della coda, P2 MediaSession e comandi da lock screen/notifica, P3
Android Auto e W1 wish list unificata. **W1 è compiuta; P1/P2/P3 non sono
incominciate** e restano il mandato aperto su questo branch.

Non è stato toccato SoulSync, non è stato toccato il Bridge server, non è stato
creato un secondo stack di downloader, non è stato inserito alcun token in codice,
test, log o screenshot.

## Contratto: `/v1/acquisitions`

`src/providers/integration/externalStreaming/acquisitions.ts` è il solo posto che
conosce le route. Quattro chiamate tipizzate — `POST /v1/acquisitions`,
`GET /v1/acquisitions/{id}`, `GET /v1/acquisitions?clientRequestId=…`,
`POST /v1/acquisitions/{id}/cancel` — su `bridgeRequest` con l'insieme chiuso dei
codici attesi: `202` accetta, `200 created:false` è duplicato, `409
ALREADY_REQUESTED` è risolto rileggendo la registrazione invece di fidarsi della
risposta, `404` su cancel significa «non c'è nulla da fermare» e la riga si
assesta. Ogni risposta è passata da `parseAcquisition`, che scarta una
registrazione senza id leggibile e **declassa un `available` senza
`availabilityEvidence` a `needs_reconciliation`**: disponibile means certificato,
non asserito. Il payload fisso porta `clientRequestId, serverId, provider,
trackId, title, artists` più gli opzionali che il record ha davvero; nessun
proprietà di amministrazione, nessun owner, nessun profileId, nessuna URL SoulSync,
nessuna credenziale Jellyfin.

## Rilevamento capacità, mai deduzione

`useHubStatus` chiede `GET /v1/health` e legge `capabilities.acquisitions`
(`enabled` | `readOnly` | `unavailable`) insieme a `serverId`. La rotta che
risponde non è un indizio: `/v1/acquisitions` esiste anche sul Bridge di staging
in sola lettura, e un device token valido lì non autorizza nulla. Un `serverId`
diverso da `arrsuite-hub` forza `unavailable` anche se la capacità arrivasse
`enabled`. `401`, `503 UPSTREAM_AUTH_FAILED` e il timeout restano tre stati diversi
(`unauthorized`, `unreachable`, `unreachable`) perché il consiglio sulla riga è
diverso. La lettura è in singleton con una sola richiesta in volo, cache di 60 s e
rilettura oraria; un `401` o un `unavailable` non sono un sì da tenere a cache.

La reachability è verificata da questo PC senza credenziali: 8447 e 8448 rispondono
in HTTPS, `GET /v1/health`, `GET /v1/acquisitions` e `POST /v1/acquisitions` vuoto
rispondono `401 {"errorCode":"UNAUTHORIZED"}`. Nessun token esiste su questa
macchina, quindi **nessuna lettura autenticata e nessuna acquisizione reale sono
state eseguite qui**.

## Idempotenza: la chiave prima della richiesta

Per ogni Get confermato viene generato un `clientRequestId` stabile; la
registrazione — chiave **e** payload esatto — è scritta su `wants` *prima* che la
richiesta lasci il telefono (`recordWantGet` in
`src/state/redux/slices/wantsGet.ts`, persistito da `wantsPersistConfig`). Dopo un
timeout o una disconnessione si riutilizza lo stesso payload byte per byte; dopo un
`failed` o un `cancelled` si riparte con una chiave nuova. Una risposta può
aggiornare lo stato, non riscrivere la richiesta memorizzata.
`useHubWants` risolve l'incerto leggendo: prima cerca la chiave
(`findByClientRequestId`), e rispedisce solo se il Hub dichiara di non averla mai
vista, al più dopo 60 s e una sola volta per finestra. Non è mai inviata
automaticamente una seconda Get per sciogliere uno stato ambiguo.

Un album è un Get per traccia, ciascuno con la propria chiave, aggregato sul
telefono: una traccia in difficoltà è l'album in difficoltà, il progresso accredita
intere le tracce finite, e un cancel risolve ogni traccia scoperta — cercando la
chiave prima di dichiarare fermata una `submitting`, perché «non riesco a leggere»
non è «non c'è nulla».

## Ciclo di vita e polling

I dodici stati del contratto più `unknown`. `jobStatus.ts` deriva lo stato della
riga da entrambe le strade (downloader e Hub) senza memorizzarne una terza: la
presenza in libreria batte entrambe, fra le due vince la più recente, `available`
conta solo con la sua prova. `searching` e `reconciling` sono i due stati nuovi;
i sei codici di riconciliazione si mostrano come attesa e **non offrono un retry**,
perché un secondo Get di ciò che potrebbe essere già in arrivo è l'unica risposta
che peggiora quello stato. Il ritmo segue il ciclo di vita — 5 s, 20 s in
`scanning`/`needs_reconciliation`, mai su un terminale — con al più sei letture per
passata, e la prossima scadenza è derivata da `updatedAt` di ogni record: un
telefono svegliato alle 3 di notte riprende dove il record era, non dove il timer
montato a schermo si è fermato.

## UI e persistenza

`GetReviewSheet` è rimasta la sola review: il Hub è una scelta accanto ai
downloader, non un downloader. `wantsSlice` resta save-only e non nomena alcun
provider; `features/wants/hubGet.ts` è il punto dove una Get viene pianificata,
inviata, ripresa e annullata, e la registrazione vive in una slice separata perché
riguarda un server. Da qui si arriva in Get da Home (`OptionsTile`,
`RecentlyPlayed`, la shelf di scoperta), da Search (`SongOptions`, `AlbumRow`),
dalla pagina Album (`ExternalActionRow`), dalla pagina Artista, dalla libreria e
dalla wishlist (`WantGetSheet`, `WantsScreen` con l'annullamento via
`useHubCancel`).

Due correzioni di reach erano necessarie e sono state fatte. La prima: il registry
`features/entity-actions/registry` legava ogni riga Get a un downloader connesso,
quindi un ascoltatore con solo il Bridge configurato non aveva alcun modo di
raggiungere la Get dal foglio di un album o di un brano esterno; ora
`albumExternalActions` e `songExternalActions` ammettono anche `hubGet`, e
`noServiceConnected` resta onesto, perché chiede che manchino entrambe. La seconda:
una Get di un singolo brano senza identità di provider utilizzabile — un ISRC non è
un indirizzo — non offriva più nulla di ciò che il contratto permette di costruire;
la riga del Hub ora non compare, mentre il Want e i downloader restano.

`WantOrigin` guadagna `album-page` con migrazione additiva: `wants` è ora a
versione 1 e `migrateWants` sposta le wish di album create dalla pagina album —
identificabili in modo esatto dalla coppia `unit: 'album'` + `artist-page` — sul
nuovo origin, e rimuove una Get illeggibile mentre il Want sopravvive sempre.

Nulla di tutto questo è necessario per *volere*: un Want si salva offline e con
il Bridge spento. Una Get è sempre esplicita.

## Documentazione

`docs/integrations.md` porta la sezione del contratto con la tabella dei cinque
endpoints e la riga «cosa non chiamiamo» (mai l'`/api/v1` di SoulSync per una Get
del Hub, mai un endpoint di amministrazione); `docs/architecture.md` §8 descrive le
due strade di una Get, la derivazione dello stato e l'album-per-traccia;
`docs/universal-autoplay.md` e la chiusura 6C.3 §12/§13 non dichiarano più un
backend simulato. Dove un numero viene dal rilascio del Hub — 47 test Python,
un'acquisizione reale fino a Jellyfin — è scritto come dichiarazione del Hub, non
come prova raccolta da questo checkout.

## Validazione

| Gate | Esito |
| --- | --- |
| TypeScript `npx tsc --noEmit` | **verde** (`build/w1-tsc-15.txt`) |
| Jest completo `npx jest --ci` | **verde** — 466 suite, 4 090 test (`build/w1-jest-full-5.txt`) |
| Expo lint `npm run lint` | **verde**, zero avvisi (`build/w1-lint-5.txt`) |
| Architecture `npm run architecture:check` | **8/8 verde** (`build/w1-arch-5.txt`) |
| `patch-package` + reverse-apply | **verde** su entrambe le patch (`build/w1-patch-4.txt`, `build/w1-reverse-4.txt`) |
| `git diff --check` | **verde** (`build/w1-diffcheck.txt`) |
| APK Test `W1-test-r1` | **costruita** in `build/w1-apk/` — SHA-256 `5a4139acc0532cf77ac5fbbc28b874dcc7d16ee815376edfd260c14d36ae4e8c`, `com.arinora.rawarr.test`, `2.19.1-lv.1-test`/59, firmato con il certificato Test esistente e con `dirty: false`, cioè da solo codice commitato (`build/w1-apk-logs/apk-build.txt`) |
| Installazione | **eseguita** l'11 dicembre 21:17 sull'SM-S9420 (`192.168.1.36:33109`) con `adb install -r`: `versionName`/`versionCode` e firma `51ed3f60` ricontrollati da `dumpsys`, `firstInstallTime 2026-11-14 16:22:51` invariato quindi dati preservati, `sha256sum` del `base.apk` a bordo pari a `5a4139ac…4e8c`; il puntatore `build/current-test-apk.json` passa a `W1-test-r1` con `6C.2B-test-r1` in `previousPhase` |
| Reachability del Bridge | HTTPS su 8447/8448, `401 UNAUTHORIZED` su health, GET e POST di acquisizione |
| Get reale di produzione | **non eseguita** (fuori mandato: §7) |
| Collaudo su dispositivo | **PENDING** in carico al proprietario |

I test nuovi o estesi che portano il peso di questo incremento:
`acquisitions.test.ts` (24), `providerIdentity.test.ts` (5), `hubGet.test.ts` (25),
`wantsGet.test.ts` (16), `jobStatus.test.ts` (34, include i batch per traccia e le
due strade), `useHubWants.test.tsx` (10, la schedulazione del watcher),
`GetReviewSheet.test.tsx` (24, di cui 5 sul Hub) e `actionRegistry.test.ts` per le
righe del registry.

## Collaudo preparato (da approvare, non eseguito)

Un solo soggetto reale, una sola traccia, sul Bridge di produzione:

1. dalla pagina Album esterna di un album non in libreria, oppure da un risultato
   di ricerca, aprire il foglio ⋯ e scegliere *Get*;
2. selezionare **Unified Hub**, confermare una **singola traccia** che abbia un id
   Deezer (non un album: un album sono dodici Get);
3. attendere la riga che passa da «in attesa» a «in ricerca» a «in scaricamento»;
4. verificare in Diagnostica che nessun token compaia nelle righe loggate e che
   `/v1/acquisitions/{id}` sia stato ripulito;
5. alla fine, verificare che l'arrivo in libreria sia ancora dedotto dalla presenza
   nell'indice e non dallo stato del Hub.

Sospendere il telefono a metà (`needs_reconciliation` è uno stato reale, non un
errore) e riaprirlo dopo un minuto è il secondo caso, perché è lì che la chiave
stabile e la lettura per `clientRequestId` fanno la loro unica promessa: nessuna
seconda copia.

## Cosa resta aperto

- **P1/P2/P3** (integrità della coda durante la riproduzione esterna, Next/Previous
  da lock screen e notifica, Android Auto): non iniziate. La causa comune fra coda
  logica, coda nativa e MediaSession va ancora cercata; motore nativo e patch
  versionata sono autorizzati, Bridge e SoulSync no.
- Le verifiche a schermo dei sette casi 6C.2B — ora da fare su `W1-test-r1`, che
  contiene quegli stessi sorgenti più la wish list — il Mi MIX 2S fermo a
  `6C.3.1-test-r1` e i gate DHU/iOS restano in carico al proprietario.
- La Get di produzione non è mai partita da questo dispositivo: il contratto è
  implementato e testato su fixture, distribuito sul server, non toccato a mano.
