'use strict';
// Decide how a file is shown. Returns {kind, ...} sent to the renderer.
const path = require('path');
const { midiToAlphaTex } = require('../converters/midi');
const { asciiTabToAlphaTex } = require('../converters/asciitab');

const SCORE_EXT = ['.gp3', '.gp4', '.gp5', '.gpx', '.gp', '.xml', '.musicxml', '.mxl', '.capx', '.cap'];
const TEX_EXT = ['.atex', '.alphatex', '.alphaTex'];
const MIDI_EXT = ['.mid', '.midi', '.kar', '.rmi'];
const CHORDPRO_EXT = ['.cho', '.chopro', '.chordpro', '.crd', '.pro'];
const TEXT_EXT = ['.txt', '.tab', '.btab', '.text', ''];
const IMAGE_EXT = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.bmp': 'image/bmp' };
const UNSUPPORTED = {
  '.ptb': 'PowerTab (.ptb)', '.ptf': 'PowerTab (.ptf)', '.tg': 'TuxGuitar (.tg)', '.tef': 'TablEdit (.tef)',
  '.mscz': 'MuseScore (.mscz)', '.mscx': 'MuseScore (.mscx)', '.sib': 'Sibelius (.sib)', '.mus': 'Finale (.mus)',
  '.musx': 'Finale (.musx)', '.ly': 'LilyPond (.ly)', '.abc': 'ABC (.abc)', '.gtp': 'Guitar Pro 2 (.gtp)',
};
const ALL_SUPPORTED = [...SCORE_EXT, ...TEX_EXT, ...MIDI_EXT, ...CHORDPRO_EXT, '.txt', '.tab', '.btab', '.pdf', ...Object.keys(IMAGE_EXT)];

function looksLikeText(buf) {
  const n = Math.min(buf.length, 4096);
  let bad = 0;
  for (let i = 0; i < n; i++) {
    const c = buf[i];
    if (c === 0) return false;
    if (c < 9 || (c > 13 && c < 32)) bad++;
  }
  return bad / Math.max(1, n) < 0.02;
}

function analyse(filePath, buf) {
  const ext = path.extname(filePath).toLowerCase();
  const title = path.basename(filePath, path.extname(filePath));
  const head = buf.subarray(0, 8).toString('latin1');

  if (head.startsWith('MThd') || head.startsWith('RIFF') && MIDI_EXT.includes(ext)) {
    return { kind: 'tex', tex: midiToAlphaTex(buf, title), source: 'MIDI', note: 'Convertito da MIDI: ritmo quantizzato a 1/16, batteria su pentagramma normale.' };
  }
  if (head.startsWith('%PDF')) return { kind: 'pdf' };
  if (IMAGE_EXT[ext]) return { kind: 'image', mime: IMAGE_EXT[ext] };
  if (UNSUPPORTED[ext]) {
    return { kind: 'unsupported', format: UNSUPPORTED[ext] };
  }
  if (TEX_EXT.includes(ext)) return { kind: 'tex', tex: buf.toString('utf8'), source: 'alphaTex' };
  if (SCORE_EXT.includes(ext)) return { kind: 'score' };

  if (looksLikeText(buf)) {
    const text = buf.toString('utf8');
    const trimmed = text.trimStart();
    if (trimmed.startsWith('<?xml') || trimmed.startsWith('<score-partwise') || trimmed.startsWith('<score-timewise')) {
      return { kind: 'score' };
    }
    if (CHORDPRO_EXT.includes(ext) || /\{(title|t|start_of_chorus|soc):?/i.test(text)) {
      return { kind: 'chordpro', text };
    }
    const tex = asciiTabToAlphaTex(text, title);
    if (tex) return { kind: 'tex', tex, text, source: 'ASCII', note: 'Tab di testo convertita: il ritmo è stimato dalla spaziatura, controlla il testo originale.' };
    return { kind: 'text', text };
  }
  // Unknown binary: let alphaTab try (Guitar Pro files with odd extensions)
  return { kind: 'score' };
}

module.exports = { analyse, ALL_SUPPORTED, UNSUPPORTED };
