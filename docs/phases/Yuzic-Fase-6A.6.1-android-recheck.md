# Yuzic Test 6A.6.1 — Android recheck

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md). Originale locale conservato: [Yuzic-Fase-6A.6.1-android-recheck.md](../../build/Yuzic-Fase-6A.6.1-android-recheck.md).

## Esito

La 6A.6.1 non e ancora chiudibile: la ricerca esterna di Jovanotti mostra
copertine, ma non e stata verificata una raccomandazione Artist Radio reale
attraverso coda, player e MediaSession. Non e emersa una nuova causa radice
dimostrata e non e stata modificata l'app.

## Baseline e impostazioni

- APK installato verificato byte per byte: SHA-256
  `6d7c01faae714cbd86f78756f765a631d0538a2f20b4b2cd6b5399f9b6d349c5`,
  uguale all'artefatto locale 6A.6.1.
- Package `com.arinora.rawarr.test`, `versionCode=59`,
  `2.19.1-lv.1-test`.
- Nella precedente lettura UI risultavano attivi Cover Art Archive e Deezer
  Artwork; ListenBrainz e Deezer per Similar Artists; ListenBrainz Song Radio
  Labs era disattivato.
- Dopo l'avviso del proprietario, il server e stato riacceso. La lettura
  successiva della schermata Playback ha confermato Autoplay ed External
  autoplay (experimental) entrambi attivi. Nessun interruttore e stato toccato.
  Il consenso ListenBrainz Metadata Lookup resta non verificato.
- La Home mostra inoltre Esibizionista in Quick Picks come `Unknown Artist`,
  con il placeholder della libreria. E un caso distinto dai risultati esterni
  Jovanotti e non e stato usato come evidenza Artist Radio.
- Nessuna preferenza e stata cambiata.

## Ricerca Android: Jovanotti, non presente nella libreria

- Con i filtri di ricerca su tutte le fonti, la ricerca ha mostrato risultati
  esterni per Jovanotti e copertine visibili su brani quali "A Te",
  "Buon Vento" e "Come Musica". La provenienza individuale delle righe della
  ricerca non e stata registrata. La schermata filtri conferma All sources,
  Deezer e MusicBrainz selezionati.
- Aprendo la pagina artista, la sezione Popular tracks mostrava il badge Deezer.
  Alla prima cattura, circa cinque secondi dopo l'apertura, l'immagine hero e
  le copertine dei brani non erano ancora visibili; dopo altri circa otto
  secondi erano visibili. E una risoluzione/rendering tardivo osservato sul
  dispositivo, non la prova che il resolver CAA abbia causato il ritardo.
- La provenienza provider di ogni riga non era esposta nella lista. La
  riproduzione completa di `A Te` e stata invece identificata dal flusso
  `Preparing A Te via SoulSync`, descritto sotto.

## Riproduzione e coda esterna: Jovanotti

- E stata selezionata `A Te` dai risultati di ricerca esterni. L'app ha mostrato
  `Preparing A Te via SoulSync`, poi la riproduzione e iniziata. La MediaSession
  Android e passata da CRASH in pausa ad `A Te / Jovanotti / Safari` in
  riproduzione; il mini player e il player completo mostravano la copertina.
- La schermata Queue mostrava `A Te` come brano corrente, con artwork, e
  `Autoplay` attivo. I suggerimenti successivi visibili erano brani locali
  (Fabrizio De Andre e Negramaro), non altri brani Jovanotti. La MediaSession
  nativa riportava un solo elemento in coda; l'artwork nella notifica Android
  non e stato verificato.
- La riproduzione e stata messa in pausa a circa 2:30 su 4:23. Questo supera
  la soglia di meta durata descritta per l'eleggibilita Bridge; il proprietario
  aveva autorizzato esplicitamente eventuali report/scrobble reali. Non e stato
  verificato quale route di reporting fosse configurato ne se ListenBrainz
  abbia accettato uno scrobble.
- Il test dimostra ricerca, avvio esterno tramite SoulSync, artwork in player
  e presenza del brano nella Queue. Non dimostra l'accodamento di piu brani
  esterni: il menu provato esponeva Play, Play preview, Want e Get track, ma
  nessuna azione separata "Add to queue". La coda di prova e rimasta in pausa,
  con A Te corrente e i suggerimenti automatici.

## Contratti esterni verificati

- Un URL reale CAA ha risposto `307` verso Archive.org, poi `302` verso un
  mirror e infine `200 image/jpeg`.
- Un MBID di release inesistente ha risposto `404`.
- La ricerca artista pubblica MusicBrainz per Jovanotti ha risposto `503`;
  anche dopo il riavvio del server Jellyfin. Non e stato quindi possibile
  ottenere da quella richiesta l'MBID necessario per eseguire il percorso
  pubblico Artist Radio di Jovanotti.
- Non e stato acquisito in questa sessione un candidato ListenBrainz reale
  collegabile alla coda Android. I dati reali ListenBrainz descritti nel report
  storico restano evidenza separata, non una prova end-to-end del dispositivo.

## Verifiche automatiche

- Test Artwork/raccomandazioni mirati: **5 suite, 31 test superati**.
- Jest completo: **441 suite, 3.763 test superati**.
- TypeScript completo (`tsc --noEmit`): **superato**.
- ESLint (`npm run lint`): **superato**.
- `npm run architecture:check`: **tutti gli otto controlli superati**;
  restano le allowlist esistenti: 3 file-shape e 2 test-only exports.
- Patch yuzic-engine 1.3.2: `git apply --reverse --check` superato; le
  modifiche patchate sono presenti in `node_modules`.
- `git diff --check`: non pulito per trailing whitespace gia presente nella
  patch engine modificata nel worktree. Non e stato corretto per non alterare
  modifiche preesistenti.
- Il builder ufficiale `-CheckOnly` non ha superato la guardia iniziale:
  `expo-dev-client`/`expo-dev-launcher` sono installati per l'esecuzione dei
  test. Non sono stati rimossi e non e stata avviata una build, dato che non
  ci sono modifiche applicative da installare. La verifica APK resta quella
  byte-per-byte riportata sopra.

## Limite e prossimo passo

La ricerca e riproduzione esterna Jovanotti ora sono state verificate, con
autorizzazione del proprietario anche per eventuali report reali. Questo non
e una raccomandazione Artist Radio: manca ancora il candidato reale che
permetta di dimostrare il percorso Artist Radio → candidato → coda → player.
La causa radice del problema Artwork resta aperta; non dichiarare la fase
completata sulla base di questa prova Search/SoulSync.
