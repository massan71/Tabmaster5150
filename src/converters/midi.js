'use strict';
// MIDI -> alphaTex conversion.
// Assumptions (v1): notes are quantised to a 16th-note grid, each track is
// written as one voice (chords where notes start together), the first tempo
// and time signature are used for the whole song, drum tracks (channel 10)
// are written on a plain staff, not as drum notation.
const { Midi } = require('@tonejs/midi');
const { splitLength } = require('./durations');

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const GUITAR_TUNING = [64, 59, 55, 50, 45, 40]; // E4 B3 G3 D3 A2 E2 (string 1 = high e)
const BASS_TUNING = [43, 38, 33, 28]; // G2 D2 A1 E1

function pitchName(midi) {
  return NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
}
function texString(s) {
  return '"' + String(s).replace(/["\\]/g, ' ') + '"';
}

/** Assign chord pitches to strings/frets; returns null if impossible. */
function fretChord(pitches, tuning) {
  const used = new Set();
  const res = [];
  // highest pitch to highest string first
  for (const p of [...pitches].sort((a, b) => b - a)) {
    let best = null;
    for (let s = 0; s < tuning.length; s++) {
      if (used.has(s)) continue;
      const fret = p - tuning[s];
      if (fret < 0 || fret > 24) continue;
      if (best === null || fret < best.fret) best = { string: s + 1, fret };
    }
    if (!best) return null;
    used.add(best.string - 1);
    res.push(best);
  }
  return res;
}

function convertTrack(track, ticksPer16, ticksPerBar16, nBars, tuning) {
  // slot -> {pitches:Set, end}
  const slots = new Map();
  for (const n of track.notes) {
    const start = Math.round(n.ticks / ticksPer16);
    const end = Math.max(start + 1, Math.round((n.ticks + n.durationTicks) / ticksPer16));
    const e = slots.get(start) || { pitches: new Set(), end: start + 1 };
    e.pitches.add(n.midi);
    e.end = Math.max(e.end, end);
    slots.set(start, e);
  }
  const starts = [...slots.keys()].sort((a, b) => a - b);
  // Build events (notes or rests) on a monophonic timeline
  const events = [];
  let cursor = 0;
  starts.forEach((s, i) => {
    if (s > cursor) events.push({ start: cursor, len: s - cursor, pitches: null });
    const next = i + 1 < starts.length ? starts[i + 1] : Infinity;
    const end = Math.min(slots.get(s).end, next);
    events.push({ start: s, len: end - s, pitches: [...slots.get(s).pitches] });
    cursor = end;
  });
  const total = nBars * ticksPerBar16;
  if (cursor < total) events.push({ start: cursor, len: total - cursor, pitches: null });

  const bars = Array.from({ length: nBars }, () => []);
  for (const ev of events) {
    let pos = ev.start;
    let remaining = ev.len;
    let first = true;
    while (remaining > 0) {
      const bar = Math.floor(pos / ticksPerBar16);
      if (bar >= nBars) break;
      const inBar = Math.min(remaining, (bar + 1) * ticksPerBar16 - pos);
      for (const part of splitLength(inBar)) {
        bars[bar].push(beatTex(ev.pitches, part, !first, tuning));
        first = false;
      }
      pos += inBar;
      remaining -= inBar;
    }
  }
  return bars.map((b) => b.join(' ')).join(' |\n');
}

function beatTex(pitches, part, tied, tuning) {
  const dur = ':' + part.dur + ' ';
  const beatFx = part.dotted ? ' {d}' : '';
  if (!pitches) return dur + 'r' + beatFx;
  const tie = tied ? '{t}' : '';
  let notes;
  const frets = tuning ? fretChord(pitches, tuning) : null;
  if (frets) notes = frets.map((f) => `${f.fret}.${f.string}${tie}`);
  else if (tuning) notes = null; // unplayable on this tuning: rest
  else notes = pitches.sort((a, b) => a - b).map((p) => pitchName(p) + tie);
  if (!notes || notes.length === 0) return dur + 'r' + beatFx;
  const body = notes.length === 1 ? notes[0] : '(' + notes.join(' ') + ')';
  return dur + body + beatFx;
}

function midiToAlphaTex(buffer, title) {
  const midi = new Midi(buffer);
  const ppq = midi.header.ppq || 480;
  const ticksPer16 = ppq / 4;
  const ts = (midi.header.timeSignatures[0] && midi.header.timeSignatures[0].timeSignature) || [4, 4];
  const ticksPerBar16 = Math.round((16 * ts[0]) / ts[1]);
  const tempo = Math.round((midi.header.tempos[0] && midi.header.tempos[0].bpm) || 120);
  const tracks = midi.tracks.filter((t) => t.notes.length > 0);
  if (tracks.length === 0) throw new Error('Il file MIDI non contiene note.');
  let lastTick = 0;
  for (const t of tracks) for (const n of t.notes) lastTick = Math.max(lastTick, n.ticks + n.durationTicks);
  const nBars = Math.max(1, Math.ceil(lastTick / ticksPer16 / ticksPerBar16));

  const name = midi.header.name || title || 'MIDI';
  let tex = `\\title ${texString(name)}\n\\tempo ${tempo}\n.\n`;
  tracks.forEach((t, i) => {
    const program = t.instrument ? t.instrument.number : 0;
    const isDrum = t.channel === 9;
    const isGuitar = !isDrum && program >= 24 && program <= 31;
    const isBass = !isDrum && program >= 32 && program <= 39;
    const tuning = isGuitar ? GUITAR_TUNING : isBass ? BASS_TUNING : null;
    const tname = t.name || (t.instrument && t.instrument.name) || `Traccia ${i + 1}`;
    tex += `\\track ${texString(tname)}\n`;
    if (tuning) {
      tex += `\\staff {score tabs} \\tuning (${tuning.map(pitchName).join(' ')})\n`;
    } else {
      tex += `\\staff {score}\n`;
    }
    tex += `\\instrument ${isDrum ? 0 : program}\n`;
    if (i === 0) tex += `\\ts ${ts[0]} ${ts[1]}\n`;
    tex += convertTrack(t, ticksPer16, ticksPerBar16, nBars, tuning) + '\n';
  });
  return tex;
}

module.exports = { midiToAlphaTex, fretChord };
