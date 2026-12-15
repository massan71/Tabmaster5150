# TabMaster5150

[English](README.md) · **Italiano**

Lettore di tablature e spartiti per chitarra: app nativa per macOS 14 Sonoma o successivo (Apple Silicon e Intel).

![TabMaster5150](docs/screenshots/score.png)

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
- **Mixer** (🎛, ⌥⌘M): per ogni strumento muto (M), solo (S) e volume, per esempio per suonare sopra al brano togliendo la chitarra.
- Scelta traccia, vista spartito/tab, impaginazione a pagina o orizzontale, zoom, stampa.
- **Spiega** (⌘E): clicca una nota o trascina sulle battute. Mostra accordo, rivolto, formula, scala compatibile, tonalità del brano e funzione armonica (I, IV, V…) in **notazione italiana e inglese** (Do = C). Funziona offline.
- **Chiedi all'AI**: spiegazione più ricca, a scelta in Impostazioni (⌘,):
  - **Claude** (`claude-opus-5-5`, con ricerca web): serve una chiave API Claude, salvata nel Portachiavi.
  - **Ollama**: un modello sul tuo Mac (`http://localhost:11434`, es. `ollama pull gpt-oss:20b`) oppure Ollama Cloud (`https://ollama.com` con chiave API). Con la chiave di ollama.com le risposte usano anche la ricerca web di Ollama.
- **Lingua**: interfaccia, menu e risposte dell'AI in italiano o inglese (Impostazioni › Lingua).
- **iCloud** (Impostazioni): libreria, preferiti, scalette e diario salvati in iCloud Drive › TabMaster5150, con backup automatico e la stessa libreria su tutti i tuoi Mac. I file aperti vengono copiati nella cartella Brani lì dentro. Le chiavi API restano solo nel Portachiavi di ogni Mac.
- **Manico**: nel pannello Spiega l'accordo o la scala selezionati compaiono sul manico (arancio = come è suonato, rosso = fondamentale). Opzione **Mancino**.
- **Trasponi / Capotasto / Accordatura**: trasposizione a semitoni, capotasto 1°–9°, accordature Drop D, Mi♭, Re, Drop C, Drop D♭, Open G, Open D, DADGAD. Le tab vengono riditeggiate mantenendo il suono. Il pannello Spiega suggerisce il capotasto che permette di usare forme aperte.
- **Loop A-B**: clicca una nota e premi A, poi clicca un'altra nota e premi B.
- **Libreria** (⌘L): ogni file aperto entra in libreria. Puoi aggiungere intere cartelle, segnare i preferiti (☆) e creare scalette.
- **Modalità palco** (⇧⌘P): schermo intero e scorrimento automatico a velocità regolabile. Con le scalette, ←/→ passano al brano precedente o successivo. PagGiù/PagSu (anche da pedaliera Bluetooth) scorrono di una schermata, Esc esce.
- **Accordatore** (⌘T): usa il microfono del Mac, con La di riferimento regolabile e corde dell'accordatura scelta.
- **Cerca online** (⇧⌘F): Songsterr, Ultimate Guitar, MuseScore, IMSLP e ricerche web per Guitar Pro, PDF, MIDI e accordi. I file scaricati finiscono in `Download/TabMaster5150` e si aprono da soli. "Trova con AI" propone link con la ricerca web.

- **Esercizi** (🎯):
  - **Allenatore di velocità**: loop della selezione che parte lento e accelera di qualche percento ogni N giri fino all'obiettivo.
  - **Base di accompagnamento** (⌘B): batteria, basso e tastiera generati dagli accordi del brano (rock, ballata, shuffle), da rallentare e mettere in loop.
  - **Orecchio**: riconosci intervalli e tipi di accordo, tre livelli.
  - **Quiz sul manico**: indovina la nota sul punto evidenziato (rispetta accordatura e mancino).
  - **Diario di pratica** (⌘D): tempo di studio per giorno e per brano e velocità massima raggiunta, registrati da soli.
- **Esporta** Guitar Pro (⇧⌘E) dopo trasposizione o cambio accordatura, e PDF dalla finestra di stampa (⌘P).
- **Brani simili** (nel pannello Spiega): l'AI stima genere e stile del brano aperto e propone 8 brani da studiare con link alle tab.

## Installazione con Homebrew

```bash
brew install --cask massan71/tap/tabmaster5150
```

Aggiorna con `brew upgrade --cask tabmaster5150`, rimuovi con `brew uninstall --cask tabmaster5150` (`--zap` toglie anche libreria, diario e impostazioni). L'app non ha un Developer ID Apple: dopo l'installazione il cask la firma localmente (ad-hoc) sul tuo Mac e toglie la quarantena.

## Pubblicare una nuova versione

1. Aumenta `version` in `package.json` e fai commit.
2. Sul Mac, con `gh` collegato e `homebrew-tap` clonato accanto a questo repository (o in `~/homebrew-tap`): `./scripts/release.sh`
   Lo script esegue i test, compila l'app Swift universale (`macos/build.sh`), la firma ad-hoc, pubblica la release GitHub e aggiorna `Casks/tabmaster5150.rb` nel tap.

## Sviluppo

App nativa (Swift, AppKit + WKWebView con alphaTab), serve Xcode o i Command Line Tools:

```bash
macos/build.sh                # crea macos/build/TabMaster5150.app (universale, firmata ad-hoc)
macos/build.sh --arm64-only   # più veloce, solo Apple Silicon
open macos/build/TabMaster5150.app
```

L'interfaccia (spartito, teoria, esercizi) è in `src/renderer` ed è condivisa con la versione Electron, che resta utile per sviluppare e provare da Linux:

```bash
npm install
npm start           # avvia la versione Electron
npm test            # test di convertitori, teoria, trasposizione, accordatore
npm run dist:mac    # crea dist/mac-arm64/TabMaster5150.app
node scripts/make-samples.mjs   # rigenera i file di esempio in samples/
```

Stack: Swift 5 / AppKit + WKWebView (app nativa), Electron 45 (versione di sviluppo), alphaTab 1.9 (rendering e sintetizzatore), @tonejs/midi, @anthropic-ai/sdk.
Struttura: `macos/Sources` (app Swift: finestre, menu, libreria, Portachiavi, AI, ricerca, accordatore), `src/main` (Electron), `src/shared` (riconoscimento formati, MIDI e ASCII → alphaTex), `src/renderer` (interfaccia, teoria musicale, ChordPro, finestra di ricerca).

## Licenza

TabMaster5150 è software libero con licenza [GNU GPL v3](LICENSE).

## Licenze di terze parti

alphaTab (MPL-2.0), font Bravura (SIL OFL), soundfont GeneralUser GS di S. Christian Collins (licenza libera, vedi LICENSE-GeneralUser.txt), @tonejs/midi (MIT), Anthropic SDK (MIT).
