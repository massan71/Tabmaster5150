// Chromatic tuner using the Mac microphone (Web Audio + autocorrelation).
import { nameIT, nameEN, prettyEN } from './theory.js';

/** Detect fundamental frequency in Hz, or -1. Exported for tests. */
export function detectPitch(buf, sampleRate) {
  let size = buf.length;
  let rms = 0;
  for (let i = 0; i < size; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / size);
  if (rms < 0.01) return -1;
  // trim quiet edges
  let r1 = 0, r2 = size - 1;
  const thr = 0.2;
  for (let i = 0; i < size / 2; i++) if (Math.abs(buf[i]) < thr) { r1 = i; break; }
  for (let i = 1; i < size / 2; i++) if (Math.abs(buf[size - i]) < thr) { r2 = size - i; break; }
  const b = buf.slice(r1, r2);
  size = b.length;
  const c = new Float32Array(size);
  for (let i = 0; i < size; i++) for (let j = 0; j < size - i; j++) c[i] += b[j] * b[j + i];
  let d = 0;
  while (d < size - 1 && c[d] > c[d + 1]) d++;
  let maxval = -1, maxpos = -1;
  for (let i = d; i < size; i++) if (c[i] > maxval) { maxval = c[i]; maxpos = i; }
  if (maxpos <= 0) return -1;
  let T0 = maxpos;
  const x1 = c[T0 - 1], x2 = c[T0], x3 = c[T0 + 1] || 0;
  const a = (x1 + x3 - 2 * x2) / 2, bb = (x3 - x1) / 2;
  if (a) T0 = T0 - bb / (2 * a);
  return sampleRate / T0;
}

export function freqToNote(freq, a4 = 440) {
  const midiFloat = 69 + 12 * Math.log2(freq / a4);
  const midi = Math.round(midiFloat);
  return { midi, cents: Math.round((midiFloat - midi) * 100) };
}

export class Tuner {
  constructor(el, { getTuning, notation, onClose }) {
    this.el = el; this.getTuning = getTuning; this.notation = notation; this.onClose = onClose;
    this.a4 = parseFloat(localStorage.getItem('a4') || '440');
    this.history = [];
  }
  async start() {
    this.el.innerHTML = `<form method="dialog">
      <h2>🎚 Accordatore</h2>
      <div class="tuner-note" id="tn-note">–</div>
      <div class="tuner-meter"><div class="tuner-center"></div><div class="tuner-needle" id="tn-needle"></div></div>
      <div class="tuner-info"><span id="tn-cents">suona una corda</span> · <span id="tn-freq"></span></div>
      <div class="tuner-strings" id="tn-strings"></div>
      <label>La (A4) = <input id="tn-a4" type="number" min="415" max="466" step="1" value="${this.a4}"> Hz</label>
      <menu><button value="close">Chiudi</button></menu></form>`;
    this.el.querySelector('#tn-a4').onchange = (e) => { this.a4 = parseFloat(e.target.value) || 440; localStorage.setItem('a4', this.a4); };
    this.el.addEventListener('close', () => this.stop(), { once: true });
    this.renderStrings(null);
    this.el.showModal();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      this.el.querySelector('#tn-cents').textContent = 'Microfono non disponibile: consentilo in Impostazioni di Sistema → Privacy e sicurezza → Microfono.';
      return;
    }
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    src.connect(this.analyser);
    this.buf = new Float32Array(this.analyser.fftSize);
    let last = 0;
    const loop = (t) => { if (!t || t - last > 80) { last = t || 0; this.tick(); } this.raf = requestAnimationFrame(loop); };
    loop();
  }
  label(midi) {
    const it = nameIT(midi), en = prettyEN(nameEN(midi)), oct = Math.floor(midi / 12) - 1;
    const n = this.notation();
    return n === 'it' ? `${it}${oct}` : n === 'en' ? `${en}${oct}` : `${it}${oct} <small>(${en}${oct})</small>`;
  }
  renderStrings(activeMidi) {
    const t = this.getTuning();
    this.el.querySelector('#tn-strings').innerHTML = t.slice().reverse().map((m) =>
      `<span class="${m === activeMidi ? 'on' : ''}">${this.label(m)}</span>`).join('');
  }
  tick() {
    this.analyser.getFloatTimeDomainData(this.buf);
    const f = detectPitch(this.buf, this.ctx.sampleRate);
    if (f < 30 || f > 1500) return;
    this.history.push(f);
    if (this.history.length > 5) this.history.shift();
    const sorted = [...this.history].sort((a, b) => a - b);
    const freq = sorted[Math.floor(sorted.length / 2)];
    const { midi, cents } = freqToNote(freq, this.a4);
    this.el.querySelector('#tn-note').innerHTML = this.label(midi);
    this.el.querySelector('#tn-freq').textContent = freq.toFixed(1) + ' Hz';
    this.el.querySelector('#tn-cents').textContent = Math.abs(cents) <= 3 ? '✓ intonata' : cents > 0 ? `+${cents} cent (crescente, allenta)` : `${cents} cent (calante, tira)`;
    const needle = this.el.querySelector('#tn-needle');
    needle.style.left = `${50 + Math.max(-50, Math.min(50, cents))}%`;
    needle.classList.toggle('ok', Math.abs(cents) <= 3);
    this.renderStrings(midi);
  }
  stop() {
    cancelAnimationFrame(this.raf);
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    if (this.ctx) this.ctx.close();
    this.stream = this.ctx = null;
    if (this.onClose) this.onClose();
  }
}
