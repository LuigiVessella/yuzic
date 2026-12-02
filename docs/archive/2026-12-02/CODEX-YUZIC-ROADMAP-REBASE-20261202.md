# Yuzic Test — Roadmap riallineata al 2 dicembre 2026

> Stato documentale: studio o snapshot storico; pianificazione e stato di allora superati. Per lo stato corrente: [indice](../../README.md) e [roadmap](../../roadmap/current.md). Originale locale conservato: [CODEX-YUZIC-ROADMAP-REBASE-20261202.md](../../../build/CODEX-YUZIC-ROADMAP-REBASE-20261202.md).

PASS indica una milestone con prova nel perimetro indicato. PARTIAL indica evidenza incompleta. BLOCKED indica un criterio d'ingresso ancora mancante. PLANNED indica una proposta o uno studio. La data di una build e il suo hash definiscono a quale revisione appartiene la prova.

## Sequenza precedente e stato attuale

| Fase | Stato | Risultato, prova e dipendenza |
| --- | --- | --- |
| 4A e 5A, Unified Discovery e Universal Queue | **PASS** per la base software | Ricerca indipendente dalle sorgenti, local-first, raccomandazioni condivise e riferimenti di coda separati dalla risorsa. 5A proiettava principalmente candidati di libreria. [5A](../../phases/Yuzic-Fase-5A-report-coordinatore.md) |
| 6A e 6A.1, Autoplay sperimentale | **PASS** per sblocco Discovery | La coda inizialmente vuota ha ricevuto candidati reali con Artist Radio e Labs spento. Nel primo giro né Next né fine naturale avanzavano. [6A](../../phases/Yuzic-Fase-6A-report-coordinatore.md) · [6A.1](../../phases/Yuzic-Fase-6A.1-report-collaudo-coda.md) |
| 6A.2, 6A.3 e 6A.4, recupero, identità, compatibilità | **PASS** per i percorsi poi collaudati | Prefetch, recupero di fine traccia, risoluzione MusicBrainz/ListenBrainz e policy audio condivisa sono stati integrati progressivamente. La 6A.4.1 ha collaudato tre transizioni. Flower In A Hurricane rimane un caso separato. [6A.2](../../phases/Yuzic-Fase-6A.2-report-coordinatore.md) · [6A.3](../../phases/Yuzic-Fase-6A.3-report-coordinatore.md) · [6A.4.1](../../phases/Yuzic-Fase-6A.4.1-collaudo-telefono-prova.md) |
| 6A.5, handoff e reporting | **PASS** client | Il primo report ha recuperato 15.974 ms dopo una conferma tardiva e il Bridge ha attestato la cronologia. Il downstream ListenBrainz e l'esecuzione mentre JS è completamente fermo hanno criteri separati. [6A.5](../../phases/Yuzic-Fase-6A.5-W-report-coordinatore.md) |
| 6A.6, artwork condiviso | **PASS** per la base software | Soggetti tipizzati, batch recording-only, cache e conservazione nell'handoff. Le prove 6A.6.1 hanno mostrato la necessità di separare il CAA release ID dalla release canonica. [6A.6](../../phases/Yuzic-Fase-6A.6-W-report-coordinatore.md) |
| 6A.6.1 Final Closure | **PARTIAL**, gate **BLOCKED** | Closure-r1 firmata e verificata, con ricerca, Artist Radio, due transizioni e artwork in coda/player osservati il 2 dicembre. La correzione `mapAlbum` è successiva alla build. Mancano verifica su APK allineato e prove di riavvio e artwork tardivo nativo. [Closure](../../phases/Yuzic-6A.6.1-Closure-Final-Report.md) · [Collaudo odierno](../../phases/closure-r1-reonboarding/ANDROID-CHECK-20261202.md) |
| 6A.7 Final Playback Stabilization | **BLOCKED** | Sospesa fino al gate 6A.6.1 e decisione esplicita di ripresa. |
| 6B Native Autonomous Playback | **PLANNED** | Nuova fase sull'infrastruttura nativa esistente, dopo la regressione 6A.7. |
| Android Auto 0 → 1 → 2 | **PARTIAL / PLANNED** | Servizio, browse e comandi sono nel codice e il manifest è impacchettato. Prima audit/DHU, poi MVP di libreria, poi coda mista e 6B. |
| Studio UI 2.0A/B/C | **PLANNED** | Studio attuale è attivo. Il nuovo redesign introduce gerarchie d'uso in incrementi indipendenti. [Studio](../../studio-ui.md) · [Sequenza](Music-First-Implementation-Sequence.md) |
| Provider Consent, Library Import Integrity | **PARTIAL / PLANNED** | Gap statici identificati. Definizione degli usi spettante al proprietario e conferma operativa dei percorsi al Hub. Lo studio è già parallelizzabile. |
| Unified Listener Profile, Universal Collection, Final Hardening | **PLANNED** | Richiedono identity e policy stabili. Raccolte miste dipendono anche da disponibilità e import. Hardening finale include test, prestazioni, accessibilità e firma del fork prima di una futura promozione. |

## Gate di ingresso

