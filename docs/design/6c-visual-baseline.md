# 6C ? Studio UI 2.0: visual baseline

Data: 2026-12-04. Stato: **baseline documentale pronta per revisione progettuale**.
Music First, Local First, Provider Agnostic. Redesign evolutivo della Studio
esistente; nessuna modifica UI o autorizzazione a implementare contenuta qui.

## Baseline e isolamento dalla 6B

- Worktree: `C:/Users/vesse/Progetti/yuzic-6c-studio-ui`.
- Branch: `feature/6c-studio-ui`.
- HEAD di partenza: `e5f27699137d9534fbbf184e14a4e553a53462fa`.
- Tree: `c96cd7e0018e9a369f17c6b75b788bd2f0c68e8d`.
- Provenienza: consolidamento 6A.7, commit
  ?Archive milestone history and preserve generated artifacts outside Git?.
  Confermato dai metadati locali `build/consolidation-20261202/baseline.json`
  del checkout principale e dal relativo oggetto Git.
- Sorgenti consolidati: gate gi? registrato di 447 suite / 3.799 test, TypeScript,
  lint e architecture 8/8 PASS. Non rieseguito per questa preparazione documentale.
  **L'accettazione runtime finale della 6A.7-r4 rimane pendente**:
  questa baseline non equivale a dichiarare PASS definitivo della fase.
- Il checkout 6B resta su `feature/6b-native-autonomous-playback`,
  HEAD `d8213e9fe53697bff05146238578d3613c2bfcbe`, con 13 file
  modificati/non tracciati al rilevamento iniziale. Il delta tra i due HEAD
  riguarda soltanto tre documenti, non i sorgenti.
- Nessun file sporco 6B ? stato importato. Nessun commit, cherry-pick, reset,
  clean, APK, installazione, acquisizione sul telefono o ascolto eseguito.

Per lo stato delle altre fasi leggere la [roadmap della baseline](../roadmap/current.md)
e la [preparazione 6B nel checkout principale](../../../yuzic/docs/roadmap/6B-preparation.md).
Il secondo collegamento ? locale e non portabile fuori da questi worktree.

## Evidenze e attendibilit?

Sono stati inventariati i file immagine in `build/`, `outputs/` e
`assets/screenshots/` del checkout principale, escludendo cache native/tooling.
L'inventario non implica ispezione visiva di ogni immagine.
Sono state esaminate le nove immagini collegate sotto; otto sono copiate
senza alterazioni in `build/6c-visual-baseline/evidence/` di questo worktree.
L'immagine Artist era gi? tracciata. Nessun originale spostato o cancellato.

- [Inventario dettagliato locale](../../build/6c-visual-baseline/inventory.json).
- [Manifest delle evidenze con dimensioni, provenienza e SHA-256](../../build/6c-visual-baseline/evidence-manifest.json).
- [Snapshot Git e hash del delta 6B preesistente](../../build/6c-visual-baseline/original-state.json).
- Le copie sotto `build/` sono ignorate da Git: questi link funzionano nel
  worktree locale preparato, non in un clone privo degli artefatti.
  Conservare manifest e copie insieme prima di trasferire la revisione.
- La provenienza ?6A.7?/?6B? deriva dalla cartella e dai nomi delle evidenze;
  l'hash del PNG garantisce integrit?, non prova da solo il commit dell'APK
  che lo ha prodotto. Non ? stato effettuato un nuovo rendering del commit.
- I confronti chiaro/scuro, tonalit? da copertina, lingua e contenuti diversi
  non dimostrano regressioni. I timestamp del filesystem non certificano la
  data di acquisizione. Le immagini restano locali, senza pubblicazione.

## Mappa delle otto schermate

I percorsi indicano il codice della baseline 6A.7, letto senza modificarlo.

