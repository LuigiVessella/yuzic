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
| Consolidamento corrente | **6A.7: sorgenti validati; gate finale r4 da verificare**, [report](phases/Yuzic-6A.7-Final-Playback-Stabilization-Report.md) |
| Fase successiva | **6B Native Autonomous Playback**, [ramo preparato](roadmap/6B-preparation.md); implementazione subordinata al mandato e ai gate della [roadmap](roadmap/current.md#ingresso-in-6b) |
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
