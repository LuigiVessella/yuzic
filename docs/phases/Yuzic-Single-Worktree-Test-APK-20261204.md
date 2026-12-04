# Single Worktree + Single Test APK — 4 dicembre 2026

## Stato operativo

Unico checkout: `C:/Users/vesse/Progetti/yuzic`, branch `feature/6c-studio-ui`.
6B → 6C resta PASS, senza ripetere il merge. 6B storica conservata a
`031fd4fa`; 6C.0/6C.1 e il fix Repeat One/All sono antenati del ramo operativo.
6C.2A Qwen è preservata nel commit `ba2032b1` (5 file: Search/Library,
due regressioni e report), sopra `a9c9728c`. Nessuna modifica funzionale
aggiunta a player, consensi, provider o reporting.

## Protezione e rimozione standard

Backup esterno: `C:/Users/vesse/Progetti/yuzic-preservation-20261204-single/`.
Snapshot iniziale verificata SHA-256: principale pulito, 2.377 file ignorati
(4.346.248.103 byte prima della deduplica); secondario 5 file delta e 38
ignorati (5.113.021 byte). Sorgenti tracciati 6C.2A archiviati separatamente,
bundle Git verificato e relativo manifest SHA-256. Cache riproducibili del
principale escluse e lasciate intatte.

Tutte le voci ignorate residue del secondario, incluse dipendenze, route
generate e log, sono conservate fuori dai checkout tramite spostamento
atomico; file utili verificati SHA-256, cache ricostruibili escluse dagli hash
su precisazione del proprietario. Manifest `ignored-relocation.json` e
percorso cache in `removal-ready.json`; nessuna duplicazione della cache.
Prima della rimozione: commit completo, nessun delta o file non tracciato/
ignorato residuo; prova `removal-ready.json`. Rimozione con
`git worktree remove`, senza force/clean/reset. Successivo switch del
principale a `feature/6c-studio-ui`, senza creare worktree o branch.

## Gate automatici nel checkout principale

In corso: Jest mirati 6B/6C e completo, route/TypeScript, lint, architecture
8/8, patch-package e diff check. Gli esiti vengono aggiunti a completamento.
Il gate Qwen pregresso riporta 450 suite / 3.825 test (non 448 suite).
Log correnti in `build/single-test-20261204/`.

## Unica APK corrente e Samsung

Candidata prevista: `6C-test-r1`, package `com.arinora.rawarr.test`,
certificato Test esistente, stessa versione/code; builder ufficiale.
Il puntatore locale `build/current-test-apk.json` identificherà l’unico
artefatto corrente dopo la verifica, senza cancellare APK o manifest storici.
Build, SHA-256 e installazione vengono registrati dopo i controlli reali.
Destinazione esclusiva Samsung SM-S9420; solo `adb install -r`, preservando
dati/preferenze. Nessun ascolto reale o modifica dei consensi.

6C resta in sviluppo: 6C.2B Artist/Album e verifica visiva/riproduzione del
proprietario sono gate separati. Nessun push, tag o release.
