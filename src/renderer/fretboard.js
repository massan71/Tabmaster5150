// SVG fretboard / chord diagrams. Pure string output (no DOM needed).
import { nameIT, nameEN, prettyEN } from './theory.js';

export const TUNINGS = {
  standard: { it: 'Standard (Mi La Re Sol Si Mi)', en: 'Standard E', pitches: [64, 59, 55, 50, 45, 40] },
  eb: { it: 'Mezzo tono sotto (Mi♭)', en: 'Eb standard', pitches: [63, 58, 54, 49, 44, 39] },
  dropd: { it: 'Drop D (Re La Re Sol Si Mi)', en: 'Drop D', pitches: [64, 59, 55, 50, 45, 38] },
  d: { it: 'Un tono sotto (Re)', en: 'D standard', pitches: [62, 57, 53, 48, 43, 38] },
  dropc: { it: 'Drop C', en: 'Drop C', pitches: [62, 57, 53, 48, 43, 36] },
  dropdb: { it: 'Drop D♭ (Mi♭ con 6ª in Re♭)', en: 'Drop Db', pitches: [63, 58, 54, 49, 44, 37] },
  openg: { it: 'Open G (Re Sol Re Sol Si Re)', en: 'Open G', pitches: [62, 59, 55, 50, 43, 38] },
  opend: { it: 'Open D (Re La Re Fa♯ La Re)', en: 'Open D', pitches: [62, 57, 54, 50, 45, 38] },
  dadgad: { it: 'DADGAD', en: 'DADGAD', pitches: [62, 57, 55, 50, 45, 38] },
  bass: { it: 'Basso standard (Mi La Re Sol)', en: 'Bass standard', pitches: [43, 38, 33, 28] },
};

/** Find the tuning key that matches a list of open-string pitches (high to low). */
export function tuningName(pitches) {
  const k = Object.keys(TUNINGS).find((key) => TUNINGS[key].pitches.join() === pitches.join());
  return k || null;
}

/**
 * opts: {tuning:[high..low midi], pcs:[pitch classes to show], root, played:[{string(1=high), fret}],
 *        lefty, frets, labels:'it'|'en'|'both', flats, startFret, hideLabels}
 */
export function fretboardSVG(opts) {
  const tuning = opts.tuning || TUNINGS.standard.pitches;
  const nStr = tuning.length;
  const start = opts.startFret || 0;
  const frets = opts.frets || 15;
  const W = 330, padL = 26, padR = 8, padT = 16, gapS = 15;
  const H = padT + gapS * (nStr - 1) + 26;
  const fw = (W - padL - padR) / (frets - start + 1);
  const x = (f) => {
    const raw = f === 0 && start === 0 ? padL - 10 : padL + (f - start + 0.5) * fw;
    return opts.lefty ? W - raw : raw;
  };
  const lineX = (i) => (opts.lefty ? W - (padL + i * fw) : padL + i * fw);
  const y = (s) => padT + s * gapS; // s: 0 = highest string (top)
  const label = (p) => {
    const it = nameIT(p, opts.flats), en = prettyEN(nameEN(p, opts.flats));
    return opts.labels === 'en' ? en : it.replace('♯', '#').replace('♭', 'b');
  };
  let s = `<svg class="fretboard" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;
  s += `<rect x="${Math.min(lineX(0), lineX(frets - start + 1))}" y="${padT}" width="${W - padL - padR}" height="${gapS * (nStr - 1)}" fill="#3b2a1e"/>`;
  for (let i = 0; i <= frets - start + 1; i++) {
    const isNut = i === 0 && start === 0;
    s += `<line x1="${lineX(i)}" y1="${padT}" x2="${lineX(i)}" y2="${y(nStr - 1)}" stroke="${isNut ? '#eee' : '#999'}" stroke-width="${isNut ? 4 : 1.5}"/>`;
  }
  for (const f of [3, 5, 7, 9, 15, 17]) if (f >= start && f <= frets) s += `<circle cx="${x(f)}" cy="${(padT + y(nStr - 1)) / 2}" r="3.5" fill="#777"/>`;
  if (12 >= start && 12 <= frets) {
    s += `<circle cx="${x(12)}" cy="${y(1) + gapS / 2}" r="3.5" fill="#777"/><circle cx="${x(12)}" cy="${y(nStr - 2) - gapS / 2}" r="3.5" fill="#777"/>`;
  }
  for (let i = 0; i < nStr; i++) s += `<line x1="${lineX(0)}" y1="${y(i)}" x2="${lineX(frets - start + 1)}" y2="${y(i)}" stroke="#ddd" stroke-width="${0.8 + i * 0.35}"/>`;
  // fret numbers
  for (const f of [start || 1, 3, 5, 7, 9, 12, 15]) if (f >= Math.max(1, start) && f <= frets) s += `<text x="${x(f)}" y="${H - 4}" font-size="9" fill="#999" text-anchor="middle">${f}</text>`;
  // open-string names
  tuning.forEach((p, i) => {
    const tx = opts.lefty ? W - 6 : 6;
    s += `<text x="${tx}" y="${y(i) + 3}" font-size="9" fill="#bbb" text-anchor="${opts.lefty ? 'end' : 'start'}">${label(p)}</text>`;
  });
  const pcs = new Set(opts.pcs || []);
  const played = new Set((opts.played || []).map((n) => `${n.string}:${n.fret}`));
  tuning.forEach((open, si) => {
    for (let f = start; f <= frets; f++) {
      const p = open + f;
      const isPlayed = played.has(`${si + 1}:${f}`);
      if (!isPlayed && !pcs.has(p % 12)) continue;
      const isRoot = opts.root !== undefined && p % 12 === opts.root;
      const fill = isPlayed ? '#e0a336' : isRoot ? '#c8161d' : '#f4f1ea';
      const r = isPlayed ? 7 : 6;
      s += `<circle cx="${x(f)}" cy="${y(si)}" r="${r}" fill="${fill}" stroke="#111" stroke-width="1"${isPlayed ? '' : ' opacity="0.85"'}/>`;
      if (!opts.hideLabels) s += `<text x="${x(f)}" y="${y(si) + 3}" font-size="${label(p).length > 2 ? 6 : 7}" text-anchor="middle" fill="${isPlayed || isRoot ? '#fff' : '#111'}" font-weight="700">${label(p)}</text>`;
    }
  });
  s += '</svg>';
  return s;
}
