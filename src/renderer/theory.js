// Music theory helpers: chord / scale / key recognition with Italian and
// English note names. Pure functions, no DOM, so they can be tested in Node.

export const EN_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const EN_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const IT_BASE = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };

// Keys (major tonic pitch classes) that are written with flats
const FLAT_MAJOR = new Set([5, 10, 3, 8, 1]); // F Bb Eb Ab Db
const FLAT_MINOR = new Set([2, 7, 0, 5, 10]); // Dm Gm Cm Fm Bbm

export function nameEN(pc, useFlats = false) {
  return (useFlats ? EN_FLAT : EN_SHARP)[((pc % 12) + 12) % 12];
}
export function toItalian(en) {
  return IT_BASE[en[0]] + en.slice(1).replace('#', '♯').replace('b', '♭');
}
export function nameIT(pc, useFlats = false) {
  return toItalian(nameEN(pc, useFlats));
}
export function prettyEN(en) {
  return en.replace('#', '♯').replace(/^([A-G])b/, '$1♭');
}

// ---------------------------------------------------------------- chords
// intervals from root, EN symbol suffix, IT symbol suffix, Italian description, English description
const CHORDS = [
  [[0, 4, 7], '', '', 'maggiore', 'major'],
  [[0, 3, 7], 'm', 'm', 'minore', 'minor'],
  [[0, 3, 6], 'dim', 'dim', 'diminuito', 'diminished'],
  [[0, 4, 8], 'aug', 'aum', 'aumentato', 'augmented'],
  [[0, 2, 7], 'sus2', 'sus2', 'sospeso di seconda', 'suspended 2nd'],
  [[0, 5, 7], 'sus4', 'sus4', 'sospeso di quarta', 'suspended 4th'],
  [[0, 7], '5', '5', 'bicordo / power chord (quinta)', 'power chord (5th)'],
  [[0, 4, 7, 10], '7', '7', 'di settima (settima di dominante)', 'dominant 7th'],
  [[0, 4, 7, 11], 'maj7', '7+', 'di settima maggiore', 'major 7th'],
  [[0, 3, 7, 10], 'm7', 'm7', 'minore di settima', 'minor 7th'],
  [[0, 3, 7, 11], 'm(maj7)', 'm7+', 'minore con settima maggiore', 'minor-major 7th'],
  [[0, 3, 6, 10], 'm7b5', 'm7♭5', 'semidiminuito', 'half-diminished'],
  [[0, 3, 6, 9], 'dim7', 'dim7', 'di settima diminuita', 'diminished 7th'],
  [[0, 4, 7, 9], '6', '6', 'di sesta', 'major 6th'],
  [[0, 3, 7, 9], 'm6', 'm6', 'minore di sesta', 'minor 6th'],
  [[0, 2, 4, 7], 'add9', 'add9', 'con nona aggiunta', 'add 9'],
  [[0, 2, 3, 7], 'm(add9)', 'm(add9)', 'minore con nona aggiunta', 'minor add 9'],
  [[0, 2, 4, 7, 10], '9', '9', 'di nona', 'dominant 9th'],
  [[0, 2, 4, 7, 11], 'maj9', '9+', 'di nona maggiore', 'major 9th'],
  [[0, 2, 3, 7, 10], 'm9', 'm9', 'minore di nona', 'minor 9th'],
  [[0, 5, 7, 10], '7sus4', '7sus4', 'di settima sospeso', '7 suspended 4th'],
  [[0, 4, 10], '7', '7', 'di settima (senza quinta)', 'dominant 7th (no 5th)'],
  [[0, 3, 10], 'm7', 'm7', 'minore di settima (senza quinta)', 'minor 7th (no 5th)'],
  [[0, 4, 11], 'maj7', '7+', 'di settima maggiore (senza quinta)', 'major 7th (no 5th)'],
];

const INTERVAL_IT = ['fondamentale', '2ª minore', '2ª maggiore', '3ª minore', '3ª maggiore', '4ª giusta',
  '4ª aumentata / 5ª diminuita', '5ª giusta', '5ª aumentata / 6ª minore', '6ª maggiore', '7ª minore', '7ª maggiore'];
const INTERVAL_EN = ['root', 'minor 2nd', 'major 2nd', 'minor 3rd', 'major 3rd', 'perfect 4th',
  'tritone', 'perfect 5th', 'minor 6th', 'major 6th', 'minor 7th', 'major 7th'];

