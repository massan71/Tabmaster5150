import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as at from '@coderline/alphatab';
import { backingTrackTex, diaryHTML, fmtDuration } from '../src/renderer/practice.js';
import { barChords } from '../src/renderer/tools.js';
import { fretboardSVG } from '../src/renderer/fretboard.js';

test('backing track from chords loads in alphaTab', () => {
  for (const style of ['rock', 'ballad', 'shuffle']) {
    const tex = backingTrackTex({ title: 'Prova "x"', chords: ['Am', null, 'F', 'C', 'G7'], tempo: 96, style });
    const s = at.importer.ScoreLoader.loadAlphaTex(tex);
    assert.deepEqual(s.tracks.map((t) => t.name), ['Batteria', 'Basso', 'Tastiera']);
    assert.equal(s.masterBars.length, 5);
    assert.equal(s.tempo, 96);
  }
  assert.equal(backingTrackTex({ title: 'x', chords: [null, null] }), null);
});

test('backing track chords are recognised back', () => {
  const tex = backingTrackTex({ title: 'x', chords: ['Am', 'F', 'C', 'G'], style: 'ballad' });
  const s = at.importer.ScoreLoader.loadAlphaTex(tex);
  assert.deepEqual(barChords(s), ['Am', 'F', 'C', 'G']);
});

test('quiz fretboard can hide note names', () => {
  const svg = fretboardSVG({ played: [{ string: 1, fret: 1 }], hideLabels: true });
  const shown = fretboardSVG({ played: [{ string: 1, fret: 1 }] });
  assert.ok(shown.includes('>Fa<'));
  assert.ok(!svg.includes('>Fa<'));
});

test('practice diary summary', () => {
  const html = diaryHTML([{ start: '2026-12-01T10:00:00Z', seconds: 1800, title: 'Eruption', maxSpeed: 80 },
    { start: '2026-12-02T10:00:00Z', seconds: 3000, title: 'Eruption', maxSpeed: 95 }]);
  assert.match(html, /1 h 20 min/);
  assert.match(html, /95%/);
  assert.equal(fmtDuration(90), '2 min');
});

test('plucked-string synth is in tune and decays', async () => {
  const { pluckSamples } = await import('../src/renderer/practice.js');
  const sr = 44100;
  for (const midi of [40, 48, 57, 64, 72, 79]) {
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const s = pluckSamples(sr, f, 1.5);
    const seg = s.subarray(Math.round(sr * 0.2), Math.round(sr * 0.2) + 8192);
    const ac = (lag) => { let r = 0; for (let i = 0; i + lag < seg.length; i++) r += seg[i] * seg[i + lag]; return r; };
    const P = sr / f, lo = Math.floor(P * 0.8), hi = Math.ceil(P * 1.2);
    let best = lo; for (let l = lo; l <= hi; l++) if (ac(l) > ac(best)) best = l;
    const a = ac(best - 1), b = ac(best), c = ac(best + 1);
    const period = best + 0.5 * (a - c) / (a - 2 * b + c);
    const cents = 1200 * Math.log2((sr / period) / f);
    assert.ok(Math.abs(cents) < 3, `midi ${midi} off by ${cents.toFixed(1)} cents`);
    const rms = (x) => Math.sqrt(x.reduce((t, v) => t + v * v, 0) / x.length);
    assert.ok(rms(s.subarray(sr, sr + 4410)) < rms(s.subarray(0, 4410)), 'string should decay');
    assert.ok(s.every(Number.isFinite));
  }
});

test('GeneralUser soundfont plays the sample and the backing track without clipping', async () => {
  const fs = await import('node:fs');
  const sf = new Uint8Array(fs.readFileSync(new URL('../node_modules/generaluser/GeneralUser.sf2', import.meta.url)));
  const scores = [
    at.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(fs.readFileSync(new URL('../samples/sample.gp', import.meta.url)))),
    at.importer.ScoreLoader.loadAlphaTex(backingTrackTex({ title: 'x', chords: ['C', 'Am', 'F', 'G'], style: 'rock' })),
  ];
  const ev = { on() {} };
  const output = { sampleRate: 44100, open() {}, play() {}, pause() {}, destroy() {}, addSamples() {}, resetSamples() {}, activate() {}, ready: ev, samplesPlayed: ev, sampleRequest: ev };
  for (const score of scores) {
    const settings = new at.Settings();
    const midi = new at.midi.MidiFile();
    new at.midi.MidiFileGenerator(score, settings, new at.midi.AlphaSynthMidiFileHandler(midi, true)).generate();
    const opts = new at.synth.AudioExportOptions();
    opts.sampleRate = 44100; opts.masterVolume = 1; opts.metronomeVolume = 0; opts.soundFonts = [sf];
    const exp = new at.synth.AlphaSynth(output, 500).exportAudio(opts, midi, [], new Map());
    let peak = 0, n = 0;
    for (let c; (c = exp.render(500)) && c.samples.length && n < 44100 * 2 * 8; n += c.samples.length) for (const v of c.samples) peak = Math.max(peak, Math.abs(v));
    assert.ok(peak > 0.05, 'should be audible');
    assert.ok(peak < 1, `should not clip (peak ${peak.toFixed(2)})`);
  }
});
