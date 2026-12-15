// Practice tools: backing track, ear training, fretboard quiz, practice diary.
import { nameIT, nameEN, prettyEN, identifyChord } from './theory.js';
import { chordSymbolToPitches } from './chordpro.js';
import { fretboardSVG, TUNINGS } from './fretboard.js';

const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const texPitch = (m) => SHARP[m % 12] + (Math.floor(m / 12) - 1);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const label = (pc, notation, flats = false) => {
  const it = nameIT(pc, flats), en = prettyEN(nameEN(pc, flats));
  return notation === 'it' ? it : notation === 'en' ? en : `${it} (${en})`;
};

// ------------------------------------------------------------ backing track
/**
 * chords: array of chord symbols (English), one per bar (null = repeat previous).
 * style: 'rock' | 'ballad' | 'shuffle'. Returns alphaTex with drums, bass and keys.
 */
export function backingTrackTex({ title, chords, tempo = 100, style = 'rock' }) {
  const bars = [];
  let prev = null;
  for (const c of chords) { const sym = c || prev; if (sym) { bars.push(sym); prev = sym; } }
  if (!bars.length) return null;
  const drumBar = {
    rock: ':8 (36 42) 42 (38 42) 42 (36 42) (36 42) (38 42) 42',
    ballad: ':4 (36 42) (38 42) (36 42) (38 42)',
    shuffle: ':8 (36 42) 42 (38 42) 42 (36 42) 42 (38 42) (42 46)',
  }[style] || ':4 (36 42) (38 42) (36 42) (38 42)';
  const bass = bars.map((sym) => {
    const p = chordSymbolToPitches(sym);
    const root = p ? p[0] % 12 : 0;
    const r = 28 + ((root - 4 + 12) % 12); // E1..D#2
    const fifth = r + 7;
    return style === 'ballad' ? `:2 ${texPitch(r)} ${texPitch(fifth)}` : `:4 ${texPitch(r)} ${texPitch(r)} ${texPitch(fifth)} ${texPitch(r)}`;
  });
  const keys = bars.map((sym) => {
    const p = (chordSymbolToPitches(sym) || [48, 52, 55]).map((x) => (x < 52 ? x + 12 : x));
    const chord = '(' + [...new Set(p)].sort((a, b) => a - b).map(texPitch).join(' ') + ')';
    return style === 'ballad' ? `:1 ${chord}` : `:2 ${chord} ${chord}`;
  });
  return `\\title "${String(title).replace(/["\\]/g, ' ')}"\n\\subtitle "Backing track: ${bars.slice(0, 8).join(' ')}${bars.length > 8 ? ' …' : ''}"\n\\tempo ${Math.round(tempo)}\n.\n` +
    `\\track "Batteria" \\instrument percussion\n\\ts 4 4\n${bars.map(() => drumBar).join(' |\n')}\n` +
    `\\track "Basso" \\staff {score} \\instrument 33\n${bass.join(' |\n')}\n` +
    `\\track "Tastiera" \\staff {score} \\instrument 4\n${keys.join(' |\n')}\n`;
}

