# TabMaster5150

Lettore di tablature e spartiti per chitarra, per macOS (Apple Silicon).

> **Tributo.** TabMaster5150 è un omaggio a Eddie Van Halen. Non è affiliato, sponsorizzato o approvato da Fender, EVH o dagli eredi di Eddie Van Halen. Tutti i marchi appartengono ai rispettivi proprietari. L'icona è un disegno originale a strisce, non una riproduzione di grafiche registrate.

## Formati

| Formato | Estensioni | Come viene letto |
|---|---|---|
| Guitar Pro 3, 4, 5, 6, 7, 8 | .gp3 .gp4 .gp5 .gpx .gp | nativo (alphaTab), con riproduzione |
| MusicXML | .xml .musicxml .mxl | nativo, con riproduzione |
| Capella, alphaTex | .capx .atex | nativo |
| MIDI | .mid .midi .kar | convertito in spartito + tab (ritmo quantizzato a 1/16; chitarra e basso anche in tab) |
| Tab di testo ASCII | .txt .tab | convertita in tab (ritmo stimato dalla spaziatura) + testo originale |
| ChordPro / accordi sopra il testo | .cho .chopro .crd | impaginato, accordi cliccabili |
| PDF, immagini | .pdf .png .jpg … | visualizzati |
| PowerTab, TuxGuitar, TablEdit, MuseScore, Sibelius, Finale, ABC | .ptb .tg .tef .mscz … | non leggibili: l'app spiega come convertirli (TuxGuitar → .gp5, MuseScore → MusicXML) |

## Funzioni

- Riproduzione con suoni di chitarra, velocità 25–150%, metronomo, conteggio iniziale, loop della selezione.
- Scelta traccia, vista spartito/tab, impaginazione a pagina o orizzontale, zoom, stampa.
- **Spiega** (⌘E): clicca una nota o trascina sulle battute. Mostra accordo, rivolto, formula, scala compatibile, tonalità del brano e funzione armonica (I, IV, V…) in **notazione italiana e inglese** (Do = C). Funziona offline.
- **Chiedi all'AI**: spiegazione più ricca con Claude (`claude-opus-5-5`, con ricerca web). Serve una chiave API Claude da inserire in Impostazioni (⌘,), salvata cifrata nel Portachiavi.
- **Cerca online** (⇧⌘F): Songsterr, Ultimate Guitar, MuseScore, IMSLP e ricerche web per Guitar Pro, PDF, MIDI e accordi. I file scaricati finiscono in `Download/TabMaster5150` e si aprono da soli. "Trova con AI" propone link con la ricerca web.

## Sviluppo

```bash
npm install
npm start           # avvia l'app
npm test            # test dei convertitori e della teoria
npm run dist:mac    # crea dist/mac-arm64/TabMaster5150.app
node scripts/make-samples.mjs   # rigenera i file di esempio in samples/
```

Stack: Electron 45, alphaTab 1.9 (rendering e sintetizzatore), @tonejs/midi, @anthropic-ai/sdk.
Struttura: `src/main` (processo principale, riconoscimento formati, AI), `src/converters` (MIDI e ASCII → alphaTex), `src/renderer` (interfaccia, teoria musicale, ChordPro, finestra di ricerca).

## Licenze di terze parti

alphaTab (MPL-2.0), font Bravura (SIL OFL), soundfont Sonivox (Apache-2.0), @tonejs/midi (MIT), Anthropic SDK (MIT).
