'use strict';
// Decide how a file is shown. Shared by the Electron app (main process) and
// the native macOS app (inside the WebView). No Node.js APIs here.
const { midiToAlphaTex } = require('./midi');
const { asciiTabToAlphaTex } = require('./asciitab');

const SCORE_EXT = ['.gp3', '.gp4', '.gp5', '.gpx', '.gp', '.xml', '.musicxml', '.mxl', '.capx', '.cap'];
const TEX_EXT = ['.atex', '.alphatex'];
const MIDI_EXT = ['.mid', '.midi', '.kar', '.rmi'];
const CHORDPRO_EXT = ['.cho', '.chopro', '.chordpro', '.crd', '.pro'];
const IMAGE_EXT = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.bmp': 'image/bmp' };
const UNSUPPORTED = {
  '.ptb': 'PowerTab (.ptb)', '.ptf': 'PowerTab (.ptf)', '.tg': 'TuxGuitar (.tg)', '.tef': 'TablEdit (.tef)',
  '.mscz': 'MuseScore (.mscz)', '.mscx': 'MuseScore (.mscx)', '.sib': 'Sibelius (.sib)', '.mus': 'Finale (.mus)',
  '.musx': 'Finale (.musx)', '.ly': 'LilyPond (.ly)', '.abc': 'ABC (.abc)', '.gtp': 'Guitar Pro 2 (.gtp)',
};
const ALL_SUPPORTED = [...SCORE_EXT, ...TEX_EXT, ...MIDI_EXT, ...CHORDPRO_EXT, '.txt', '.tab', '.btab', '.pdf', ...Object.keys(IMAGE_EXT)];

function extname(name) {
  const base = String(name).split(/[\\/]/).pop();
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(i).toLowerCase() : '';
}
function basename(name) {
  const base = String(name).split(/[\\/]/).pop();
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(0, i) : base;
}
function looksLikeText(bytes) {
  const n = Math.min(bytes.length, 4096);
  let bad = 0;
  for (let i = 0; i < n; i++) {
    const c = bytes[i];
    if (c === 0) return false;
    if (c < 9 || (c > 13 && c < 32)) bad++;
  }
  return bad / Math.max(1, n) < 0.02;
}
const decode = (bytes) => new TextDecoder('utf-8').decode(bytes);

/** bytes: Uint8Array (or Buffer). Returns {kind, ...}. */
function analyse(name, bytes) {
  const ext = extname(name);
  const title = basename(name);
  let head = '';
  for (let i = 0; i < Math.min(8, bytes.length); i++) head += String.fromCharCode(bytes[i]);

  if (head.startsWith('MThd') || (head.startsWith('RIFF') && MIDI_EXT.includes(ext))) {
    return { kind: 'tex', tex: midiToAlphaTex(bytes, title), source: 'MIDI', note: 'Convertito da MIDI: ritmo quantizzato a 1/16, batteria su pentagramma normale.' };
  }
  if (head.startsWith('%PDF')) return { kind: 'pdf', mime: 'application/pdf' };
  if (IMAGE_EXT[ext]) return { kind: 'image', mime: IMAGE_EXT[ext] };
  if (UNSUPPORTED[ext]) return { kind: 'unsupported', format: UNSUPPORTED[ext] };
  if (TEX_EXT.includes(ext)) return { kind: 'tex', tex: decode(bytes), source: 'alphaTex' };
  if (SCORE_EXT.includes(ext)) return { kind: 'score' };

  if (looksLikeText(bytes)) {
    const text = decode(bytes);
    const trimmed = text.trimStart();
    if (trimmed.startsWith('<?xml') || trimmed.startsWith('<score-partwise') || trimmed.startsWith('<score-timewise')) return { kind: 'score' };
    if (CHORDPRO_EXT.includes(ext) || /\{(title|t|start_of_chorus|soc):?/i.test(text)) return { kind: 'chordpro', text };
    const tex = asciiTabToAlphaTex(text, title);
    if (tex) return { kind: 'tex', tex, text, source: 'ASCII', note: 'Tab di testo convertita: il ritmo è stimato dalla spaziatura, controlla il testo originale.' };
    return { kind: 'text', text };
  }
  return { kind: 'score' }; // unknown binary: let alphaTab try
}

module.exports = { analyse, ALL_SUPPORTED, UNSUPPORTED };
