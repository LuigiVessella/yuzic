# 6B — Preparazione della baseline

Stato: **ramo locale preparato; implementazione nativa non avviata**.
Il proprietario ha autorizzato a procedere senza attendere la redazione
del verbale operativo r4. Il gate resta esplicitamente pendente nella
[roadmap](current.md); non viene trasformato in PASS dalla creazione del ramo.

## Baseline recuperabile

- Branch: `feature/6b-native-autonomous-playback`.
- Commit di partenza: `e5f27699137d9534fbbf184e14a4e553a53462fa`.
- Consolidamento precedente: codice/test `e0520525`, documentazione tecnica
  `b6df3f15`, storico e artefatti `e5f27699`.
- Versione invariata: `2.19.1-lv.1`; yuzic-engine fissato a `1.3.2`.
- APK r4: hash, identità e firma verificati; nessuna nuova build o prova
  Android eseguita nel consolidamento.
- [Baseline locale e gate](../../build/consolidation-20261202/baseline.json),
  [inventario](../../build/consolidation-20261202/inventory.md) e
  [istruzioni di recupero](../../build/consolidation-20261202/RESTORE.md).

I controlli della baseline sono **447 suite / 3.799 test Jest PASS**,
TypeScript e lint PASS, 8 gate architetturali PASS, 27 verifiche del tooling
fork e 2 test dei detector PASS. Il [report di consolidamento](../phases/Yuzic-6A.7-Consolidation-20261202.md)
registra limiti, warning e prove locali.

## Primo intervento

Il mandato che delimita il primo intervento Native Autonomous Playback non
è nel checkout inventariato e non è stato fornito in questa sessione.
Perciò non si seleziona un'implementazione per deduzione dagli studi:
metadata-only, handoff di una risorsa pronta, persistenza e proprietà del
reporter hanno confini e criteri diversi.

Prima del codice occorre identificare il singolo comportamento da cambiare,
il runtime proprietario, gli invarianti di occorrenza/sessione e le prove
richieste con JS sospeso. I confini esistenti sono in
[architettura](../architecture.md) e [Universal Autoplay](../universal-autoplay.md).
Questo documento non autorizza nuovi endpoint, consensi, route di scrobbling,
un secondo player o il trasferimento complessivo del reporter al servizio.

## Versione futura

`2.20.0-lv.1` resta da scegliere nel momento di preparare una release.
Il [workflow del fork](../fork-releases.md) mantiene sincronizzati package,
lockfile, codice Android e note; una prova su un nuovo ramo non richiede bump.
Identità e certificato restano gli stessi.
