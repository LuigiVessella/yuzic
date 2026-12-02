# 6A.7 — Consolidamento del 2 dicembre 2026

Questo verbale riguarda il consolidamento locale e le verifiche automatiche.
**Non è il verbale operativo finale della r4**, che il proprietario redigerà
separatamente. Su sua indicazione si procede nel frattempo con documentazione,
commit locali e preparazione del ramo successivo, senza attribuire PASS al gate
operativo non ancora documentato.

## Stato e baseline

- 6A.6.1: **PASS**, chiusura acquisita dal proprietario.
- 6A.7: **sorgenti validati; gate finale r4 da verificare**. Restano distinti
  gli esiti r3, la fixture deterministica e il collaudo del nuovo binario.
- APK r4 esistente: `com.arinora.rawarr.test`, `2.19.1-lv.1-test`, codice 59.
  SHA-256 `6304abef37a1e8916b5b2b82c1fcf8386041effb0c61ecb6599982da61a4bcb8`.
  Firma APK v2 verificata, certificato Test
  `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`.
- I sorgenti applicativi elencati dal manifest r4 corrispondono al checkout
  consolidato. Differiscono soltanto documentazione riorganizzata e la
  correzione del nome predefinito nel builder, estranea all'audio del binario.
  Il nuovo controllo del contratto builder/release è verificato separatamente.
- Originali, APK, JSON, ZIP e manifest SHA-256 restano invariati. La baseline
  locale recuperabile è registrata in `build/consolidation-20261202/` con
  commit, hash, corrispondenze fra percorsi e copia del delta iniziale.

## Controlli

| Controllo | Esito |
| --- | --- |
| Jest completo | **447 suite / 3.799 test PASS**, due worker e timeout 15 s. Rimane il warning già noto di worker terminato a fine run. |
| TypeScript | **PASS**, con typed routes già presenti. |
| ESLint sui sorgenti e detector modificati | **PASS**. |
| Gate architetturali | **8 PASS**, 3 eccezioni di dimensione e 2 eccezioni test già ammesse. |
| Test detector | **2 PASS**. |
| Tooling fork | **27 verifiche PASS**, fixture Git temporanea isolata, senza build o modifiche ai rami/tag reali. |
| Patch engine ed Expo Router | **PASS**, controllo inverso delle patch applicate. |
| Link e riservatezza documentale | Link locali riallineati e controllo automatico senza credenziali rilevate; APK, ZIP, dump e log esclusi dai commit. |

Log: [Jest](../../build/consolidation-20261202/jest.log),
[TypeScript](../../build/consolidation-20261202/types.log),
[lint](../../build/consolidation-20261202/lint.log),
[architettura](../../build/consolidation-20261202/architecture.log),
[tooling](../../build/consolidation-20261202/release-tools.log),
[firma r4](../../build/consolidation-20261202/r4-signature.log).
Le prove locali richiedono gli artefatti ignorati del checkout.

I primi tentativi dei gate hanno incontrato la copia parziale dei sorgenti
nel backup e poi l'esclusione dei mock globali restringendo le roots Jest.
I backup TypeScript sono ora conservati con suffisso `.snapshot`; il run
finale mantiene i mock e l'intero perimetro originale, escludendo solo il
backup. I log preliminari restano disponibili. Non sono nuovi difetti client.
Restano i debiti preesistenti di lint globale e whitespace della patch,
oltre a una riga vuota finale già presente in `bridgeSourceEvidence.ts`:
nessuna correzione cosmetica ai sorgenti r4 è introdotta per nasconderli.

## Documentazione e compatibilità

L'[indice unico](../README.md) distingue documenti tecnici, roadmap,
[milestone](README.md), [archivio](../archive/README.md) e
[design](../design/README.md). Lo storico mantiene gli esiti originali con
banner e percorsi aggiornati. Gli originali `build/` restano a disposizione
di procedure, manifest e archivi già prodotti.

Il builder locale aveva introdotto un nome dipendente dal canale e una fase
predefinita che non coincidevano con il percorso atteso da `release-apk.ps1`.
Ora `-Phase` è esplicito, il default è vuoto e il prefisso resta `Yuzic-Test`
per entrambi i canali. Il controllo confronta il nome del produttore con
quello del confezionatore. Nessuna APK è stata ricompilata.

Gli ZIP di radice e lo snapshot estratto originale sono in `build/archive/`.
Il precedente `yuzik-test.zip`, già assente all'inizio, è stato recuperato
byte per byte dal blob Git originale prima di cessarne il tracciamento.
`AGENTS.md` e `project-state.json` dell'handover rimangono soltanto nello
snapshot locale; nessun vecchio file di istruzioni diventa operativo in `docs/`.

## Passaggio successivo

Il proprietario ha autorizzato a procedere senza attendere la redazione del
verbale r4. Il ramo 6B è una preparazione dalla baseline consolidata, non
una certificazione retroattiva del gate. Nessun nuovo codice nativo, bump a
`2.20.0-lv.1`, test Android, DHU, push, tag o release è incluso.
Il primo intervento implementativo richiede il mandato circoscritto;
gli studi storici non ne costituiscono un sostituto.