// ------------------------------------------------------------ plucked-string synth for ear training
// Extended Karplus-Strong: a noise burst (softened, with pick-position comb) circulating in a
// tuned delay line. Sounds like a real guitar string, and the allpass keeps it exactly in tune.
export function pluckSamples(sampleRate, freq, dur = 2, { pick = 0.13, bright = 0.5 } = {}) {
  const out = new Float32Array(Math.round(sampleRate * dur));
  const loop = sampleRate / freq - 0.5;            // the averaging filter adds half a sample
  const N = Math.max(2, Math.floor(loop - 0.1));
  const frac = loop - N;
  const C = (1 - frac) / (1 + frac);              // first-order allpass for the fractional delay
  const t60 = Math.min(5, Math.max(0.9, 4 * Math.sqrt(110 / freq)));
  const rho = Math.pow(10, -3 / (t60 * freq));
  const buf = new Float32Array(N);
  let lp = 0;
  for (let i = 0; i < N; i++) { lp += bright * ((Math.random() * 2 - 1) - lp); buf[i] = lp; }
  const k = Math.max(1, Math.round(pick * N));
  for (let i = N - 1; i >= k; i--) buf[i] -= buf[i - k];
  let mean = 0; for (const v of buf) mean += v; mean /= N;
  let peak = 0; for (let i = 0; i < N; i++) { buf[i] -= mean; peak = Math.max(peak, Math.abs(buf[i])); }
  for (let i = 0; i < N; i++) buf[i] /= peak || 1;
  let idx = 0, prev = 0, apIn = 0, apOut = 0;
  for (let n = 0; n < out.length; n++) {
    const y = buf[idx];
    out[n] = y;
    const avg = rho * 0.5 * (y + prev);
    prev = y;
    apOut = C * avg + apIn - C * apOut;
    apIn = avg;
    buf[idx] = apOut;
    idx = idx + 1 === N ? 0 : idx + 1;
  }
  return out;
}

let ctx = null, body = null;
function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    // A little guitar body: low resonances, top end rolled off like a real pickup/top.
    const lo = ctx.createBiquadFilter(); lo.type = 'peaking'; lo.frequency.value = 110; lo.Q.value = 1.2; lo.gain.value = 5;
    const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 230; mid.Q.value = 1.5; mid.gain.value = 3;
    const top = ctx.createBiquadFilter(); top.type = 'lowpass'; top.frequency.value = 5200; top.Q.value = 0.5;
    lo.connect(mid); mid.connect(top); top.connect(ctx.destination);
    body = lo;
  }
  return ctx;
}
function tone(midi, start, dur, gain = 0.32) {
  const a = audio();
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  const len = dur + 0.4;
  const b = a.createBuffer(1, Math.round(a.sampleRate * len), a.sampleRate);
  b.copyToChannel(pluckSamples(a.sampleRate, f, len), 0);
  const src = a.createBufferSource();
  src.buffer = b;
  const g = a.createGain();
  g.gain.setValueAtTime(gain, start);
  g.gain.setValueAtTime(gain, start + dur);
  g.gain.exponentialRampToValueAtTime(0.0005, start + len);
  src.connect(g); g.connect(body);
  src.start(start); src.stop(start + len + 0.05);
}
export function playNotes(midis, { together = false, gap = 0.6 } = {}) {
  const a = audio();
  if (a.state === 'suspended') a.resume();
  const t0 = a.currentTime + 0.05;
  // "Together" is a quick downstroke strum, like a real guitar chord.
  midis.forEach((m, i) => tone(m, together ? t0 + i * 0.025 : t0 + i * gap, together ? 2.2 : 1.4, together ? 0.22 : 0.32));
}

const INTERVALS = [
  [1, '2ª minore', 'minor 2nd'], [2, '2ª maggiore', 'major 2nd'], [3, '3ª minore', 'minor 3rd'], [4, '3ª maggiore', 'major 3rd'],
  [5, '4ª giusta', 'perfect 4th'], [6, 'tritono', 'tritone'], [7, '5ª giusta', 'perfect 5th'], [8, '6ª minore', 'minor 6th'],
  [9, '6ª maggiore', 'major 6th'], [10, '7ª minore', 'minor 7th'], [11, '7ª maggiore', 'major 7th'], [12, 'ottava', 'octave'],
];
const CHORD_TYPES = [
  [[0, 4, 7], 'maggiore', 'major'], [[0, 3, 7], 'minore', 'minor'], [[0, 3, 6], 'diminuito', 'diminished'],
  [[0, 4, 8], 'aumentato', 'augmented'], [[0, 4, 7, 10], 'settima di dominante', 'dominant 7th'],
  [[0, 4, 7, 11], 'settima maggiore', 'major 7th'], [[0, 3, 7, 10], 'minore settima', 'minor 7th'],
  [[0, 5, 7], 'sus4', 'sus4'], [[0, 2, 7], 'sus2', 'sus2'],
];

