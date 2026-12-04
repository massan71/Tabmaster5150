// Minimal ChordPro renderer: directives, sections, [Chord]lyrics.
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function renderChordPro(text, chordLabel = (c) => c) {
  let html = '';
  let title = '', subtitle = '';
  let inSection = false;
  const lines = text.replace(/\r/g, '').split('\n');
  const isChordLine = (l) => l.trim() && l.trim().split(/\s+/).every((t) => /^[A-G][#b]?(m|maj|min|dim|aug|sus|add|M)?\d*(\/[A-G][#b]?)?$/.test(t));
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const d = line.match(/^\s*\{\s*([a-z_]+)\s*:?\s*(.*?)\s*\}\s*$/i);
    if (d) {
      const [, key, val] = d;
      const k = key.toLowerCase();
      if (k === 'title' || k === 't') title = val;
      else if (k === 'subtitle' || k === 'st' || k === 'artist') subtitle = subtitle ? subtitle + ' · ' + val : val;
      else if (/^(soc|start_of_chorus|sov|start_of_verse|sob|start_of_bridge|start_of_tab|sot)$/.test(k)) {
        html += `<div class="cp-section">${val ? `<div class="cp-comment">${esc(val)}</div>` : ''}`; inSection = true;
      } else if (/^(eoc|end_of_chorus|eov|end_of_verse|eob|end_of_bridge|end_of_tab|eot)$/.test(k)) {
        if (inSection) html += '</div>'; inSection = false;
      } else if (/^(c|comment|ci|comment_italic|cb)$/.test(k)) html += `<div class="cp-comment">${esc(val)}</div>`;
      continue;
    }
    if (line.includes('[')) {
      html += '<div class="cp-line">';
      const parts = line.split(/(\[[^\]]+\])/);
      let chord = '';
      for (const p of parts) {
        const m = p.match(/^\[([^\]]+)\]$/);
        if (m) {
          if (chord) html += seg(chord, '');
          chord = m[1];
        } else if (p || chord) { html += seg(chord, p); chord = ''; }
      }
      if (chord) html += seg(chord, '');
      html += '</div>';
    } else if (isChordLine(line) && i + 1 < lines.length && !isChordLine(lines[i + 1])) {
      // "chords over lyrics" style text
      const lyric = lines[i + 1];
      html += '<div class="cp-line">';
      const re = /\S+/g; let m; const pos = [];
      while ((m = re.exec(line))) pos.push([m.index, m[0]]);
      if (pos.length && pos[0][0] > 0) html += seg('', lyric.slice(0, pos[0][0]));
      pos.forEach(([at, ch], j) => html += seg(ch, lyric.slice(at, j + 1 < pos.length ? pos[j + 1][0] : undefined) || ' '));
      html += '</div>';
      i++;
    } else if (isChordLine(line)) {
      html += '<div class="cp-line">' + line.trim().split(/\s+/).map((c) => seg(c, ' ')).join('') + '</div>';
    } else {
      html += `<div class="cp-line">${esc(line) || '&nbsp;'}</div>`;
    }
  }
  if (inSection) html += '</div>';
  function seg(chord, lyric) {
    return `<span class="cp-seg"><span class="cp-chord" data-chord="${esc(chord)}">${esc(chordLabel(chord))}</span><span>${esc(lyric) || ' '}</span></span>`;
  }
  return (title ? `<h1>${esc(title)}</h1>` : '') + (subtitle ? `<h2>${esc(subtitle)}</h2>` : '') + html;
}

/** Parse a chord symbol (e.g. "F#m7/C#") into pitch classes for analysis. */
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const QUAL = [
  [/^(maj7|M7|7\+|Δ7?)/, [0, 4, 7, 11]], [/^(m7b5|ø)/, [0, 3, 6, 10]], [/^dim7/, [0, 3, 6, 9]], [/^(m|min|-)7/, [0, 3, 7, 10]],
  [/^(m|min|-)6/, [0, 3, 7, 9]], [/^(m|min|-)9/, [0, 2, 3, 7, 10]], [/^(m|min|-)/, [0, 3, 7]], [/^dim/, [0, 3, 6]], [/^(aug|\+)/, [0, 4, 8]],
  [/^sus2/, [0, 2, 7]], [/^7sus4/, [0, 5, 7, 10]], [/^sus4?/, [0, 5, 7]], [/^add9/, [0, 2, 4, 7]], [/^9/, [0, 2, 4, 7, 10]], [/^7/, [0, 4, 7, 10]],
  [/^6/, [0, 4, 7, 9]], [/^5/, [0, 7]], [/^/, [0, 4, 7]],
];
export function chordSymbolToPitches(sym) {
  const m = sym.match(/^([A-G])([#b]?)(.*?)(?:\/([A-G])([#b]?))?$/);
  if (!m) return null;
  const root = PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  const q = QUAL.find(([re]) => re.test(m[3]))[1];
  const pitches = q.map((i) => 48 + root + i);
  if (m[4]) pitches.unshift(36 + PC[m[4]] + (m[5] === '#' ? 1 : m[5] === 'b' ? -1 : 0));
  return pitches;
}
