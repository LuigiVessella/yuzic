# Indice della documentazione

Questo è il punto di ingresso unico. La [roadmap attiva](roadmap/current.md)
prevale sui vecchi piani per stato e sequenza delle fasi; i report conservano
gli esiti della revisione che descrivono, senza certificare build successive.

| Fonte di verità | Documento |
| --- | --- |
| Visione Music First e Local First | [Visione del prodotto](product-vision.md) |
| Architettura implementata | [Architettura](architecture.md), [Continuous Discovery](continuous-discovery.md), [Universal Autoplay](universal-autoplay.md) |
| Regole di sviluppo e UI | [AGENTS](../AGENTS.md), [Contributing](../CONTRIBUTING.md) |
| Integrazioni e confini dei provider | [Integrazioni](integrations.md) |
| Build, firma e versioning del fork | [Build e release](fork-releases.md); [note versionate](releases/) |
| Roadmap e decisioni aperte | [Stato corrente e gate](roadmap/current.md) |
| Ultima milestone validata | **6A.6.1 PASS**, secondo la chiusura del proprietario; [report Closure](phases/Yuzic-6A.6.1-Closure-Final-Report.md) |
| Gate storico ancora aperto | **6A.7: sorgenti validati; gate finale r4 da verificare**, [report](phases/Yuzic-6A.7-Final-Playback-Stabilization-Report.md) |
| 6B consolidata | **Chiusa per lo scope attuale, con limiti noti**, [tre incrementi e r2](phases/Yuzic-6B-Native-Playback-Report.md) |
| Fase corrente | **6C in sviluppo: 6C.1, 6C.2A e 6C.3/6C.3.1 integrate (PARTIAL — collaudo device aperto); 6C.2B Artist/Album a code-complete sul branch (PARTIAL — collaudo device aperto); W1 wish list unificata integrata sul Hub reale (SOURCE PASS — collaudo device e Get reale aperti)**, checkout unico `C:/Users/vesse/Progetti/yuzic`, baseline `develop` dal consolidamento del 2026-12-09; [chiusura 6C.3](phases/Yuzic-6C.3-Closure-20261209.md), [report 6C.2B](phases/6C.2B-Artist-Album-Visual-Completion.md), [integrazione W1](phases/Yuzic-W1-Unified-Wishlist-20261211.md), [consolidamento operativo e APK corrente](phases/Yuzic-Single-Worktree-Test-APK-20261204.md) |
| Studio attuale e studi futuri | [Studio implementato](studio-ui.md), [studi di design](design/README.md) |
| Milestone precedenti | [Indice dei report](phases/README.md) |
| Handover e piani superati | [Archivio](archive/README.md) |

I percorsi tecnici già usati da tooling e istruzioni rimangono in `docs/`.
`docs/design/` contiene proposte e audit, non autorizzazioni operative.
APK, ZIP, screenshot, log, originali dei report e manifest restano localmente
in `build/` o `outputs/`; i collegamenti a tali prove richiedono gli artefatti
locali e non sono una promessa di disponibilità dopo un clone.

L'inventario dettagliato, le corrispondenze fra percorsi e il backup del delta
sono locali in `build/consolidation-20261202/`. Nessun artefatto firmato o
manifest SHA-256 viene riscritto dalla riorganizzazione.