/** Ear training inside `el`. */
export function earTraining(el, { notation }) {
  let mode = localStorage.getItem('earMode') || 'intervals';
  let level = parseInt(localStorage.getItem('earLevel') || '1', 10);
  let q = null, ok = 0, total = 0;
  const pool = () => mode === 'intervals'
    ? INTERVALS.filter((x) => level === 3 || (level === 1 ? [3, 4, 5, 7, 12].includes(x[0]) : x[0] !== 1 && x[0] !== 6))
    : CHORD_TYPES.slice(0, level === 1 ? 2 : level === 2 ? 4 : CHORD_TYPES.length);
  const name = (it, en) => (notation() === 'en' ? en : notation() === 'it' ? it : `${it} (${en})`);
  function next() {
    const p = pool();
    const pick = p[Math.floor(Math.random() * p.length)];
    const root = 48 + Math.floor(Math.random() * 12);
    q = { pick, root, notes: mode === 'intervals' ? [root, root + pick[0]] : pick[0].map((i) => root + i) };
    render('');
    play();
  }
  function play() { playNotes(q.notes, { together: mode === 'chords' && document.getElementById('ear-together')?.checked !== false }); }
  function render(feedback) {
    const p = pool();
    el.innerHTML = `<h2>👂 Allenamento dell'orecchio</h2>
      <div class="tool-row">
        <select id="ear-mode"><option value="intervals">Intervalli</option><option value="chords">Accordi</option></select>
        <select id="ear-level"><option value="1">Facile</option><option value="2">Medio</option><option value="3">Difficile</option></select>
        ${mode === 'chords' ? '<label><input type="checkbox" id="ear-together" checked> insieme</label>' : ''}
        <span class="muted">Punteggio: ${ok}/${total}</span>
      </div>
      <p>${mode === 'intervals' ? 'Ascolta le due note: che intervallo è?' : 'Ascolta l\'accordo: di che tipo è?'}</p>
      <div class="tool-row"><button id="ear-play">🔊 Riascolta</button><button id="ear-next">Prossimo ▶</button></div>
      <div class="answer-grid">${p.map((x, i) => `<button data-i="${i}">${esc(name(x[1], x[2]))}</button>`).join('')}</div>
      <p class="feedback">${feedback}</p>`;
    el.querySelector('#ear-mode').value = mode;
    el.querySelector('#ear-level').value = String(level);
    el.querySelector('#ear-mode').onchange = (e) => { mode = e.target.value; localStorage.setItem('earMode', mode); next(); };
    el.querySelector('#ear-level').onchange = (e) => { level = parseInt(e.target.value, 10); localStorage.setItem('earLevel', level); next(); };
    el.querySelector('#ear-play').onclick = play;
    el.querySelector('#ear-next').onclick = next;
    el.querySelectorAll('.answer-grid button').forEach((b) => (b.onclick = () => {
      const pick = p[parseInt(b.dataset.i, 10)];
      total++;
      const right = pick === q.pick;
      if (right) ok++;
      const rootName = label(q.root % 12, notation());
      render(right ? `✅ Giusto: ${esc(name(q.pick[1], q.pick[2]))} da ${rootName}.` : `❌ Era ${esc(name(q.pick[1], q.pick[2]))} (da ${rootName}).`);
      if (right) setTimeout(next, 900);
    }));
  }
  next();
}

