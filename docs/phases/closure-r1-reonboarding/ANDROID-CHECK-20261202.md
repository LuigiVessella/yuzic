# Collaudo Android della 6A.6.1-closure-r1

> Stato documentale: report storico; risultati riferiti alla revisione descritta. Per lo stato corrente: [indice](../../README.md) e [roadmap](../../roadmap/current.md). Originale locale conservato: [ANDROID-CHECK-20261202.md](../../../build/closure-r1-reonboarding/ANDROID-CHECK-20261202.md).

Il 2 dicembre 2026 il proprietario ha collegato il Mi MIX 2S e autorizzato il collaudo. Il SHA-256 dell'APK installato, letto sul dispositivo, coincide con la closure-r1 locale `ce8555c10d66e9740ba3d65c7d03a6c230a59820020f5f7b307d1faf47bcc30c`. La prova riguarda quella build, anteriore alla modifica finale di `mapAlbum.ts`.

| Ora CET | Azione ed esito |
| --- | --- |
| 11:19:23.985 | Play integrale di «Esibizionista», riga Annalisa in Ricerca. L'omonimo con artista sconosciuto è rimasto distinto. Il motore avanza alle 11:19:52.134. |
| 11:20:16.818 | Successiva dalla coda. «La vita va presa a morsi» parte e la copertina compare nel riepilogo e nella riga attiva. |
| 11:20:31.702 | Tap su «Che t’o dico a fa’», già con copertina nella coda. Attivazione Bridge confermata alle 11:20:35.915, avanzamento nativo alle 11:20:36.359. |
| 11:20:51 | «Che t’o dico a fa’» messa in pausa a 14.733 ms. La stessa copertina era visibile in coda, player e mini player. |

[Ricerca](../../../build/closure-r1-reonboarding/probe.png) · [Coda iniziale](../../../build/closure-r1-reonboarding/queue.png) · [Coda dopo Successiva](../../../build/closure-r1-reonboarding/queue-next.png) · [Player](../../../build/closure-r1-reonboarding/player.png) · [Mini player](../../../build/closure-r1-reonboarding/mini-player.png) · [MediaSession](../../../build/closure-r1-reonboarding/player.log)

Le righe presentano stati diversi. Le due copertine di Angelina Mango appaiono dopo una prima cattura con riquadri neutri. Alcuni suggerimenti Fedez mantengono il ripiego con iniziali. La prova non identifica la causa di ogni singolo fallback. La diagnostica registra a 11:19:44.546 il seed con recording e artist MBID dalla cache e a 11:19:45.698 sette candidati riconciliati da Artist Radio dopo il batch dei metadati. I log mostrano poi proiezioni e attivazioni dei successori. Il Bridge ha riconosciuto la cronologia per «La vita va presa a morsi» con 12.235 ms in modalità `disabled`. Non è stata verificata la consegna ListenBrainz. [Log filtrati](../../../build/closure-r1-reonboarding/diagnostics.log)

Restano da provare il delta post-closure del mapper MusicBrainz su un APK corrispondente, un giro integrale fino alla fine sulla 6A.6.1, riavvio e artwork tardivo della notifica. Il metadata testuale in MediaSession è stato osservato. Per Android Auto il binario DHU non è presente nel percorso SDK standard controllato e il giro riguarda il telefono. Preferenze e consensi non sono stati cambiati. La coda di prova è rimasta in pausa.
