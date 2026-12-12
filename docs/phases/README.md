# Report delle milestone

- [P1/P2/P3 · Playback Reliability & MediaSession](Yuzic-P1P2P3-Playback-Reliability-20261212.md): coda logica preservata davanti a snapshot nativi ridotti, controlli Android allineati alle risorse preparate e benchmark catalogo 5k/20k/80k. **SOURCE PASS · APK `P1P2P3-test-r1` costruita** con hash, identità e firma verificati; non installata perché nessun dispositivo era collegato. Collaudi Samsung/DHU aperti.

- [W1 · Unified Wishlist — integrazione Hub reale](Yuzic-W1-Unified-Wishlist-20261211.md):
  incremento su `feature/6c.2b-details-visual` dalla baseline `develop`; **SOURCE
  PASS · APK installata** — contratto `/v1/acquisitions` integrato sul backend
  distribuito (`unified-wishlist-rc2-20261211`), gate automatici verdi,
  reachability senza credenziali verificata e APK Test `W1-test-r1` installata
  sull'SM-S9420 con hash a bordo coincidente. Nessun token in repo, nessuna Get
  reale inviata (§7), collaudo su dispositivo aperto. P1/P2/P3 dello stesso
  mandato restano da iniziare.

- [6C.2B · Artist/Album e coerenza visiva](6C.2B-Artist-Album-Visual-Completion.md):
  incremento su `feature/6c.2b-details-visual` dalla baseline `develop`;
  **PARTIAL** — sorgenti e gate automatici verdi, APK Test `6C.2B-test-r1`
  costruita e installata sull'SM-S9420 l'11 dicembre, collaudo a schermo non
  eseguito perché riservato al proprietario (il 10 dicembre nessun telefono era
  collegato).

- [Chiusura 6C.3 · feed Home e Bridge](Yuzic-6C.3-Closure-20261209.md):
  incremento commitato e consolidato su `develop` il 2026-12-09 con **PARTIAL**;
  gate JS, artefatto `A2-test-r1` installato e collaudi device ancora aperti.

- [Checkout unico e APK Test integrata](Yuzic-Single-Worktree-Test-APK-20261204.md):
  stato operativo corrente, preservazione 6C.2A e gate Samsung.

- [Riconciliazione 6B → 6C](Yuzic-6B-6C-Reconciliation-20261204.md): merge,
  gate integrati e handoff Qwen nel worktree 6C esistente.

- [6B Native Autonomous Playback](Yuzic-6B-Native-Playback-Report.md): chiusa
  per lo scope attuale con limiti noti; tre incrementi e Repeat One/All r2.

Stato corrente: [roadmap](../roadmap/current.md). Ultima milestone validata: **6A.6.1 PASS**. La **6A.7 ha sorgenti validati; il gate finale r4 resta da verificare**. La 6C è in sviluppo: l'incremento 6C.3/6C.3.1 è **chiuso amministrativamente e PARTIAL funzionalmente** nel report sopra, non dichiara conclusa la fase. Il branch 6C.2B è **a code-complete (SOURCE PASS, gate automatici verdi)** e il suo collaudo su dispositivo è aperto: nessuna delle due chiusure dichiara conclusa l'intera 6C, che resta vincolata anche ai casi `Amica (con Madame)` e `Instant Crush`. La wish list unificata W1 è **integrata sullo stesso branch (SOURCE PASS)** contro il Hub reale distribuito: contratto, idempotenza e ciclo di vita sono a repo e testati su fixture, mentre nessuna acquisizione reale è stata inviata e il collaudo a schermo è aperto. P1/P2/P3 sono ora **SOURCE PASS con APK `P1P2P3-test-r1` costruita** nel report collegato sopra; installazione e collaudi device restano separati e aperti. Le decisioni nei report sono storiche e non vengono riscritte.

Le copie indicizzate hanno link relativi riallineati; gli originali locali restano in `build/` per manifest, procedure e pacchetti storici. Log, screenshot, APK e ZIP non entrano in questa directory né nei commit documentali.

- [Yuzic-6A.6.1-Closure-Final-Report](Yuzic-6A.6.1-Closure-Final-Report.md)
- [Yuzic-6A.7-Consolidation-20261202](Yuzic-6A.7-Consolidation-20261202.md)
- [Yuzic-6A.7-Final-Playback-Stabilization-Report](Yuzic-6A.7-Final-Playback-Stabilization-Report.md)
- [Yuzic-Fase-4A-report-coordinatore](Yuzic-Fase-4A-report-coordinatore.txt)
- [Yuzic-Fase-5A-report-coordinatore](Yuzic-Fase-5A-report-coordinatore.md)
- [Yuzic-Fase-6A-report-coordinatore](Yuzic-Fase-6A-report-coordinatore.md)
- [Yuzic-Fase-6A.1-report-collaudo-coda](Yuzic-Fase-6A.1-report-collaudo-coda.md)
- [Yuzic-Fase-6A.1-report-coordinatore](Yuzic-Fase-6A.1-report-coordinatore.md)
- [Yuzic-Fase-6A.2-report-coordinatore](Yuzic-Fase-6A.2-report-coordinatore.md)
- [Yuzic-Fase-6A.3-report-coordinatore](Yuzic-Fase-6A.3-report-coordinatore.md)
- [Yuzic-Fase-6A.4-W-report-coordinatore](Yuzic-Fase-6A.4-W-report-coordinatore.md)
- [Yuzic-Fase-6A.4.1-W-report-coordinatore](Yuzic-Fase-6A.4.1-W-report-coordinatore.md)
- [Yuzic-Fase-6A.4.1-collaudo-telefono-prova](Yuzic-Fase-6A.4.1-collaudo-telefono-prova.md)
- [Yuzic-Fase-6A.5-W-report-coordinatore](Yuzic-Fase-6A.5-W-report-coordinatore.md)
- [Yuzic-Fase-6A.6-W-report-coordinatore](Yuzic-Fase-6A.6-W-report-coordinatore.md)
- [Yuzic-Fase-6A.6.1-android-recheck](Yuzic-Fase-6A.6.1-android-recheck.md)
- [Yuzic-Fase-6A.6.1-report-coordinatore](Yuzic-Fase-6A.6.1-report-coordinatore.md)
- [Collaudo reonboarding closure-r1, superato dalla Closure finale](closure-r1-reonboarding/ANDROID-CHECK-20261202.md)