/** Fretboard quiz inside `el`: name the highlighted note. */
export function fretQuiz(el, { notation, lefty, tuning }) {
  let ok = 0, total = 0, streak = 0, q = null;
  let maxFret = parseInt(localStorage.getItem('quizFrets') || '12', 10);
  function next() {
    const t = tuning();
    const s = Math.floor(Math.random() * t.length) + 1; // 1 = highest
    const f = Math.floor(Math.random() * (maxFret + 1));
    q = { s, f, pc: (t[s - 1] + f) % 12 };
    render('');
  }
  function render(feedback) {
    const t = tuning();
    const n = notation();
    el.innerHTML = `<h2>🎯 Quiz sul manico</h2>
      <div class="tool-row"><label>Tasti fino al <select id="qz-frets"><option>5</option><option>7</option><option>12</option><option>15</option></select></label>
      <span class="muted">Giuste ${ok}/${total} · serie ${streak}</span></div>
      <p>Che nota è il punto arancione? (corda ${q.s}, tasto ${q.f})</p>
      ${fretboardSVG({ tuning: t, played: [{ string: q.s, fret: q.f }], pcs: [], lefty: lefty(), labels: n === 'en' ? 'en' : 'it', frets: Math.max(12, maxFret), hideLabels: true })}
      <div class="answer-grid">${Array.from({ length: 12 }, (_, pc) => `<button data-pc="${pc}">${esc(label(pc, n))}</button>`).join('')}</div>
      <p class="feedback">${feedback}</p>`;
    el.querySelector('#qz-frets').value = String(maxFret);
    el.querySelector('#qz-frets').onchange = (e) => { maxFret = parseInt(e.target.value, 10); localStorage.setItem('quizFrets', maxFret); next(); };
    el.querySelectorAll('.answer-grid button').forEach((b) => (b.onclick = () => {
      total++;
      const right = parseInt(b.dataset.pc, 10) === q.pc;
      if (right) { ok++; streak++; } else streak = 0;
      if (right) { next(); el.querySelector('.feedback').textContent = '✅ Giusto!'; }
      else render(`❌ Era ${esc(label(q.pc, n))}.`);
    }));
  }
  next();
}

// ------------------------------------------------------------ practice diary
export function fmtDuration(sec) {
  const m = Math.round(sec / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
export function diaryHTML(entries) {
  if (!entries.length) return '<h2>📒 Diario di pratica</h2><p class="hint">Ancora nessuna sessione: il tempo si registra da solo quando suoni con la riproduzione o resti su un brano.</p>';
  const byDay = new Map(), bySong = new Map();
  let total = 0;
  for (const e of entries) {
    const day = new Date(e.start).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
    byDay.set(day, (byDay.get(day) || 0) + e.seconds);
    const k = e.title || e.name;
    const s = bySong.get(k) || { seconds: 0, sessions: 0, maxSpeed: 0 };
    s.seconds += e.seconds; s.sessions++; s.maxSpeed = Math.max(s.maxSpeed, e.maxSpeed || 0);
    bySong.set(k, s);
    total += e.seconds;
  }
  const days = [...byDay.entries()].slice(-14);
  const maxDay = Math.max(...days.map((d) => d[1]), 1);
  const songs = [...bySong.entries()].sort((a, b) => b[1].seconds - a[1].seconds).slice(0, 15);
  return `<h2>📒 Diario di pratica</h2>
    <p>Totale: <b>${fmtDuration(total)}</b> in ${entries.length} sessioni.</p>
    <h3>Ultimi giorni</h3>
    <div class="diary-bars">${days.map(([d, s]) => `<div><span>${esc(d)}</span><div class="bar" style="width:${Math.max(2, (s / maxDay) * 100)}%"></div><span>${fmtDuration(s)}</span></div>`).join('')}</div>
    <h3>Brani studiati</h3>
    <table class="diary-table"><tr><th>Brano</th><th>Tempo</th><th>Sessioni</th><th>Velocità max</th></tr>
    ${songs.map(([k, s]) => `<tr><td>${esc(k)}</td><td>${fmtDuration(s.seconds)}</td><td>${s.sessions}</td><td>${s.maxSpeed ? s.maxSpeed + '%' : '–'}</td></tr>`).join('')}</table>`;
}

export { TUNINGS, identifyChord };
