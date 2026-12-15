# TabMaster5150

**English** · [Italiano](README.it.md)

A guitar tab and sheet music reader for macOS. It opens Guitar Pro, MusicXML, MIDI, ASCII tabs, ChordPro and PDF files, plays them back, explains the theory behind what you select (in English and Italian notation) and helps you practise. Native app for macOS 14 Sonoma or later, on Apple silicon and Intel.

![Score with the Explain panel](docs/screenshots/score.png)

> **Tribute.** TabMaster5150 is a homage to Eddie Van Halen. It is not affiliated with, sponsored or endorsed by Fender, EVH or the Eddie Van Halen estate. All trademarks belong to their owners. The icon is an original striped design, not a copy of any registered artwork.

## Install

```bash
brew install --cask massan71/tap/tabmaster5150
```

Update with `brew upgrade --cask tabmaster5150` and remove with `brew uninstall --cask tabmaster5150` (`--zap` also removes the library, practice diary and settings).

The app has no Apple Developer ID and is not notarized: after installing, the cask signs it locally on your Mac (ad-hoc) and removes the quarantine flag, so macOS opens it normally. You can also download the zip from [Releases](https://github.com/massan71/Tabmaster5150/releases).

## Formats

| Format | Extensions | How it is read |
|---|---|---|
| Guitar Pro 3, 4, 5, 6, 7, 8 | .gp3 .gp4 .gp5 .gpx .gp | natively (alphaTab), with playback |
| MusicXML | .xml .musicxml .mxl | natively, with playback |
| Capella, alphaTex | .capx .atex | natively |
| MIDI | .mid .midi .kar | converted to score + tab (rhythm quantised to 1/16; guitar and bass also as tab) |
| ASCII text tabs | .txt .tab | converted to tab (rhythm estimated from spacing) + original text |
| ChordPro / chords over lyrics | .cho .chopro .crd | laid out, chords clickable |
| PDF, images | .pdf .png .jpg … | displayed |
| PowerTab, TuxGuitar, TablEdit, MuseScore, Sibelius, Finale, ABC | .ptb .tg .tef .mscz … | not readable: the app explains how to convert them (TuxGuitar → .gp5, MuseScore → MusicXML) |

## Features

**Reading and playback**
- Playback with guitar sounds, speed 25–150%, metronome, count-in, loop of the selection, A-B loop.
- **Mixer** (🎛, ⌥⌘M): mute, solo and volume for every instrument, e.g. to play along with the guitar muted.
- Track choice, score/tab view, page or horizontal layout, zoom, print and PDF.
- **Transpose / Capo / Tuning**: transpose by semitones, capo 1–9, Drop D, Eb, D, Drop C, Drop Db, Open G, Open D, DADGAD. Tabs are re-fingered keeping the same sound; the app suggests a capo that lets you use open shapes.
- **Export** to Guitar Pro (⇧⌘E) after transposing or retuning.

**Theory**
- **Explain** (⌘E): click a note or drag over bars to see the chord, inversion, formula, matching scales, key of the song and harmonic function (I, IV, V…), in **English and Italian notation** (C = Do). Works offline.
- **Fretboard** diagrams of the selected chord or scale (orange = as played, red = root), with a **left-handed** option.
- **Ask the AI** for a richer explanation, with the provider you choose in Settings (⌘,):
  - **Claude** (`claude-opus-5-5`, with web search), using your Claude API key, kept in the macOS Keychain;
  - **Ollama**, a model on your Mac (`http://localhost:11434`, e.g. `ollama pull gpt-oss:20b`) or Ollama Cloud (`https://ollama.com` with an API key). With an ollama.com key, answers also use Ollama web search.
- **Similar songs**: the AI estimates the genre and style of the open song and suggests 8 songs to learn, with links to the tabs.

**Practice** (🎯)

![Practice tools](docs/screenshots/practice.png)

- **Speed trainer**: loops the selection, starting slow and speeding up every few loops until your target.
- **Backing track** (⌘B): drums, bass and keys generated from the song's chords (rock, ballad, shuffle).
- **Ear training**: intervals and chord types, three levels.
- **Fretboard quiz**: name the highlighted note (follows your tuning and left-handed setting).
- **Practice diary** (⌘D): time per day and per song and top speed, recorded automatically.
- **Tuner** (⌘T) using the Mac's microphone, with adjustable reference A.

**Library and stage**
- **Library** (⌘L): every file you open is added; add whole folders, mark favourites and build setlists.
- **Stage mode** (⇧⌘P): full screen with auto-scroll. With setlists, ←/→ move to the previous/next song; Page Down/Up (also from a Bluetooth pedal) scroll one screen.
- **iCloud** (Settings): library, favourites, setlists and diary are kept in iCloud Drive › TabMaster5150, as a backup and to share the same library across your Macs. Opened files are copied there too. API keys stay in each Mac's Keychain.
- **Search online** (⇧⌘F): Songsterr, Ultimate Guitar, MuseScore, IMSLP and web searches for Guitar Pro, PDF, MIDI and chords; downloads open automatically.
- **Language**: interface, menus and AI answers in English or Italian (Settings › Language).

| ChordPro with chord explanations | Fretboard quiz |
|---|---|
| ![ChordPro](docs/screenshots/chordpro.png) | ![Fretboard quiz](docs/screenshots/fretquiz.png) |

## Development

The native app is Swift (AppKit + WKWebView hosting alphaTab). You need Xcode or the Command Line Tools and Node.js:

```bash
npm ci
macos/build.sh                # builds macos/build/TabMaster5150.app (universal, ad-hoc signed)
macos/build.sh --arm64-only   # faster, Apple silicon only
open macos/build/TabMaster5150.app
```

The interface (score, theory, practice tools) lives in `src/renderer` and is shared with an Electron build, handy for developing and testing on Linux:

```bash
npm start                       # run the Electron build
npm test                        # converters, theory, transposition, tuner, practice tools
node scripts/make-samples.mjs   # regenerate the sample files in samples/
```

Layout:
- `macos/Sources`: Swift app (windows, menus, library, iCloud, Keychain, AI clients, search, tuner).
- `src/renderer`: web UI, music theory, ChordPro, practice tools; `i18n-en.json` holds the English UI strings (the source strings are Italian).
- `src/shared`: format detection, MIDI and ASCII tab → alphaTex converters, AI prompts (`prompts.json`, English and Italian).
- `src/main`: Electron main process.

### Releasing

1. Bump `version` in `package.json` and commit.
2. On a Mac with `gh` signed in and [homebrew-tap](https://github.com/massan71/homebrew-tap) checked out next to this repository (or in `~/homebrew-tap`), run `./scripts/release.sh`. It runs the tests, builds the universal app, signs it ad-hoc, publishes the GitHub release and updates `Casks/tabmaster5150.rb` in the tap.

## License

TabMaster5150 is free software under the [GNU General Public License v3.0](LICENSE).

Third-party components: alphaTab (MPL-2.0), Bravura font (SIL OFL), GeneralUser GS soundfont by S. Christian Collins (free licence, see LICENSE-GeneralUser.txt), @tonejs/midi (MIT), Anthropic SDK (MIT).
