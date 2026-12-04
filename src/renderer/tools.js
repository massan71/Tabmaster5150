// Transposition, capo suggestion, re-tabbing for other tunings.
import { identifyChord } from './theory.js';

const NOTE_RE = /([A-G])([#b]?)/g;
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Transpose a chord symbol like "F#m7/C#" by n semitones. */
export function transposeSymbol(sym, n, useFlats = false) {
  if (!n) return sym;
  return sym.replace(NOTE_RE, (_, l, a) => {
    const pc = (PC[l] + (a === '#' ? 1 : a === 'b' ? -1 : 0) + n + 120) % 12;
    return (useFlats ? FLAT : SHARP)[pc];
  });
}

const OPEN_SHAPES = new Set(['C', 'A', 'G', 'E', 'D', 'Am', 'Em', 'Dm', 'E7', 'A7', 'D7', 'G7', 'C7', 'B7',
  'Am7', 'Em7', 'Dm7', 'Cmaj7', 'Fmaj7', 'Amaj7', 'Dmaj7', 'Gmaj7', 'Asus2', 'Asus4', 'Dsus2', 'Dsus4', 'Esus4', 'Cadd9', 'E5', 'A5', 'D5']);

/** chords: array of symbols in English (e.g. "Bb", "F#m7"). Returns {capo, shapes, score} or null. */
export function suggestCapo(chords) {
  const uniq = [...new Set(chords.map((c) => c.split('/')[0]))];
  if (!uniq.length) return null;
  const score = (c) => uniq.reduce((s, ch) => s + (OPEN_SHAPES.has(transposeSymbol(ch, -c)) ? 1 : 0), 0);
  let best = { capo: 0, score: score(0) };
  for (let c = 1; c <= 7; c++) {
    const sc = score(c);
    if (sc > best.score) best = { capo: c, score: sc };
  }
  return {
    capo: best.capo,
    openRatio: best.score / uniq.length,
    baseRatio: score(0) / uniq.length,
    shapes: uniq.map((ch) => ({ real: ch, shape: transposeSymbol(ch, -best.capo) })),
  };
}

/** One chord symbol (English) or null per bar of the score. */
export function barChords(score) {
  const out = [];
  const nBars = score.masterBars.length;
  for (let b = 0; b < nBars; b++) {
    const pitches = [];
    for (const t of score.tracks) for (const st of t.staves) {
      if (st.isPercussion || !st.bars[b]) continue;
      for (const v of st.bars[b].voices) for (const beat of v.beats) for (const n of beat.notes) {
        if (!n.isDead && !n.isTieDestination) pitches.push(n.realValue);
      }
    }
    const c = identifyChord(pitches);
    out.push(c && !c.single && !c.unknown ? c.symbolEN.replace('♯', '#').replace('♭', 'b').split('/')[0] : null);
  }
  return out;
}

/** Chord symbols (English) of a score: one per bar when recognisable. */
export function scoreChords(score) {
  return barChords(score).filter(Boolean);
}

/**
 * Re-fret every note of a stringed staff for a new tuning (high->low midi
 * pitches), optionally shifting pitch by `shift` semitones.
 * Returns number of notes that could not be placed (left unchanged).
 */
export function retabStaff(staff, newTuningHighToLow, shift = 0) {
  const oldTuning = staff.stringTuning.tunings.slice(); // high -> low
  const n = newTuningHighToLow.length;
  let failed = 0;
  // alphaTab: note.string 1 = lowest string; tunings[0] = highest
  const pitchOf = (string, fret, tuning) => tuning[tuning.length - string] + fret;
  for (const bar of staff.bars) for (const v of bar.voices) for (const beat of v.beats) {
    const used = new Set();
    const notes = [...beat.notes].sort((a, b) => pitchOf(b.string, b.fret, oldTuning) - pitchOf(a.string, a.fret, oldTuning));
    const placed = [];
    for (const note of notes) {
      const target = pitchOf(note.string, note.fret, oldTuning) + shift;
      let best = null;
      for (let s = 1; s <= n; s++) {
        if (used.has(s)) continue;
        const fret = target - newTuningHighToLow[n - s];
        if (fret < 0 || fret > 24) continue;
        const cost = Math.abs(s - note.string) * 3 + fret * 0.2;
        if (!best || cost < best.cost) best = { s, fret, cost };
      }
      if (!best) { failed++; placed.push([note, note.string, note.fret]); continue; }
      used.add(best.s);
      placed.push([note, best.s, best.fret]);
    }
    for (const [note, s, f] of placed) { note.string = s; note.fret = f; }
  }
  staff.stringTuning.tunings = newTuningHighToLow.slice();
  return failed;
}

/** Shift a non-stringed staff by n semitones (rendering + playback). */
export function shiftPitchedStaff(staff, n) {
  staff.transpositionPitch -= n;
}