| Schermata | Entrata e componenti correnti | Struttura da preservare | Evidenza e copertura |
| --- | --- | --- | --- |
| Home | [route](<../../src/app/(home)/(tabs)/(home)/index.tsx>), [HomeScreen](../../src/features/home/HomeScreen.tsx) | Header/account, ripresa, sezioni libreria, discovery distinta, dock persistente | [Home r4](../../build/6c-visual-baseline/evidence/home-r4.png): cattura a pagina scorsa, non header completo delle sezioni iniziali |
| Settings | [route](<../../src/app/(home)/settings/index.tsx>), [home](../../src/features/settings/home/index.tsx), SettingsCard/SettingsRow/Header | Profilo, gruppi di impostazioni e sottopagine; account e sorgenti restano separati dai contenuti musicali | [Playback settings storico 6A4.1](../../build/6c-visual-baseline/evidence/settings-playback-historical.png); manca cattura della root Settings attuale |
| Search | [route](<../../src/app/(home)/(tabs)/(search)/search.tsx>), [SearchScreen](../../src/features/search/SearchScreen.tsx) | Campo ricerca, filtri, tipi risultato, righe con azione primaria e menu; browse senza query | [Browse r4](../../build/6c-visual-baseline/evidence/search-browse-r4.png), [risultati 6A.7](../../build/6c-visual-baseline/evidence/search-results-6a7.png); il nome originale ?search-result? della prima immagine ? fuorviante: mostra generi |
| Library | [route](<../../src/app/(home)/(tabs)/(library)/index.tsx>), [LibraryEntryRows](../../src/features/library/LibraryEntryRows.tsx) | Indice stabile Collection/Browse, entit? e filtri; raccolte su schermate dedicate | [Library 6A.7](../../build/6c-visual-baseline/evidence/library-6a7.png), tema chiaro e dock senza brano |
| Artist | [route](<../../src/app/(home)/(tabs)/(home,search,library)/artistView.tsx>), [ArtistScreen](../../src/features/artist/ArtistScreen.tsx), Header e Content | Identit? artista, contenuti locali/esterni, azioni e provenienza | [Asset storico](../../assets/screenshots/artist.png): ritratto centrato e sfondo sfocato; non rappresenta il contratto Studio corrente. Manca screenshot Artist aggiornato |
| Album | [route](<../../src/app/(home)/(tabs)/(home,search,library)/albumView.tsx>), [AlbumScreen](../../src/features/album/AlbumScreen.tsx), DetailHeader | Artwork, titolo/stato in libreria, metadati, azioni principali, tracce, menu | [Album da 6B-r1](../../build/6c-visual-baseline/evidence/album-6b-r1-reference.png): solo riferimento visivo supplementare, non prova runtime del commit 6A.7 |
| Player | [PlayingScreen](../../src/features/player/PlayingScreen.tsx), [PlayerHost](../../src/features/player/PlayerHost.tsx), PlayingBar | Espansione dal dock, artwork, titolo/artista, progresso, trasporto, Lyrics/Queue/Connect | [Player 6A.7](../../build/6c-visual-baseline/evidence/player-6a7.png); inventario visivo soltanto |
| Queue | [Queue](../../src/features/player/components/Queue.tsx), montata da PlayingScreen | Brano corrente, coda esplicita, raccomandati, controlli per riga e stato | [Queue r3](../../build/6c-visual-baseline/evidence/queue-r3.png): sezione Recommended next e metadati troncati; nessuna deduzione sulla logica |

### Navigazione esistente

La [tab bar](<../../src/app/(home)/(tabs)/_layout.tsx>) espone
Home ? Search ? Library, con mini player/dock condiviso.
Album e Artist si aprono dalle tre aree senza richiedere nuove tab.
Settings ? una destinazione distinta raggiungibile dall'area account.
Il player ? ospitato da PlayerHost/PlayerExpansion; Queue ? un pannello del player,
non una quarta tab n? una nuova route da introdurre.

## Riferimenti progettuali gi? disponibili

| Riferimento | Uso in revisione |
| --- | --- |
| [Visione prodotto](../product-vision.md) | Music First: contenuto musicale al centro; Local First: libreria utile anche senza discovery; Provider Agnostic: capacit? e provenienza, non schermate guidate dal nome del server |
| [Studio implementato](../studio-ui.md) | Contratto corrente: artwork leggibile, gerarchie compatte, header e azioni condivisi, superfici compatibili con sfondo personalizzato |
| [Prototipi e limiti](../../outputs/ui-prototypes/README.md) | Indice dei mockup, non evidenza di funzionalit? consegnate |
| [Studio HTML](../../outputs/ui-prototypes/yuzic-studio.html) | Seconda proposta, flussi interattivi e riferimenti per tutte le aree principali; dati/azioni simulati |
| [Primo prototipo HTML](../../outputs/ui-prototypes/yuzic-ui.html) | Confronto storico, non specifica da applicare letteralmente |
| [Settings e Studio 2.0](Music-First-Settings-Architecture.md) | Studio progettuale da sottoporre a revisione; nessuna migrazione di preferenze autorizzata |
| [Matrice UX storica](Music-First-UX-Priority-Matrix.md) | Domande e priorit? da verificare sulle evidenze, non elenco di difetti attuali certificati |
| [Architettura della baseline](../architecture.md), [integrazioni](../integrations.md) | Confini esistenti: nessun nuovo endpoint o percorso di riproduzione per rendere credibile un mockup |

Gli HTML sono mockup autonomi gi? disponibili, con immagini incorporate:
non sono render React Native e non sono stati eseguiti come test runtime in
questa attivit?. I loro colori CSS, dimensioni e stati simulati non diventano
automaticamente token o requisiti dell'app.

## Sistema UI riutilizzabile