/**
 * Recognise a chord from MIDI pitches. Returns null when fewer than 2 pitch
 * classes, or {root, bass, quality...} with the best match.
 */
export function identifyChord(pitches, useFlats = false) {
  if (!pitches || pitches.length === 0) return null;
  const pcs = [...new Set(pitches.map((p) => ((p % 12) + 12) % 12))];
  const bass = ((Math.min(...pitches) % 12) + 12) % 12;
  if (pcs.length === 1) {
    return { single: true, root: pcs[0], bass, en: nameEN(pcs[0], useFlats), it: nameIT(pcs[0], useFlats) };
  }
  let best = null;
  for (const root of pcs) {
    const set = new Set(pcs.map((p) => (p - root + 12) % 12));
    for (const [iv, enSym, itSym, itDesc, enDesc] of CHORDS) {
      if (iv.length !== set.size || !iv.every((i) => set.has(i))) continue;
      // Prefer: root in bass, then fewer notes in template order (earlier = simpler)
      const score = (root === bass ? 10 : 0) - CHORDS.findIndex((c) => c[0] === iv) * 0.01;
      if (!best || score > best.score) best = { score, root, iv, enSym, itSym, itDesc, enDesc };
    }
  }
  if (!best) return { unknown: true, pcs, bass };
  const rootEN = nameEN(best.root, useFlats);
  const rootIT = nameIT(best.root, useFlats);
  const inversion = best.root !== bass;
  const slashEN = inversion ? '/' + prettyEN(nameEN(bass, useFlats)) : '';
  const slashIT = inversion ? '/' + nameIT(bass, useFlats) : '';
  const notes = best.iv.map((i) => (best.root + i) % 12);
  return {
    root: best.root,
    bass,
    inversion,
    symbolEN: prettyEN(rootEN) + best.enSym + slashEN,
    symbolIT: rootIT + best.itSym + slashIT,
    nameIT: `${rootIT} ${best.itDesc}` + (inversion ? ` (rivolto, basso ${nameIT(bass, useFlats)})` : ''),
    nameEN: `${prettyEN(rootEN)} ${best.enDesc}` + (inversion ? ` (inversion, ${prettyEN(nameEN(bass, useFlats))} in the bass)` : ''),
    notesIT: notes.map((p) => nameIT(p, useFlats)),
    notesEN: notes.map((p) => prettyEN(nameEN(p, useFlats))),
    intervalsIT: best.iv.map((i) => INTERVAL_IT[i]),
    intervalsEN: best.iv.map((i) => INTERVAL_EN[i]),
  };
}

