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