| Gate | Minimo accettabile | Prove |
| --- | --- | --- |
| **6A.6.1** | Baseline del checkout congelata per la prova. Suite completa sul delta e APK Test con hash. Seed con artist MBID affidabile e uso di Artist Radio autorizzato nel perimetro della prova. | Registrare origine/identità del candidato restituito, immagine verificata o fallback motivato, coda e passaggio via Next e selezione, player/mini player, avvio reale e comportamento al riavvio. Distinguere il limite metadata-only della notifica. Il 403 della preview precedente resta classificato separatamente. |
| **6A.7** | Esito scritto della closure, inclusi eventuali limiti accettati, più via libera del proprietario. Conservare baseline e contratto Bridge. | A. Stati distinti per ricerca, fonte temporaneamente indisponibile, identità incompleta, pool vuoto/esaurito e sorgente audio rifiutata. Resilienza della coda. B. Search deep link con root, navigazione indietro e fallback. C. Set di regressioni di Play/Next/queue tap/ended, restore, cambio output, reporting e artwork. |
| **6B** | 6A.7 stabile e matrice Android/lock screen con occorrenze e reporter osservabili. | Test successione nativa, JS sospeso, reconnection, background, ripristino durevole, sessione effimera e invio idempotente. Il perimetro nativo parte dagli intenti e dalla traccia già pronta. |
| **Auto 0 e 1** | Prima DHU sul servizio del fork. L'MVP può coprire libreria e download prima di 6B. | Scoperta app, browse, trasporto, vocali, reconnect, offline e resumption. Richiedere fixture offline con copertina protetta e test di catalogo con playlist. |
| **Auto 2** | Auto 1 e confini di proprietà definiti in 6B. | Intenti nativi con policy comune, prefetch Bridge, riconciliazione UI e report unico. |
| **Studio 2.0A** | Decisione su livelli visivi e sui gate Home orfani, con approvazione separata. Progettazione possibile subito. | Home e Settings prima. Controlli spostati leggono le preferenze esistenti, riepilogo consensi e revoca diretta. |
| **Studio 2.0B e C** | B dopo semantica Search/Library e fix navigazione. C dopo stabilizzazione 6A.7. | B per Search, Library e pagine entità. C per Player/Queue con design e test di interazione confinati alla UI. |

## Cosa studiare in parallelo

- **Android Auto 0** su manifest, MediaSession, snapshot, compatibilità DHU, senza introdurre nuovi template o servizi.
- **Provider Consent & Request Policy** dal grafo dei call site. Chiarire l'artist MBID di Artist Radio, lookup MusicBrainz non gated, la dipendenza ListenBrainz recording-only dietro Artwork e il completamento parziale degli MBID.
- **Library Import Integrity** tramite contratto Hub. Concordare stato download, import e consolidamento, conferma scan e correlazione dei record acquisition con i percorsi. Conservare log sicuri a identificativi stabili.
- **Studio visivo e Unified Listener Profile** a livello di progetto. Disegnare Home/Settings e contratto di lettura cronologia. Pianificare dedup fra fonti senza inviare nuovi scrobble.

Preview Deezer 403, deep link Search, copertina tardiva, doppie versioni e testo degli stati appartengono a correzioni circoscritte nelle fasi pertinenti. L'esito «no recommendation» richiede telemetria separata dal 503 e dall'assenza di risorse audio. Mantenere sospesi 6A.7, migrazione nativa dell'intero reporter, Universal Collection e nuove dipendenze finché i rispettivi gate sono aperti.

## Risposte per il coordinatore

1. **Dove siamo rispetto a Music First?** Il flusso di ascolto quotidiano è già unificato per ricerca, local-first, Play esterno e coda. La continuità con raccomandazioni, gli artwork e il profilo unificato hanno ancora prove o implementazioni mancanti.
2. **Quali novità esistono?** Separazione artwork/release/registrazione, resilienza cache/backup, verifica architetturale, servizio auto e pipeline di reporting sono nel codice. Template auto, integrazione 6B, redesign 2.0, Unified Listener Profile e raccolte miste sono proposte.
3. **Cosa manca per chiudere 6A.6.1?** Provare il checkout aggiornato in un APK riconoscibile, ripetere il flusso Artist Radio già osservato su closure-r1 e aggiungere i riscontri di riavvio e playback fino alla fine. Chiarire il limite della notifica e isolare il mapper di tracce MusicBrainz solo se il problema è riprodotto.
4. **Minimo per 6A.7?** Closure riproducibile con esito concordato, baseline e contratto fissati, matrice regressioni e autorizzazione di ripresa.
5. **Quanto è avanti Android Auto?** Servizio nativo con browse, search, voce, trasporto e resumption nel codice. Manifest impacchettato verificato. Manca l'accettazione su DHU o head unit.
6. **Primo redesign?** Home e Settings per gerarchia e trasparenza, poi Search/Library e pagine entità, infine Player/Queue.
7. **Quali tecnologie meritano una prova?** MediaLibraryService e DHU già compatibili. Metadata-only su Media3 1.9.0, isolato dietro guardia occorrenza. I template, gli upgrade generalizzati e un secondo player aggiungono dipendenze senza risolvere i gate correnti.
8. **Prossima singola attività.** Isolare la correzione MusicBrainz post-closure in una build Test riproducibile e usarla per un solo collaudo Artist Radio con seed verificato e autorizzato. Ogni altro filone resta in studio.

[Handover](CODEX-YUZIC-REONBOARDING-HANDOVER-20261202.md) · [Studio tecnico](../../design/CODEX-YUZIC-TECHNOLOGY-AND-DELTA-STUDY.md)