// ---------------------------------------------------------------- keys
// Krumhansl-Kessler key profiles
const MAJ_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MIN_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function correlation(a, b) {
  const ma = a.reduce((s, x) => s + x, 0) / a.length;
  const mb = b.reduce((s, x) => s + x, 0) / b.length;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

/** notes: [{pitch, duration}] -> best keys, sorted. */
export function detectKey(notes) {
  const hist = new Array(12).fill(0);
  for (const n of notes) hist[((n.pitch % 12) + 12) % 12] += n.duration || 1;
  if (hist.every((x) => x === 0)) return [];
  const res = [];
  for (let t = 0; t < 12; t++) {
    const rot = (p) => p.map((_, i) => p[(i - t + 12) % 12]);
    res.push({ tonic: t, minor: false, r: correlation(hist, rot(MAJ_PROFILE)) });
    res.push({ tonic: t, minor: true, r: correlation(hist, rot(MIN_PROFILE)) });
  }
  res.sort((a, b) => b.r - a.r);
  return res.slice(0, 3).map(describeKey);
}

export function keyUsesFlats(key) {
  return key ? (key.minor ? FLAT_MINOR : FLAT_MAJOR).has(key.tonic) : false;
}

function describeKey(k) {
  const flats = keyUsesFlats(k);
  const relTonic = k.minor ? (k.tonic + 3) % 12 : (k.tonic + 9) % 12;
  return {
    ...k,
    flats,
    nameIT: `${nameIT(k.tonic, flats)} ${k.minor ? 'minore' : 'maggiore'}`,
    nameEN: `${prettyEN(nameEN(k.tonic, flats))} ${k.minor ? 'minor' : 'major'}`,
    relativeIT: `${nameIT(relTonic, flats)} ${k.minor ? 'maggiore' : 'minore'}`,
    relativeEN: `${prettyEN(nameEN(relTonic, flats))} ${k.minor ? 'major' : 'minor'}`,
    confidence: Math.max(0, Math.min(1, k.r)),
  };
}

// ---------------------------------------------------------------- scales
const SCALES = [
  [[0, 2, 4, 5, 7, 9, 11], 'maggiore (ionica)', 'major (Ionian)'],
  [[0, 2, 3, 5, 7, 8, 10], 'minore naturale (eolia)', 'natural minor (Aeolian)'],
  [[0, 2, 3, 5, 7, 8, 11], 'minore armonica', 'harmonic minor'],
  [[0, 2, 3, 5, 7, 9, 11], 'minore melodica', 'melodic minor'],
  [[0, 2, 3, 5, 7, 9, 10], 'dorica', 'Dorian'],
  [[0, 1, 3, 5, 7, 8, 10], 'frigia', 'Phrygian'],
  [[0, 2, 4, 6, 7, 9, 11], 'lidia', 'Lydian'],
  [[0, 2, 4, 5, 7, 9, 10], 'misolidia', 'Mixolydian'],
  [[0, 1, 3, 5, 6, 8, 10], 'locria', 'Locrian'],
  [[0, 2, 4, 7, 9], 'pentatonica maggiore', 'major pentatonic'],
  [[0, 3, 5, 7, 10], 'pentatonica minore', 'minor pentatonic'],
  [[0, 3, 5, 6, 7, 10], 'blues', 'blues'],
  [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 'cromatica', 'chromatic'],
];

/**
 * Match a melodic passage against scales. `tonicHint` (pitch class) is
 * preferred as root, e.g. the first or the detected key's tonic.
 */
export function identifyScales(pitches, tonicHint = null, useFlats = false) {
  const pcs = new Set(pitches.map((p) => ((p % 12) + 12) % 12));
  if (pcs.size < 4) return [];
  const out = [];
  for (let root = 0; root < 12; root++) {
    for (const [iv, it, en] of SCALES) {
      const set = new Set(iv.map((i) => (i + root) % 12));
      if (![...pcs].every((p) => set.has(p))) continue;
      const coverage = pcs.size / iv.length; // how much of the scale is used
      let score = coverage * 10 - iv.length * 0.1;
      if (root === tonicHint) score += 3;
      if (pcs.has(root)) score += 1;
      if (iv.length === 12) score -= 20;
      out.push({
        score,
        root,
        nameIT: `${nameIT(root, useFlats)} ${it}`,
        nameEN: `${prettyEN(nameEN(root, useFlats))} ${en}`,
        notesIT: iv.map((i) => nameIT(root + i, useFlats)),
        notesEN: iv.map((i) => prettyEN(nameEN(root + i, useFlats))),
        complete: coverage === 1,
      });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 3);
}

// ---------------------------------------------------------------- degrees
const ROMAN = ['I', '♭II', 'II', '♭III', 'III', 'IV', '♯IV', 'V', '♭VI', 'VI', '♭VII', 'VII'];
const DEGREE_IT = ['tonica', '', 'sopratonica', '', 'mediante', 'sottodominante', '', 'dominante', '', 'sopradominante', '', 'sensibile'];
const DEGREE_EN = ['tonic', '', 'supertonic', '', 'mediant', 'subdominant', '', 'dominant', '', 'submediant', '', 'leading tone'];

/** Function of a chord inside a key, e.g. "V (dominante)". */
export function chordDegree(chord, key) {
  if (!chord || chord.single || chord.unknown || !key) return null;
  const rel = (chord.root - key.tonic + 12) % 12;
  let roman = ROMAN[rel];
  const minorChord = /^m(?!aj)|dim/.test(chord.symbolEN.replace(/^[A-G][♯♭]?/, ''));
  if (minorChord) roman = roman.toLowerCase();
  // in minor keys the natural degrees are relative to the minor scale
  let it = DEGREE_IT[rel], en = DEGREE_EN[rel];
  if (key.minor) {
    if (rel === 3) { it = 'mediante'; en = 'mediant'; }
    if (rel === 8) { it = 'sopradominante'; en = 'submediant'; }
    if (rel === 10) { it = 'sottotonica'; en = 'subtonic'; }
  }
  return { roman, it, en };
}