| Area | Fonti attuali | Indicazione per 6C |
| --- | --- | --- |
| Colori | [presets.ts](../../src/features/theme/presets.ts), useTheme/useActiveTheme, useCoverAccent, ScreenBackground | Palette chiara/scura e accento personale derivato; wash artwork opzionale. Esempi default: background chiaro #F2F2F7, card #fff; scuro #000 e #222. Usare ruoli semantici, non copiare il rosa degli screenshot |
| Tipografia | [typography.ts](../../src/constants/typography.ts) | hero, display, screenTitle, sectionTitle, rowTitle/rowSubtitle, caption; leading scalato. cappedTypography e fontScaleCap nei controlli ad altezza strutturale |
| Spaziatura e forma | [design.ts](../../src/constants/design.ts), useRadius/useListDensity | page 16, section 24, rowGap 12, inlineGap 8 come valori base; layout e raggio seguono le scelte esistenti. Non ricavare misure dai pixel dello screenshot |
| Layout | [features/layout](../../src/features/layout), [library/layout](../../src/features/library/layout.ts), [playerLayout](../../src/features/player/playerLayout.ts) | Larghezza della finestra, cap leggibile, griglie e artwork responsivi; clearance reale del dock con useScrollClearance |
| Header e contenuti | [TabHeader](../../src/components/TabHeader.tsx), [DetailHeader](../../src/components/DetailHeader.tsx), [MediaTile](../../src/features/home/components/MediaTile.tsx), [SectionShelfHeader](../../src/features/home/components/SectionShelfHeader.tsx), LibraryEntryRows | Riutilizzare gerarchie e navigazione; Home per selezioni dinamiche, Library per collezioni esaustive |
| Settings | [SettingsCard](../../src/features/settings/components/SettingsCard.tsx), [SettingsRow](../../src/features/settings/components/SettingsRow.tsx), [Header](../../src/features/settings/components/Header.tsx) | Conservare struttura condivisa anche nelle sottopagine |
| Interazione e fogli | [Touchable](../../src/components/Touchable.tsx), [EntityOptionsSheet](../../src/features/entity-actions/EntityOptionsSheet.tsx), [OptionSheetPrimitives](../../src/components/options/OptionSheetPrimitives.tsx) | Hit target, label tradotte, feedback comune; menu ? e scaffold BottomSheetModal. Nessuna azione nuova ricavata da un mockup |
| Stati e movimento | Skeleton*, SpinningLoaderCircle, StatusBanner; motion/shadow/stateLayer in design.ts | Loading neutro, errore/offline espliciti, accento riservato a scelta/identit?. Nessuna animazione nuova approvata |

## Incoerenze visibili e domande da revisionare

| Rilievo | Evidenza / affidabilit? | Passo progettuale proposto, senza patch |
| --- | --- | --- |
| Placeholder Search lungo parzialmente tagliato verticalmente | Browse r4: visibile nell'immagine, causa non diagnosticata | Verificare spazio del campo, testo localizzato e scala font; non ridurre globalmente la tipografia |
| Sottotitoli Queue ?Recomme...? troncati | Queue r3: osservazione visiva confermata | Valutare gerarchia di artista, stato e provenienza preservando drag/remove e semantica dei candidati |
| Avatar/header Search con riquadro grigio, contro avatar Home isolato | Due screenshot r4: condizione transitoria/focus possibile | Confrontare in futuro schermate ferme con medesimi tema e stato; nessun difetto di stile dichiarato |
| Lingua inglese con contenuti italiani, ?Unknown Artist? e artwork mancanti | Home r4 e Queue: stati di contenuto diversi | Separare fallback/metadati da problemi grafici; non cambiare provider o raccomandazioni |
| Artist storico diverso dalla Studio documentata | Asset iOS centrato/sfocato, docs/studio-ui.md e Header corrente | Usare il codice come baseline, richiedere evidenza aggiornata prima di ridisegnare l'hero |
| Settings meno documentata delle aree musicali | Disponibile solo sottopagina Playback storica | Acquisire root e gruppi senza esporre host/account; revisione soltanto visiva, nessuna preferenza da migrare |
| Comparabilit? incompleta | Library chiara, Home/Search scure, Album supplementare 6B | Preparare poi serie coerente; queste immagini non costituiscono una golden suite |

La schermata nera, Repeat e disponibilit? di Next esterno segnalati durante il
collaudo 6B rimangono nel relativo gate runtime del checkout principale.
Non sono assunti come difetti estetici n? trattati modificando player o Media3.

## Copertura da completare prima dell'implementazione

Per la revisione sono gi? disponibili mappa, codice, nove immagini e due mockup.
Mancano soprattutto Artist aggiornato e root Settings; inoltre una serie uniforme
chiaro/scuro, font aumentato, finestra ampia, offline/empty/loading/error e
contenuti locali/esterni confrontabili. Nessuno di questi stati ? dichiarato
verificato da questa raccolta.

Nuove acquisizioni sul telefono richiedono autorizzazione esplicita; non eseguite.
Le eventuali catture dovranno evitare credenziali, indirizzi privati e informazioni
account, mantenendo identificabili versione e configurazione visiva.
Prima di modificare UI: revisione delle evidenze e delimitazione del primo delta.
Player, Media3, Bridge, consensi, preferenze persistite e raccomandazioni restano
fuori dallo scope di questa preparazione.

## Verifiche di questa consegna

Worktree creato dall'oggetto Git consolidato, senza trasportare il delta 6B.
Verifica di hash delle copie e link locali; snapshot per controllare l'integrit?
del checkout originale. Esiti dettagliati in
[validation.json](../../build/6c-visual-baseline/validation.json).
Nessun test JS/native rieseguito: modifiche solo documentali, nessun codice UI.
