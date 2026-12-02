# Yuzic Test 6A.3 — Resilient Music Identity

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../README.md) e [roadmap](../roadmap/current.md). Originale locale conservato: [Yuzic-Fase-6A.3-report-coordinatore.md](../../build/Yuzic-Fase-6A.3-report-coordinatore.md).

## Baseline

La build 6A.2 installata aveva SHA-256
`6e0e2057b91c8d87ca722f09c4fad1954e49a897ac5dde5b8f879fc022505ef7`.
La 6A.3 conserva package, firma Test, versione e codice Android.

## Implementazione

- Aggiunto un resolver condiviso delle identità musicali.
- Conservato il recording/artist MBID già disponibile.
- Aggiunta una cache persistente MMKV con TTL di 30 giorni.
- Gli errori HTTP 503/429 non vengono mai memorizzati come identità negativa.
- Consolidato il limiter MusicBrainz pubblico esistente.
- Aggiunto il lookup opzionale e autenticato
  `GET /metadata/lookup/` di ListenBrainz.
- Il fallback usa il token ListenBrainz già configurato.
- Metadata lookup, scrobbling diretto e scrobbling server restano separati.
- Non sono stati aggiunti token ai sorgenti, test, fixture o log.
- Separati nello stato della coda i casi di ricerca, indisponibilità temporanea,
  identità irrisolta e candidato realmente esaurito.
- La 6A.2 resta preservata: Next, prefetch, continuation, pending queue e
  reporting non sono stati riscritti.

## Verifica automatica

- Suite Jest completa: 439 suite, 3687 test superati.
- TypeScript: passato.
- ESLint: passato.
- `git diff --check`: passato.
- Controlli architetturali: 0 violazioni di cicli, export inutilizzati e branch
  provider. Restano solo le segnalazioni preesistenti documentate, incluso
  `createEngineBackend.ts` sopra 400 righe.
- Test mirati del resolver, Metadata Lookup e MusicBrainz 503: 62 test superati.

## APK 6A.3

- Package: `com.arinora.rawarr.test`
- VersionName: `2.19.1-lv.1-test`
- VersionCode: `59`
- Phase: `6A.3`
- SHA-256:
  `d0e90f282fdc276363543d21fcc7de13e37080ccbf746aed89d17926fc73e887`

## ZIP incrementale

- File:
  `Yuzic-Test-2.19.1-lv.1-fase-6A.3-incrementale.zip`
- SHA-256:
  `dbc0550dc84551c72bce849f86c778fee83cf84d552a11d06dfe8d004c1dee17`

## Evidenza reale

Il telefono non ha ancora eseguito un nuovo collaudo della 6A.3. Le transizioni
Esibizionista/Flower in a Hurricane, il prefetch e lo scorrimento a schermo
spento rimangono da verificare sul dispositivo.
