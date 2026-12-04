# Roadmap corrente — 4 dicembre 2026

Fonte corrente per sequenza, gate e decisioni. Gli snapshot precedenti sono
nell'[archivio](../archive/README.md) e mantengono i risultati osservati allora.
La chiusura amministrativa dichiarata dal proprietario non sostituisce una
prova mancante sul binario specifico.

| Filone | Stato corrente | Prova o prossimo gate |
| --- | --- | --- |
| 6A.6.1 Artwork Reliability | **PASS** | Chiusura acquisita dal proprietario; [Closure finale](../phases/Yuzic-6A.6.1-Closure-Final-Report.md). I precedenti PARTIAL rimangono storici. |
| 6A.7 Final Playback Stabilization | **Sorgenti validati; gate finale r4 da verificare** | [Fixture e patch client](../phases/Yuzic-6A.7-Final-Playback-Stabilization-Report.md). r4 disponibile, hash e firma verificabili; la sola build riuscita non costituisce PASS Android finale. |
| 6B Native Autonomous Playback | **Chiusa per lo scope attuale, con limitazioni note** | [Tre incrementi e r2](../phases/Yuzic-6B-Native-Playback-Report.md): build/install Android PASS, Repeat One/All PASS manuale del proprietario. Next esterno, glitch nero, suspend/recovery estesi, iOS e DHU non certificati da questa chiusura. |
| 6C Studio UI 2.0 | **In sviluppo: 6C.1 Home/Settings e 6C.2A Search/Library integrate** | Checkout operativo unico `C:/Users/vesse/Progetti/yuzic`, branch `feature/6c-studio-ui`; [consolidamento, gate e APK Test corrente](../phases/Yuzic-Single-Worktree-Test-APK-20261204.md). 6B già riconciliata PASS; 6C.2B Artist/Album e verifica visiva reale restano pendenti. |
| Android Auto | **Infrastruttura presente; collaudo DHU pendente** | Nessuna deduzione di compatibilità dalla sola presenza del servizio. [Studio tecnico storico](../design/CODEX-YUZIC-TECHNOLOGY-AND-DELTA-STUDY.md). |
| Studio UI 2.0 — sviluppi successivi | **Oltre Home/Settings: progettazione separata** | [Design e audit](../design/README.md); 6C.1 integrata, ulteriori redesign richiedono un mandato circoscritto. |
| Music Intelligence, profilo e raccolte unificate | **Studi e decisioni aperte** | Nessuna nuova importazione della cronologia, route di reporting o integrazione implicita. |

## Ingresso in 6B — baseline storica del 2 dicembre

1. Consolidare codice verificato, documentazione corrente e storico in commit
   locali separati, conservando il delta originale e le prove.
2. Verificare il gate finale dell'APK `6A.7-test-r4`: identità, firma, hash,
   corrispondenza con i sorgenti e riscontro operativo riferito proprio alla
   r4. Non riutilizzare il PASS di Ricerca/Next r3 come collaudo r4.
3. Registrare commit di consolidamento, manifest dei sorgenti e artefatti
   immutati come baseline recuperabile.
4. Su indicazione successiva del proprietario, preparare il branch
   `feature/6b-native-autonomous-playback` dalla baseline consolidata senza
   attendere la redazione del verbale. La preparazione non sostituisce il
   gate operativo né definisce il primo intervento nativo.

La r4 locale dichiara package `com.arinora.rawarr.test`, versione
`2.19.1-lv.1-test`, codice 59, certificato Test esistente e SHA-256
`6304abef37a1e8916b5b2b82c1fcf8386041effb0c61ecb6599982da61a4bcb8`.
Metadati e prove originali restano in `build/`. Il gate operativo finale r4
e un mandato che identifichi esattamente il primo delta 6B non risultano nei
documenti inventariati. Il verbale verrà fornito separatamente; il codice
6B non parte per deduzione da uno studio. [Consolidamento](../phases/Yuzic-6A.7-Consolidation-20261202.md).

## Versioning

La versione corrente rimane `2.19.1-lv.1`. `2.20.0-lv.1` è una possibile
versione futura, non adottata: un nuovo branch non richiede un bump.
Preparare un'eventuale release con il [tooling del fork](../fork-releases.md),
aggiornando insieme package, lockfile, codice Android e note. Nessun cambio
di identità o certificato; nessun tag o rilascio durante il consolidamento.

## Decisioni aperte

- Proprietà degli intenti e dell'handoff nativo di una risorsa già pronta;
  mantenere una sola sessione e una sola titolarità del reporting.
- Confine fra ripresa durevole e sessioni Bridge effimere; comportamento con
  JS sospeso, Activity ricreata e processo morto da verificare separatamente.
- Artwork nativo tardivo con soli metadata: studio da isolare, senza
  cambiare URI, playhead o contatore ascoltato; non è il mandato implicito 6B.
- Accettazione DHU/Auto e gerarchie Studio 2.0 hanno gate separati.
- Download SoulSync dichiarato pronto mentre incompleto e file temporanei
  dopo annullamento restano limiti Hub esterni alla patch client 6A.7.

Il rapporto Hub `Yuzic-Hub-6A.7-EndedEarly-Reporting-Correlation.md` non è
presente nel checkout: la diagnosi acquisita resta attribuita al riepilogo
del proprietario, senza inventare ulteriori prove.
