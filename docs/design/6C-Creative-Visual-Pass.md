# 6C — Creative Visual Pass · design direction & implementation

Checkout unico `C:/Users/vesse/Progetti/yuzic`, branch `feature/6c-studio-ui`
(HEAD `90ea19ef` + questo delta non committato). 6B, 6C.1 e 6C.2A restano
integrati e intatti. Nessun APK/ADB/telefono/commit/push/tag/release.

**Esito: SOURCE PASS · VISUAL PENDING.**

## Direzione stilistica (la mia interpretazione)

«Record sleeves, not admin rows.» Yuzic legge come una collezione di dischi:
la copertina è il soggetto, il testo è la didascalia. Tre mosse coerenti:

1. **Gerarchia dell'ascolto personale.** Ciò che è tuo (ripresa, Quick Picks,
   libreria) ha peso visivo maggiore della discovery: la ripresa apre come
   featured card, i Quick Picks diventano copertine quadrate, il gruppo
   "From your library" porta un tick accent nel colore tema; i gruppi
   discovery restano eyebrow quieti.
2. **Superfici caratteristiche.** Card con fondo `colors.card` e raggio
   `rad.card`, copertine forward, menu ⋯ su scrim sopra la copertina invece
   che in riga col titolo.
3. **Due forme per due cose.** Library: Collection = griglia di card mosaico
   (2 colonne telefono, 3 finestra larga); Browse = indice compatto di righe
   con icona in superficie tintata. Non un menu uniforme.

Riuso integrale di token/hooks esistenti (`typography`, `spacing`, `colors`,
`useRadius`, `useListDensity`, `useWindowLayout`, `useScrollClearance`,
`Touchable`, `MediaImage`, `CoverMosaic`, `IconActionButton`). Nessun asset,
font, CSS o dato fittizio dal prototipo; nessuna dipendenza UI nuova.

## Evidenze usate

- `01-current-6C-test-r1/Screenshot_20261204-131255…png` (vista): Home chiaro
  con Quick Picks a righe mini-thumb e titoli troncati, Recents, Recommended.
- `READ-FIRST-Visual-Refresh-Brief.md` + `QWEN-CREATIVE-IMPLEMENTATION-MANDATE.md`.
- Codice corrente come fonte di verità; screenshot storici solo come contesto.
- Limite: le altre 6 catture correnti non renderizzate singolarmente in questa
  sessione; il brief le sintetizza. Nessuna prova visiva on-device del delta.

## Before / After per componente

| Componente | Prima | Dopo |
| --- | --- | --- |
| `QuickPicksSection` | card-riga: thumb 40pt + titolo 2 righe + ⋯ in riga | `PickCard`: copertina quadrata piena card, titolo/artist sotto, ⋯ su scrim sopra la cover; pagine/colonne/snap/handler invariati |
| `ContinuePlayingSection` | shelf orizzontale uniforme | featured card del brano più recente (cover 88pt + titolo/artist + barra di ripresa dal bookmark locale) + shelf del resto; ritorna null senza bookmark (niente hero vuoto) |
| `Explore` | eyebrow tutti uguali | tick accent (`themeColor`) sul gruppo libreria personale; discovery plain |
| `LibraryEntryRows` | righe uniformi mosaico+label+count | Collection = griglia card mosaico (2/3 col); Browse = righe compatte icona tintata + label + count + chevron; testID/count/gate/densità/route invariati |
| `SearchScreen` | campo e filtri `rad.md` | campo + filtri a pillola (`rad.pillFor`), coerenti col type strip; placeholder una riga (6C.2A) preservato |

## File modificati

- `src/features/home/components/PickCard.tsx` (nuovo) + `PickCard.test.tsx` (nuovo)
- `src/features/home/components/QuickPicksSection/index.tsx`
- `src/features/home/components/ContinuePlayingSection.tsx`
- `src/features/home/Explore.tsx` + `Explore.test.tsx` (mock radius/theme)
- `src/features/library/LibraryEntryRows.tsx` + `LibraryEntryRows.test.tsx` (mock radius/window)
- `src/features/search/SearchScreen.tsx`

## Comportamento preservato (verificato dai suite)

Play/opzioni Quick Picks (handler e sheet invariati), ripresa auto-resume,
ordinamento/pagine/peek, gate provider/consensi/disponibilità, count e route
Library, Collection/Browse, densità e finestra, filtri/retry/stati Search,
navigazione e label accessibili, clearance mini-player, temi chiaro/scuro e
palette/wallpaper via token. Nessun tocco a engine/patch/queue/repeat/
scrobbling/provider/consensi/preferenze. Player/Queue fuori scope.

## Test / gate

- Mirati Home+Library+Search: **48 suite / 363 test PASS**.
- Completo: **451 suite / 3.826 test PASS** (baseline 3.825 + 1 PickCard).
- `tsc --noEmit` pulito; `npm run lint` exit 0; architecture **8/8**;
  `git diff --check` pulito. Log in `build/*-creative.log`.
- Ambiente: dev deps ripristinate (`npm install --include=dev --ignore-scripts`)
  + patch baseline riapplicata (`patch-package --error-on-fail`); integrità
  motore/patch preservata.

## Cosa dovremmo vedere nella prossima APK

Home: ripresa in evidenza con barra di avanzamento, Quick Picks come copertine
quadrate (titoli non più troncati in riga), libreria personale marcata
dall'accent. Library: griglia di card mosaico per Collection e righe compatte
per Browse. Search: campo e filtri a pillola. Differenze percepibili senza
cambiare dati, azioni o navigazione.

## Limiti / decisioni aperte

- **VISUAL PENDING**: nessuna cattura reale del delta; il gate visivo device
  (chiaro/scuro, font grandi, stretto/largo, wallpaper, TalkBack, clearance)
  resta a Codex/proprietario sulla prossima APK.
- La cattura Player con artwork grigio (`01-current…`) è segnalata per
  diagnosi read-only separata: non toccata, nessun fallback/reset inserito.
- Artist/Album/Settings: fuori da questo incremento (evidence-gated).
- Il featured hero usa solo il bookmark locale (posizione/durata del brano):
  informa, non controlla la riproduzione.
