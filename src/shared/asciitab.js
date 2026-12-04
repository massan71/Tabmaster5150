'use strict';
// ASCII guitar/bass tab -> alphaTex (best effort).
// Assumptions (v1): rhythm is not written in ASCII tabs, so it is guessed from
// the spacing between columns; techniques (h, p, b, /, ~) are ignored except
// 'x' (dead note); '|' columns are read as bar lines.
const { splitLength } = require('./durations');

const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const STD = {
  6: ['E4', 'B3', 'G3', 'D3', 'A2', 'E2'],
  7: ['E4', 'B3', 'G3', 'D3', 'A2', 'E2', 'B1'],
  4: ['G2', 'D2', 'A1', 'E1'],
  5: ['G2', 'D2', 'A1', 'E1', 'B0'],
};
// A tab line: optional label, then at least 6 chars of dashes/digits/bars
const TAB_LINE = /^\s*([A-Ga-g][#b]?)?\s*[|:]?([-0-9xXhpbr\/\\~|()<>.*=^sSvt ]{6,})\|?\s*$/;

function isTabLine(line) {
  if (!TAB_LINE.test(line)) return false;
  const dashes = (line.match(/-/g) || []).length;
  return dashes >= 6 && dashes / line.trim().length > 0.35;
}

function findBlocks(lines) {
  const blocks = [];
  let cur = [];
  const flush = () => {
    if (cur.length >= 4 && cur.length <= 7) blocks.push(cur);
    cur = [];
  };
  for (const l of lines) {
    if (isTabLine(l)) cur.push(l);
    else flush();
  }
  flush();
  return blocks;
}

function labelOf(line) {
  const m = line.match(/^\s*([A-Ga-g][#b]?)\s*[|:]/);
  return m ? m[1] : null;
}

function stripLabel(line) {
  const idx = line.search(/[|:-]/);
  let s = idx >= 0 ? line.slice(idx) : line;
  return s.replace(/\s+$/, '');
}

/** Guess octave numbers from labels like e B G D A E. */
function tuningFromLabels(labels) {
  const n = labels.length;
  if (labels.some((l) => !l)) return STD[n] || null;
  const std = STD[n];
  // Use standard octaves as reference, adjust to labelled note names
  return labels.map((l, i) => {
    const name = l[0].toUpperCase() + (l[1] || '');
    if (!std) return name + '3';
    const ref = std[i];
    const refOct = parseInt(ref.slice(-1), 10);
    const refPc = NOTE_INDEX[ref[0]];
    let pc = NOTE_INDEX[name[0]] + (name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0);
    let oct = refOct;
    if (pc - refPc > 6) oct -= 1;
    if (refPc - pc > 6) oct += 1;
    return name + oct;
  });
}

function parseBlock(block) {
  const rows = block.map(stripLabel);
  const width = Math.max(...rows.map((r) => r.length));
  const grid = rows.map((r) => r.padEnd(width, '-'));
  const columns = []; // {col, notes:[{string,fret|'x'}]} or {col, bar:true}
  for (let c = 0; c < width; c++) {
    const barCount = grid.filter((r) => r[c] === '|').length;
    if (barCount >= Math.ceil(grid.length / 2)) {
      columns.push({ col: c, bar: true });
      continue;
    }
    const notes = [];
    grid.forEach((r, s) => {
      const ch = r[c];
      const prev = c > 0 ? r[c - 1] : '';
      if (/[0-9]/.test(ch) && !/[0-9]/.test(prev)) {
        let num = ch;
        if (/[0-9]/.test(r[c + 1] || '') && parseInt(ch + r[c + 1], 10) <= 24) num += r[c + 1];
        notes.push({ string: s + 1, fret: parseInt(num, 10) });
      } else if ((ch === 'x' || ch === 'X') && !/[a-z]/i.test(prev)) {
        notes.push({ string: s + 1, fret: 'x' });
      }
    });
    if (notes.length) columns.push({ col: c, notes });
  }
  return columns;
}

function asciiTabToAlphaTex(text, title) {
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks = findBlocks(lines);
  if (blocks.length === 0) return null;

  // Most common string count decides the track
  const count = {};
  blocks.forEach((b) => (count[b.length] = (count[b.length] || 0) + 1));
  const nStrings = parseInt(Object.entries(count).sort((a, b) => b[1] - a[1])[0][0], 10);
  const used = blocks.filter((b) => b.length === nStrings);
  const tuning = tuningFromLabels(used[0].map(labelOf)) || STD[6];

  // Collect beats and bar lines across all blocks
  const items = [];
  for (const b of used) {
    const cols = parseBlock(b);
    if (items.length && cols.length && !cols[0].bar) items.push({ bar: true });
    items.push(...cols);
    items.push({ bar: true, soft: true });
  }
  // gaps between consecutive beats -> base unit (most common gap = 8th note)
  const gaps = {};
  for (let i = 0; i < items.length - 1; i++) {
    if (items[i].notes && items[i + 1].notes) {
      const g = items[i + 1].col - items[i].col;
      gaps[g] = (gaps[g] || 0) + 1;
    }
  }
  const base = parseInt((Object.entries(gaps).sort((a, b) => b[1] - a[1])[0] || ['2'])[0], 10) || 2;

  const bars = [];
  let cur = [];
  const closeBar = () => {
    if (cur.length) bars.push(cur.join(' '));
    cur = [];
  };
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.bar) {
      closeBar();
      continue;
    }
    // length to next beat in this bar (default one 8th)
    const nx = items[i + 1];
    let len16 = 2;
    if (nx && nx.notes) {
      const ratio = (nx.col - it.col) / base;
      len16 = ratio >= 3 ? 8 : ratio >= 1.5 ? 4 : ratio >= 0.75 ? 2 : 1;
    }
    const part = splitLength(len16)[0];
    const notes = it.notes.map((n) => (n.fret === 'x' ? `x.${n.string}` : `${n.fret}.${n.string}`));
    const body = notes.length === 1 ? notes[0] : '(' + notes.join(' ') + ')';
    cur.push(`:${part.dur} ${body}`);
  }
  closeBar();
  if (bars.length === 0) return null;

  const firstLine = lines.find((l) => l.trim() && !isTabLine(l));
  const name = title || (firstLine ? firstLine.trim().slice(0, 60) : 'Tab');
  const isBass = nStrings <= 5;
  return (
    `\\title "${name.replace(/["\\]/g, ' ')}"\n.\n` +
    `\\track "${isBass ? 'Basso' : 'Chitarra'}"\n\\staff {score tabs} \\tuning (${tuning.join(' ')})\n` +
    `\\instrument ${isBass ? 33 : 25}\n` +
    bars.join(' |\n') + '\n'
  );
}

module.exports = { asciiTabToAlphaTex, findBlocks, isTabLine };
