// Generates the sample files in samples/ (used for manual and smoke tests).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import * as at from '@coderline/alphatab';
const require = createRequire(import.meta.url);
const { Midi } = require('@tonejs/midi');
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'samples');
fs.mkdirSync(out, { recursive: true });

// MIDI
const m = new Midi();
m.header.setTempo(100);
m.header.name = 'Esempio MIDI';
const g = m.addTrack(); g.name = 'Chitarra'; g.instrument.number = 25;
const p = m.addTrack(); p.name = 'Pianoforte'; p.instrument.number = 0; p.channel = 1;
const q = 0.6;
[60, 64, 67, 72, 67, 64, 60, 55].forEach((n, i) => g.addNote({ midi: n, time: i * q / 2, duration: q / 2 }));
[[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]].forEach((ch, i) => ch.forEach((n) => g.addNote({ midi: n, time: 4 * q + i * q, duration: q })));
[[48, 52, 55], [45, 48, 52], [41, 45, 48], [43, 47, 50]].forEach((ch, i) => ch.forEach((n) => p.addNote({ midi: n, time: i * q * 4, duration: q * 4 })));
fs.writeFileSync(path.join(out, 'esempio.mid'), Buffer.from(m.toArray()));

// Guitar Pro 7 (.gp) via alphaTab exporter: A minor pentatonic lick + chords
const tex = `\\title "Esempio Guitar Pro" \\artist "TabMaster5150" \\tempo 90 .
\\track "Chitarra solista" \\staff {score tabs}
:8 5.6 8.6 5.5 7.5 5.4 7.4 5.3 7.3 | 5.2 8.2 5.1 8.1 :4 5.1 r |
:4 (0.5 2.4 2.3 1.2 0.1) (0.5 2.4 2.3 1.2 0.1) (3.5 2.4 0.3 1.2 0.1) (3.5 2.4 0.3 1.2 0.1) |
:2 (3.6 2.5 0.4 0.3 0.2 3.1) (0.6 2.5 2.4 0.3 0.2 0.1)`;
const score = at.importer.ScoreLoader.loadAlphaTex(tex);
const bytes = new at.exporter.Gp7Exporter().export(score, new at.Settings());
fs.writeFileSync(path.join(out, 'esempio.gp'), bytes);

// MusicXML
fs.writeFileSync(path.join(out, 'esempio.musicxml'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
  <work><work-title>Scala di Sol maggiore</work-title></work>
  <part-list><score-part id="P1"><part-name>Chitarra</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef></attributes>
${['G3', 'A3', 'B3', 'C4'].map(n).join('\n')}
    </measure>
    <measure number="2">
${['D4', 'E4', 'F#4', 'G4'].map(n).join('\n')}
    </measure>
  </part>
</score-partwise>
`);
function n(x) {
  const alter = x.includes('#') ? '<alter>1</alter>' : '';
  return `      <note><pitch><step>${x[0]}</step>${alter}<octave>${x.slice(-1)}</octave></pitch><duration>1</duration><type>quarter</type></note>`;
}

// ASCII tab
fs.writeFileSync(path.join(out, 'esempio-tab.txt'), `Esempio tab ASCII - Progressione in Do

e|-----0-----0---|-------0-------|---1-----1-----|---3-------3---|
B|---1---1-----1-|-----1---1-----|-----1-----1---|-----0-------0-|
G|-2-------2-----|---2-------2---|-2-------2-----|-0-------0-----|
D|---------------|-2-------------|---------------|---------------|
A|3--------------|0--------------|---------------|-2-------------|
E|---------------|---------------|1--------------|3--------------|
`);

// ChordPro
fs.writeFileSync(path.join(out, 'esempio.cho'), `{title: Canzone di esempio}
{subtitle: TabMaster5150}
{start_of_verse: Strofa}
[Am]Questa è una [F]riga di [C]prova
[G]con gli accordi [Am]sopra
{end_of_verse}
{start_of_chorus: Ritornello}
[F]Clicca su un ac[G]cordo per [C]vederlo [E7]spiegato
{end_of_chorus}
`);
console.log('samples written to', out);
