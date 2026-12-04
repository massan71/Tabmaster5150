import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as at from '@coderline/alphatab';
import { retabStaff, suggestCapo, transposeSymbol } from '../src/renderer/tools.js';
import { fretboardSVG, TUNINGS } from '../src/renderer/fretboard.js';
import { detectPitch, freqToNote } from '../src/renderer/tuner.js';

const pitches = (st) => st.bars[0].voices[0].beats.map((b) => b.notes.map((n) => n.realValue).sort());

test('retab to Drop D keeps the same sound', () => {
  const s = at.importer.ScoreLoader.loadAlphaTex('\\track "G" \\staff {tabs} \\tuning (E4 B3 G3 D3 A2 E2)\n:4 0.6 3.6 (0.6 2.5 2.4) 5.1 |');
  const st = s.tracks[0].staves[0];
  const before = pitches(st);
  assert.equal(retabStaff(st, TUNINGS.dropd.pitches, 0), 0);
  assert.deepEqual(pitches(st), before);
  assert.equal(st.bars[0].voices[0].beats[0].notes[0].fret, 2); // low E on dropped D string = fret 2
});

test('retab with transposition shifts every note', () => {
  const s = at.importer.ScoreLoader.loadAlphaTex('\\track "G" \\staff {tabs} \\tuning (E4 B3 G3 D3 A2 E2)\n:4 3.5 2.4 |');
  const st = s.tracks[0].staves[0];
  const before = pitches(st).flat();
  retabStaff(st, TUNINGS.standard.pitches, 2);
  assert.deepEqual(pitches(st).flat(), before.map((p) => p + 2));
});

test('capo suggestion and chord transposition', () => {
  const s = suggestCapo(['Bb', 'F', 'Gm', 'Eb']);
  assert.equal(s.capo, 3);
  assert.deepEqual(s.shapes.map((x) => x.shape), ['G', 'D', 'Em', 'C']);
  assert.equal(transposeSymbol('F#m7/C#', 2), 'G#m7/D#');
  assert.equal(transposeSymbol('Am', 1, true), 'Bbm');
  assert.equal(suggestCapo(['G', 'C', 'D']).capo, 0);
});

test('fretboard renders, also left-handed', () => {
  const r = fretboardSVG({ pcs: [0, 4, 7], root: 0 });
  const l = fretboardSVG({ pcs: [0, 4, 7], root: 0, lefty: true });
  assert.match(r, /^<svg/);
  assert.notEqual(r, l);
});

test('tuner detects open strings', () => {
  for (const [f, midi] of [[82.41, 40], [110, 45], [196, 55], [329.63, 64]]) {
    const b = new Float32Array(2048);
    for (let i = 0; i < b.length; i++) b[i] = 0.5 * Math.sin((2 * Math.PI * f * i) / 48000);
    assert.equal(freqToNote(detectPitch(b, 48000)).midi, midi);
  }
});
