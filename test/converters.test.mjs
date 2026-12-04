import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as at from '@coderline/alphatab';
import * as theory from '../src/renderer/theory.js';
import { chordSymbolToPitches } from '../src/renderer/chordpro.js';
const require = createRequire(import.meta.url);
const { midiToAlphaTex } = require('../src/shared/midi.js');
const { asciiTabToAlphaTex } = require('../src/shared/asciitab.js');
const { analyse } = require('../src/main/detect.js');
const S = fileURLToPath(new URL('../samples/', import.meta.url));

test('MIDI converts to a playable alphaTab score', () => {
  const s = at.importer.ScoreLoader.loadAlphaTex(midiToAlphaTex(fs.readFileSync(S + 'esempio.mid'), 'x'));
  assert.equal(s.tracks.length, 2);
  const first = s.tracks[0].staves[0].bars[0].voices[0].beats.map((b) => b.notes[0].realValue);
  assert.deepEqual(first, [60, 64, 67, 72, 67, 64, 60, 55]);
});

test('ASCII tab converts with standard tuning', () => {
  const tex = asciiTabToAlphaTex(fs.readFileSync(S + 'esempio-tab.txt', 'utf8'));
  const s = at.importer.ScoreLoader.loadAlphaTex(tex);
  assert.equal(s.masterBars.length, 4);
  assert.equal(s.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].realValue, 48); // C on A string fret 3
});

test('plain text without tab stays text', () => {
  assert.equal(asciiTabToAlphaTex('Ciao\nnessuna tab qui\n'), null);
});

test('format detection', () => {
  assert.equal(analyse('a.gp', fs.readFileSync(S + 'esempio.gp')).kind, 'score');
  assert.equal(analyse('a.musicxml', fs.readFileSync(S + 'esempio.musicxml')).kind, 'score');
  assert.equal(analyse('a.cho', fs.readFileSync(S + 'esempio.cho')).kind, 'chordpro');
  assert.equal(analyse('a.mid', fs.readFileSync(S + 'esempio.mid')).kind, 'tex');
  assert.equal(analyse('a.ptb', Buffer.from('x')).kind, 'unsupported');
  assert.equal(analyse('a.pdf', Buffer.from('%PDF-1.4')).kind, 'pdf');
});

test('chord names in Italian and English', () => {
  const c = theory.identifyChord([45, 52, 57, 60, 64]);
  assert.equal(c.symbolEN, 'Am');
  assert.equal(c.symbolIT, 'Lam');
  assert.equal(c.nameIT, 'La minore');
  assert.equal(theory.identifyChord([43, 47, 50, 53]).symbolIT, 'Sol7');
  assert.equal(theory.identifyChord([52, 55, 60]).symbolIT, 'Do/Mi');
  assert.equal(theory.identifyChord(chordSymbolToPitches('Fmaj7')).symbolIT, 'Fa7+');
});

test('key and scale detection', () => {
  const k = theory.detectKey([57, 60, 64, 62, 65, 69, 64, 67, 71, 57].map((p) => ({ pitch: p, duration: 1 })));
  assert.equal(k[0].nameIT, 'La minore');
  assert.equal(theory.identifyScales([57, 60, 62, 64, 67], 9)[0].nameIT, 'La pentatonica minore');
  assert.equal(theory.chordDegree(theory.identifyChord([43, 47, 50]), { tonic: 0, minor: false }).roman, 'V');
});
