# Visione del prodotto — Music First

Yuzic deve presentare una libreria musicale personale e un flusso di ascolto
coerente fra copie scaricate, catalogo del server e audio esterno. Brani,
artisti, album, playlist e sessioni sono il linguaggio dell'interfaccia;
provider, protocolli e download sono il mezzo per renderli disponibili.

- **Local First:** una copia scaricata o una corrispondenza affidabile nella
  libreria precede la preparazione di una risorsa esterna.
- **Identità distinta dalla disponibilità:** trovare una registrazione non
  dimostra che esista audio completo, compatibile o già pronto.
- **Contesto rispettato:** album e playlist mantengono ordine, selezione,
  shuffle e repeat. L'Autoplay di una selezione singola usa le opzioni e le
  fonti già autorizzate, senza cambiare i consensi.
- **Continuità senza perdita di controllo:** la coda logica può contenere
  candidati pending; il player riceve soltanto risorse riproducibili.
  Fallimenti e timeout hanno limiti espliciti e non cancellano i candidati
  validi indiscriminatamente.
- **Ascolto attribuito con prudenza:** durata musicale, tempo ascoltato,
  sessione audio e registrazione di un ascolto sono grandezze distinte.
  Un file troncato non deve diventare automaticamente uno scrobble valido.
- **Privacy e chiarezza:** fonti opzionali, stato effettivo e provenienza sono
  comprensibili; configurare un servizio non equivale ad autorizzarne ogni uso.

Questi sono principi di prodotto, non una dichiarazione che tutte le capacità
siano già complete. Il funzionamento implementato è descritto
nell'[architettura](architecture.md); consegne e limiti sono nella
[roadmap](roadmap/current.md). La [visione storica del 29 novembre](archive/2026-11-29-handover/01-PROJECT-VISION.md)
rimane conservata insieme al relativo handover.
