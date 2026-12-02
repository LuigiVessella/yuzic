# Yuzic Test 6A.6.1 — Unified Artwork Reliability

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md). Originale locale conservato: [Yuzic-Fase-6A.6.1-report-coordinatore.md](../../build/Yuzic-Fase-6A.6.1-report-coordinatore.md).

## Baseline verificata

L’APK 6A.6 è stato identificato tramite SHA-256 installato:
`53385c5d92187a4037a49db11fb09fc9240bfb8c4fed65dd2714b2ccd5eaffd1`.
Il telefono ha eseguito la 6A.6 prima dell’installazione 6A.6.1.

## Radice Artwork trovata

Nelle risposte reali ListenBrainz Artist Radio/Metadata Recording,
`release.mbid` e `caa_release_mbid` possono essere diversi.
Il mapper 6A.6 richiedeva che fossero uguali prima di considerare il front CAA
confermato.

La 6A.6.1 usa `caa_release_mbid` come identità CAA quando `caa_id` è positivo,
con `mbidType: release` e `archiveFront: true`. Non modifica release MBID,
recording MBID o release-group MBID quando non è presente CAA.

Caso reale verificato:

- Donna (outtake)
- recording MBID: `82f610f4-9969-4461-afb4-1a4f61f79e3f`
- release MBID: `b9a10e59-b90b-4da9-ab82-67a92ca1703c`
- caa_release_mbid: `af96633c-6aa2-3e87-bca6-080f48ca03bb`
- caa_id: `2333265227`
- release group: `867d4882-4e8e-3acd-8134-66f19bcca915`

## Controlli architetturali

La 6A.6.1 corregge il falso successo:

- `check-unused.mjs` e `detectors.mjs` non accettano più uno stdout di tool
  assente o un processo terminato con errore come risultato positivo.
- Il detector usa il binario locale del progetto e distingue missing tool,
  processo non-zero e violazioni architetturali.
- Aggiunti test deterministici per tool mancante e process exit 7.

## Verifiche automatiche

- Jest completo: 441 suite / 3763 test superati.
- TypeScript completo: superato.
- ESLint: superato.
- Patch engine reverse-check: superato.
- Otto controlli architetturali: superati, con violazioni preesistenti ratificate.
- Artwork mirato: 29 test superati.
- `git diff --check`: segnala solo trailing whitespace preesistente nella patch
  engine dirty; nessun errore nei nuovi sorgenti applicativi.

## APK 6A.6.1

- Package: `com.arinora.rawarr.test`
- VersionName: `2.19.1-lv.1-test`
- VersionCode: `59`
- Phase: `6A.6.1`
- SHA-256: `6d7c01faae714cbd86f78756f765a631d0538a2f20b4b2cd6b5399f9b6d349c5`

## ZIP incrementale

- SHA-256: `a0f7d778b7b4800a4047aa1284777a5b3b81925028b3e3d8b6c7456efcef23d1`

## Collaudo reale

La 6A.6.1 è stata installata sul telefono e avviata.
Durante il test il dispositivo è passato offline dalla sessione ADB e non è
stato possibile completare screenshot/log o dimostrare la risoluzione delle
copertine.

Il collaudo resta aperto per Esibizionista e le superfici coda/player/MediaSession.
Le verifiche delle impostazioni persistenti CAA/ListenBrainz/Autoplay non sono
state fatte modificando il dispositivo e restano da confermare in UI.
