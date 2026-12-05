import * as alphaTab from '/vendor/alphatab/alphaTab.mjs';
import * as theory from './theory.js';
import { renderChordPro, chordSymbolToPitches } from './chordpro.js';
import { fretboardSVG, TUNINGS } from './fretboard.js';
import { transposeSymbol, suggestCapo, scoreChords, barChords, retabStaff } from './tools.js';
import { backingTrackTex, earTraining, fretQuiz, diaryHTML } from './practice.js';
import { Tuner } from './tuner.js';
import { t, lang, setLang, startTranslator } from './i18n.js';

const $ = (id) => document.getElementById(id);
startTranslator();
const tm = window.tabmaster;

// ------------------------------------------------------------ state
let api = null;
let current = null;      // payload of the open file
let score = null;
let songKey = null;      // best detected key of the song
let selection = null;    // {notes:[...], beats:[...], label}
let notation = localStorage.getItem('notation') || (lang === 'en' ? 'en' : 'both');
let transpose = 0, capo = 0, tuningKey = 'orig';
let lefty = localStorage.getItem('lefty') === '1';
let lastBeat = null, abStart = null;
let setlistCtx = null; // {name, index}
let libTab = 'all';
let playing = false;
let mixer = [];         // per track {mute, solo, volume}
let diary = null;       // current practice session
let trainer = null;     // speed trainer state

// ------------------------------------------------------------ helpers
function showView(id) {
  for (const v of document.querySelectorAll('.view')) v.classList.toggle('hidden', v.id !== id);
  const isScore = id === 'score-view', isCP = id === 'chordpro-view';
  $('controls').classList.toggle('hidden', !isScore && !isCP && !(id === 'text-view' && current && current.kind === 'tex'));
  $('play-group').classList.toggle('hidden', !isScore && id !== 'text-view');
  $('view-group').classList.toggle('hidden', !isScore && id !== 'text-view');
}
function setLoading(on, text = 'Caricamento…') { $('loading').textContent = text; $('loading').classList.toggle('hidden', !on); }
function notice(text) {
  if (!text) return $('notice').classList.add('hidden');
  $('notice').innerHTML = '';
  $('notice').append(text);
  const b = document.createElement('button'); b.textContent = 'OK'; b.onclick = () => notice(null);
  $('notice').append(b);
  $('notice').classList.remove('hidden');
}
function message(html) { $('message-view').innerHTML = html; showView('message-view'); }
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function fmt(it, en) {
  // own element, so the labels around it stay separate text (translation)
  if (notation === 'it') return `<span>${it}</span>`;
  if (notation === 'en') return `<span>${en}</span>`;
  return it === en ? it : `${it} <span class="muted">(${en})</span>`;
}
function fmtList(its, ens) {
  return '<div class="chips">' + its.map((it, i) => `<span>${fmt(it, ens[i])}</span>`).join('') + '</div>';
}
function fmtTime(ms) { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

// ------------------------------------------------------------ alphaTab
function ensureApi() {
  if (api) return api;
  api = new alphaTab.AlphaTabApi($('at'), {
    core: { fontDirectory: '/vendor/alphatab/font/', engine: 'svg', useWorkers: !window.TM_NATIVE },
    display: { layoutMode: alphaTab.LayoutMode.Page, staveProfile: alphaTab.StaveProfile.Default, scale: 1 },
    player: {
      playerMode: alphaTab.PlayerMode.EnabledAutomatic,
      soundFont: '/vendor/alphatab/soundfont/sonivox.sf2',
      scrollElement: $('at-viewport'),
      enableUserInteraction: true,
      ...(window.TM_NATIVE ? { outputMode: alphaTab.PlayerOutputMode.WebAudioScriptProcessor } : {}),
    },
  });
  api.scoreLoaded.on((s) => {
    const same = s === score;
    score = s;
    if (!same) fillTracks(s);
    if (!same && diary) diary.title = [s.title, s.artist].filter(Boolean).join(' – ') || diary.title;
    if (!same && current && current.path) tm.libMeta(current.path, { title: s.title, artist: s.artist });
    songKey = analyseSong(s);
    renderExplain();
  });
  api.renderStarted.on(() => setLoading(true, 'Disegno lo spartito…'));
  api.renderFinished.on(() => setLoading(false));
  api.error.on((e) => {
    setLoading(false);
    console.error(e);
    message(`<h2>Impossibile aprire “${esc(current ? current.name : '')}”</h2><p>${esc(e.message || e)}</p>
      <p class="muted">Il file potrebbe essere danneggiato o in una versione non supportata.</p>`);
  });
  api.soundFontLoad.on((e) => setLoading(true, `Carico i suoni… ${Math.round((e.loaded / e.total) * 100)}%`));
  api.midiLoaded.on(() => applyMixer());
  api.playerReady.on(() => { $('btn-play').disabled = false; setLoading(false); });
  api.playerStateChanged.on((e) => { $('btn-play').textContent = e.state === 1 ? '⏸' : '▶'; playing = e.state === 1; });
  api.playerPositionChanged.on((e) => { $('time').textContent = `${fmtTime(e.currentTime)} / ${fmtTime(e.endTime)}`; trainerTick(e); });
  api.beatMouseDown.on((beat) => { lastBeat = beat; selectRange(beat, beat); });
  api.playbackRangeHighlightChanged.on((e) => { if (e.startBeat && e.endBeat) selectRange(e.startBeat, e.endBeat); });
  return api;
}

function fillTracks(s) {
  const sel = $('track-select');
  sel.innerHTML = '';
  s.tracks.forEach((t, i) => sel.add(new Option(`${i + 1}. ${t.name || 'Traccia'}`, String(i))));
  if (s.tracks.length > 1) sel.add(new Option('Tutte le tracce', 'all'));
  sel.value = '0';
  mixer = s.tracks.map(() => ({ mute: false, solo: false, volume: 1 }));
  renderMixer();
}

// ------------------------------------------------------------ open files
tm.onFile((p) => handleFile(p));
let fileOpened = false; // a file opened at launch must not be covered by the welcome screen

function handleFile(p) {
  fileOpened = true;
  diaryStart(p);
  stopTrainer();
  if (!['score', 'tex'].includes(p.kind)) { $('mixer').classList.add('hidden'); $('btn-mixer').classList.remove('on'); }
  current = p;
  score = null; songKey = null; selection = null;
  notice(null);
  $('doc-title').textContent = p.name || 'TabMaster5150';
  $('btn-text').classList.add('hidden');
  $('btn-text').classList.remove('on');
  $('btn-play').disabled = true;
  if (api) api.stop();
  transpose = 0; capo = 0; tuningKey = 'orig'; abStart = null;
  $('tr-val').textContent = '0'; $('capo-select').value = '0'; $('tuning-select').value = 'orig';
  $('btn-fav').classList.toggle('hidden', !p.path); $('btn-setlist-add').classList.toggle('hidden', !p.path);
  setFav(Boolean(p.favorite));
  $('transform-group').classList.toggle('hidden', !['score', 'tex', 'chordpro'].includes(p.kind));
  $('st-title').textContent = p.name || '';
  renderLibrary();
  renderExplain();
  switch (p.kind) {
    case 'score':
      showView('score-view');
      setLoading(true);
      ensureApi().load(new Uint8Array(p.bytes));
      break;
    case 'tex':
      showView('score-view');
      setLoading(true);
      ensureApi().tex(p.tex);
      if (p.text) $('btn-text').classList.remove('hidden');
      if (p.note) notice(p.note);
      break;
    case 'chordpro':
      renderChordProView();
      break;
    case 'text':
      $('text-view').textContent = p.text;
      showView('text-view');
      notice(null);
      break;
    case 'pdf':
      $('pdf-view').src = p.url;
      showView('pdf-view');
      break;
    case 'image':
      $('image').src = p.url;
      showView('image-view');
      break;
    case 'unsupported':
      message(`<h2>${esc(p.format)} non ancora supportato</h2>
        <p>Questo formato non ha un lettore libero disponibile. Puoi convertirlo gratis:</p>
        <p>• PowerTab, TuxGuitar, TablEdit → apri con <a href="#" data-url="https://www.tuxguitar.app">TuxGuitar</a> ed esporta in Guitar Pro 5 (.gp5)<br>
        • MuseScore, Sibelius, Finale, ABC, LilyPond → esporta in MusicXML (.musicxml)</p>
        <p>Poi apri il file convertito in TabMaster5150.</p>`);
      break;
    default:
      message(`<h2>Errore</h2><p>${esc(p.message || 'File non leggibile.')}</p>`);
  }
}

function renderChordProView() {
  songKey = analyseChordSheet(current.text);
  const flats = songKey ? songKey.keys[0].flats : false;
  const label = (sym) => {
    if (!sym) return '';
    const shown = transposeSymbol(sym, transpose - capo, flats);
    const it = shown.replace(/([A-G])([#b]?)/g, (_, l, a) => theory.toItalian(l + a)).replace('maj7', '7+');
    return notation === 'it' ? it : shown;
  };
  $('chordpro-view').innerHTML = renderChordPro(current.text, label);
  showView('chordpro-view');
  renderExplain();
}
$('chordpro-view').addEventListener('click', (e) => {
  const c = e.target.closest('.cp-chord');
  if (!c || !c.dataset.chord) return;
  const fl = songKey ? songKey.keys[0].flats : false;
  const sym = transposeSymbol(c.dataset.chord, transpose, fl);
  const pitches = chordSymbolToPitches(sym);
  if (!pitches) return;
  selection = { notes: pitches.map((p) => ({ pitch: p, duration: 1 })), beats: [pitches], label: `Accordo ${sym}` + (capo ? ` (forma ${transposeSymbol(c.dataset.chord, transpose - capo, fl)} con capo ${capo}°)` : '') };
  openExplain();
  renderExplain();
});

// ------------------------------------------------------------ analysis
function eachBeat(s, trackFilter, cb) {
  s.tracks.forEach((t, ti) => {
    if (trackFilter && !trackFilter.includes(ti)) return;
    for (const st of t.staves) {
      if (st.isPercussion) continue;
      for (const bar of st.bars) for (const v of bar.voices) for (const b of v.beats) {
        if (!b.isRest && b.notes.length) cb(b, bar, t);
      }
    }
  });
}
function beatPitches(b) { return b.notes.filter((n) => !n.isPercussion && !n.isDead && !n.isTieDestination).map((n) => n.realValue); }

function analyseSong(s) {
  const notes = [];
  eachBeat(s, null, (b) => beatPitches(b).forEach((p) => notes.push({ pitch: p, duration: b.playbackDuration })));
  const keys = theory.detectKey(notes);
  return keys.length ? { keys, notesCount: notes.length } : null;
}
function analyseChordSheet(text) {
  const notes = [];
  for (const m of text.matchAll(/\[([^\]]+)\]/g)) {
    const p = chordSymbolToPitches(transposeSymbol(m[1], transpose));
    if (p) p.forEach((x) => notes.push({ pitch: x, duration: 1 }));
  }
  const keys = theory.detectKey(notes);
  return keys.length ? { keys, notesCount: notes.length } : null;
}

function renderedTrackIndexes() {
  const v = $('track-select').value;
  return v === 'all' || !score ? null : [parseInt(v, 10)];
}

function selectRange(startBeat, endBeat) {
  if (!score) return;
  let a = startBeat.absolutePlaybackStart;
  let b = endBeat.absolutePlaybackStart + endBeat.playbackDuration;
  if (b <= a) [a, b] = [endBeat.absolutePlaybackStart, startBeat.absolutePlaybackStart + startBeat.playbackDuration];
  const notes = [];
  const byBar = new Map();
  const beats = [];
  eachBeat(score, renderedTrackIndexes(), (beat, bar) => {
    const t = beat.absolutePlaybackStart;
    if (t < a || t >= b) return;
    const ps = beatPitches(beat);
    if (!ps.length) return;
    ps.forEach((p) => notes.push({ pitch: p, duration: beat.playbackDuration }));
    beats.push({ t, ps, frets: beat.notes.filter((n) => n.isStringed).map((n) => ({ string: n.beat.voice.bar.staff.tuning.length - n.string + 1, fret: n.fret + n.beat.voice.bar.staff.capo })), tuning: beat.voice.bar.staff.tuning.map((x) => x + beat.voice.bar.staff.capo) });
    const key = bar.index;
    if (!byBar.has(key)) byBar.set(key, []);
    byBar.get(key).push(...ps);
  });
  beats.sort((x, y) => x.t - y.t);
  const firstBar = startBeat.voice.bar.index + 1;
  const lastBar = endBeat.voice.bar.index + 1;
  selection = {
    notes,
    beats: beats.map((x) => x.ps),
    played: beats.length === 1 && beats[0].frets.length ? beats[0].frets : null,
    playedTuning: beats.length ? beats[0].tuning : null,
    bars: [...byBar.entries()].sort((x, y) => x[0] - y[0]),
    label: startBeat === endBeat ? `Battuta ${firstBar}, nota/accordo selezionato` : `Battute ${Math.min(firstBar, lastBar)}–${Math.max(firstBar, lastBar)}`,
  };
  renderExplain();
}

function keyFlats() { return songKey ? songKey.keys[0].flats : false; }

function selectionAnalysis() {
  if (!selection || !selection.notes.length) return null;
  const flats = keyFlats();
  const allPitches = selection.notes.map((n) => n.pitch);
  const pcs = [...new Set([...allPitches].sort((x, y) => x - y).map((p) => p % 12))];
  const res = { flats, pcs, pitches: allPitches };
  // Single beat or few distinct notes played together -> chord
  const simultaneous = selection.beats.length === 1;
  res.chord = theory.identifyChord(simultaneous ? selection.beats[0] : allPitches, flats);
  if (res.chord && (res.chord.unknown || res.chord.single)) res.chord = res.chord.single && simultaneous ? res.chord : (res.chord.unknown ? null : res.chord);
  if (!simultaneous) {
    const local = theory.detectKey(selection.notes);
    res.localKey = local[0];
    res.scales = theory.identifyScales(allPitches, (songKey && songKey.keys[0].tonic) ?? allPitches[0] % 12, flats);
    res.arpeggio = res.chord && !res.chord.single && pcs.length <= 5 && selection.beats.every((b) => b.length === 1);
    if (selection.bars && selection.bars.length > 1) {
      res.barChords = selection.bars.map(([idx, ps]) => ({ bar: idx + 1, chord: theory.identifyChord(ps, flats) }))
        .filter((x) => x.chord && !x.chord.unknown && !x.chord.single);
    }
  }
  return res;
}

// ------------------------------------------------------------ explain panel
function openExplain() { $('explain').classList.remove('hidden'); $('btn-explain').classList.add('on'); }
function toggleExplain() {
  $('explain').classList.toggle('hidden');
  $('btn-explain').classList.toggle('on', !$('explain').classList.contains('hidden'));
}

function renderExplain() {
  $('notation').value = notation;
  // Song card
  if (songKey) {
    const k = songKey.keys[0];
    const scale = theory.identifyScales(
      Array.from({ length: 7 }, (_, i) => k.tonic + (k.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11])[i]), k.tonic, k.flats)[0];
    const alt = songKey.keys.slice(1).filter((x) => x.nameIT !== k.relativeIT).slice(0, 1).map((x) => fmt(x.nameIT, x.nameEN)).join('');
    $('explain-song').innerHTML = `<div class="card"><h3>Brano</h3>
      Tonalità stimata: <span class="big">${fmt(k.nameIT, k.nameEN)}</span><br>
      Relativa: ${fmt(k.relativeIT, k.relativeEN)}${alt ? ` · alternativa possibile: ${alt}` : ''}<br>
      ${scale ? `Scala: ${fmtList(scale.notesIT, scale.notesEN)}` : ''}
      ${capoHTML()}
      <div class="tool-row"><button data-act="similar">🎸 Brani simili (AI)</button><button data-act="backing">🎹 Base</button></div>
      <span class="hint">Stima statistica basata sulle note (profili Krumhansl): verificala a orecchio.</span></div>`;
  } else {
    $('explain-song').innerHTML = current ? '' : '<p class="hint">Apri un file per iniziare.</p>';
  }
  // Selection card
  const a = selectionAnalysis();
  if (!a) {
    $('explain-sel').innerHTML = score || (current && current.kind === 'chordpro') ? '<p class="hint">Nessuna selezione.</p>' : '';
    return;
  }
  const notesIT = a.pcs.map((p) => theory.nameIT(p, a.flats));
  const notesEN = a.pcs.map((p) => theory.prettyEN(theory.nameEN(p, a.flats)));
  let html = `<div class="card"><h3>${esc(selection.label)}</h3>Note: ${fmtList(notesIT, notesEN)}`;
  const c = a.chord;
  if (c && c.single) {
    html += `Nota singola: <span class="big">${fmt(c.it, theory.prettyEN(c.en))}</span>`;
    if (songKey) {
      const rel = (c.root - songKey.keys[0].tonic + 12) % 12;
      html += `<br><span class="muted">${t(['tonica', '2ª minore', '2ª', '3ª minore', '3ª maggiore', '4ª', '4ª aumentata', '5ª', '6ª minore', '6ª', '7ª minore', '7ª maggiore'][rel] + ' della tonalità')}</span>`;
    }
  } else if (c) {
    html += `${a.arpeggio ? 'Arpeggio dell\'accordo' : 'Accordo'}: <span class="big">${fmt(c.symbolIT, c.symbolEN)}</span><br>
      ${fmt(c.nameIT, c.nameEN)}<br>
      Formula: ${fmtList(c.notesIT.map((n, i) => `${n} = ${c.intervalsIT[i]}`), c.notesEN.map((n, i) => `${n} = ${c.intervalsEN[i]}`))}`;
    const deg = songKey ? theory.chordDegree(c, songKey.keys[0]) : null;
    if (deg) html += `Funzione in ${fmt(songKey.keys[0].nameIT, songKey.keys[0].nameEN)}: <b>${deg.roman}</b>${deg.it ? ` (${fmt(deg.it, deg.en)})` : ''}`;
  }
  if (a.barChords && a.barChords.length) {
    html += '<br>Accordi per battuta:<br>' + a.barChords.map((x) => {
      const deg = songKey ? theory.chordDegree(x.chord, songKey.keys[0]) : null;
      return `<span class="muted">b.${x.bar}</span> ${fmt(x.chord.symbolIT, x.chord.symbolEN)}${deg ? ` <span class="muted">${deg.roman}</span>` : ''}`;
    }).join(' · ');
  }
  if (a.scales && a.scales.length) {
    html += '<br>Scale compatibili:' + a.scales.map((s) =>
      `<div><b>${fmt(s.nameIT, s.nameEN)}</b>${s.complete ? '' : ' <span class="muted">(note parziali)</span>'}${fmtList(s.notesIT, s.notesEN)}</div>`).join('');
  }
  if (a.localKey) html += `Tonalità del passaggio: ${fmt(a.localKey.nameIT, a.localKey.nameEN)}`;
  html += neckHTML(a);
  html += '</div>';
  $('explain-sel').innerHTML = html;
}

function analysisAsText() {
  const lines = [];
  if (current) lines.push(`File: ${current.name}`);
  if (score) {
    if (score.title) lines.push(`Titolo: ${score.title}`);
    if (score.artist) lines.push(`Artista: ${score.artist}`);
    const ti = renderedTrackIndexes();
    if (ti) lines.push(`Traccia: ${score.tracks[ti[0]].name}`);
  }
  if (songKey) lines.push(`Tonalità stimata del brano: ${songKey.keys[0].nameIT} (${songKey.keys[0].nameEN})`);
  const a = selectionAnalysis();
  if (a) {
    lines.push(`Selezione: ${selection.label}`);
    lines.push('Sequenza note/accordi (MIDI → nome): ' + selection.beats.slice(0, 64).map((ps) =>
      ps.map((p) => `${theory.nameEN(p, a.flats)}${Math.floor(p / 12) - 1}`).join('+')).join(' '));
    if (a.chord && !a.chord.single) lines.push(`Accordo riconosciuto: ${a.chord.symbolEN} = ${a.chord.nameIT}`);
    if (a.scales && a.scales[0]) lines.push(`Scala più probabile: ${a.scales[0].nameIT} (${a.scales[0].nameEN})`);
  } else lines.push('Nessuna selezione: spiega il brano in generale.');
  return lines.join('\n');
}

$('btn-ai').onclick = async () => {
  if (!(await tm.hasApiKey())) { openSettings(); return; }
  $('ai-answer').innerHTML = '<p class="muted">Sto chiedendo all\'AI…</p>';
  $('btn-ai').disabled = true;
  const res = await tm.aiExplain(analysisAsText(), $('ai-question').value.trim());
  $('btn-ai').disabled = false;
  $('ai-answer').innerHTML = res.error ? `<p style="color:#f77">${esc(res.error)}</p>` : markdown(res.text);
};
$('btn-web').onclick = () => {
  const a = selectionAnalysis();
  let q;
  if (a && a.chord && !a.chord.single) q = `accordo ${a.chord.symbolIT} chitarra (${a.chord.symbolEN} chord)`;
  else if (a && a.scales && a.scales[0]) q = `scala ${a.scales[0].nameIT} chitarra`;
  else if (score && score.title) q = `${score.title} ${score.artist || ''} analisi accordi tonalità`;
  else q = `${$('ai-question').value || 'teoria musicale chitarra'}`;
  tm.openExternal('https://duckduckgo.com/?q=' + encodeURIComponent(q));
};

function markdown(md) {
  // tiny, safe markdown: escape, then links, bold, lists, paragraphs
  let h = esc(md);
  h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="#" data-url="$2">$1</a>');
  h = h.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  h = h.replace(/^#{1,4} (.*)$/gm, '<b>$1</b>');
  h = h.replace(/^\s*[-*] (.*)$/gm, '• $1');
  return h.split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
}

// ------------------------------------------------------------ toolbar
$('btn-open').onclick = () => tm.openDialog();
$('welcome-open').onclick = (e) => { e.preventDefault(); tm.openDialog(); };
$('btn-search').onclick = () => tm.openSearch(score && score.title ? `${score.title} ${score.artist || ''}`.trim() : '');
$('welcome-search').onclick = (e) => { e.preventDefault(); tm.openSearch(''); };
$('btn-play').onclick = () => api && api.playPause();
$('btn-stop').onclick = () => api && api.stop();
$('speed').oninput = () => { $('speed-val').textContent = $('speed').value + '%'; if (api) api.playbackSpeed = $('speed').value / 100; };
$('btn-metronome').onclick = () => { const on = $('btn-metronome').classList.toggle('on'); if (api) api.metronomeVolume = on ? 1 : 0; };
$('btn-countin').onclick = () => { const on = $('btn-countin').classList.toggle('on'); if (api) api.countInVolume = on ? 1 : 0; };
$('btn-loop').onclick = () => { const on = $('btn-loop').classList.toggle('on'); if (api) api.isLooping = on; };
$('track-select').onchange = () => {
  if (!api || !score) return;
  const v = $('track-select').value;
  api.renderTracks(v === 'all' ? score.tracks : [score.tracks[parseInt(v, 10)]]);
};
function applyDisplay() {
  if (!api) return;
  api.settings.display.staveProfile = alphaTab.StaveProfile[$('stave-select').value];
  api.settings.display.layoutMode = alphaTab.LayoutMode[$('layout-select').value];
  api.settings.display.scale = parseFloat($('zoom-select').value);
  api.updateSettings();
  api.render();
}
$('stave-select').onchange = applyDisplay;
$('layout-select').onchange = applyDisplay;
$('zoom-select').onchange = applyDisplay;
function zoomStep(dir) {
  const s = $('zoom-select');
  s.selectedIndex = Math.max(0, Math.min(s.options.length - 1, s.selectedIndex + dir));
  applyDisplay();
}
$('btn-text').onclick = () => {
  const on = $('btn-text').classList.toggle('on');
  if (on) { $('text-view').textContent = current.text; showView('text-view'); }
  else showView('score-view');
};
$('btn-explain').onclick = toggleExplain;
$('lefty').checked = lefty;
$('lefty').onchange = () => { lefty = $('lefty').checked; localStorage.setItem('lefty', lefty ? '1' : '0'); renderExplain(); };
$('notation').onchange = () => {
  notation = $('notation').value;
  localStorage.setItem('notation', notation);
  if (current && current.kind === 'chordpro') renderChordProView(); else renderExplain();
};

// ------------------------------------------------------------ settings
async function openSettings() {
  const st = await tm.getSettings();
  $('settings-error').textContent = '';
  $('set-lang').value = st.lang || lang;
  for (const r of document.querySelectorAll('input[name="provider"]')) r.checked = r.value === (st.provider || 'claude');
  $('api-key').value = '';
  $('key-status').textContent = st.hasApiKey ? t('Una chiave è già salvata.') : t('Nessuna chiave salvata.');
  $('ollama-url').value = st.ollamaURL || 'http://localhost:11434';
  $('ollama-model').value = st.ollamaModel || '';
  $('ollama-key').value = '';
  $('ollama-key-status').textContent = st.hasOllamaKey ? t('Una chiave è già salvata.') : '';
  $('ollama-status').textContent = '';
  $('set-icloud-box').classList.toggle('hidden', !window.TM_NATIVE);
  $('set-icloud').checked = Boolean(st.iCloud);
  $('set-icloud').disabled = !st.iCloudAvailable && !st.iCloud;
  if (window.TM_NATIVE && !st.iCloudAvailable) $('icloud-status').textContent = t('iCloud Drive non è attivo su questo Mac: attivalo in Impostazioni di Sistema → [il tuo nome] → iCloud.');
  providerUI();
  $('settings').showModal();
}
function providerUI() {
  const p = document.querySelector('input[name="provider"]:checked');
  const ollama = p && p.value === 'ollama';
  $('set-claude').classList.toggle('hidden', ollama);
  $('set-ollama').classList.toggle('hidden', !ollama);
}
document.querySelectorAll('input[name="provider"]').forEach((r) => (r.onchange = providerUI));
$('btn-ollama-models').onclick = async () => {
  $('ollama-status').textContent = t('Carico i modelli…');
  const res = await tm.ollamaModels($('ollama-url').value.trim(), $('ollama-key').value.trim());
  if (res.error) { $('ollama-status').textContent = res.error; return; }
  $('ollama-models').innerHTML = res.models.map((m) => `<option value="${esc(m)}">`).join('');
  if (!$('ollama-model').value && res.models.length) $('ollama-model').value = res.models[0];
  $('ollama-status').textContent = res.models.length ? t('Modelli disponibili: {list}', { list: res.models.join(', ') }) : t('Nessun modello installato: esegui ollama pull <modello>.');
};
$('btn-clear-key').onclick = async () => {
  await tm.setSettings({ apiKey: '', ollamaKey: '' });
  $('key-status').textContent = t('Nessuna chiave salvata.');
  $('ollama-key-status').textContent = '';
};
$('btn-settings').onclick = openSettings;
$('settings').addEventListener('close', async () => {
  if ($('settings').returnValue !== 'save') return;
  const p = document.querySelector('input[name="provider"]:checked');
  const o = {
    provider: p ? p.value : 'claude',
    ollamaURL: $('ollama-url').value.trim(),
    ollamaModel: $('ollama-model').value.trim(),
    lang: $('set-lang').value,
  };
  if ($('api-key').value.trim()) o.apiKey = $('api-key').value.trim();
  if ($('ollama-key').value.trim()) o.ollamaKey = $('ollama-key').value.trim();
  if (window.TM_NATIVE) o.iCloud = $('set-icloud').checked;
  const st = await tm.getSettings();
  const syncing = o.iCloud && !st.iCloud;
  if (syncing) setLoading(true, t('Copio libreria e file in iCloud Drive… può richiedere qualche minuto.'));
  const res = await tm.setSettings(o);
  if (syncing) setLoading(false);
  if (res && res.error) { notice(res.error); return; }
  if (o.iCloud !== undefined) renderLibrary();
  if (o.lang !== lang) {
    setLang(o.lang);
    localStorage.removeItem('notation');
    if (current && current.path) sessionStorage.setItem('reopen', current.path);
    location.reload();
  }
});

// external links anywhere in the UI
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-url]');
  if (a) { e.preventDefault(); tm.openExternal(a.dataset.url); }
});

// ------------------------------------------------------------ menu & keys
tm.onMenu((cmd) => {
  switch (cmd) {
    case 'settings': openSettings(); break;
    case 'playpause': api && api.playPause(); break;
    case 'stop': api && api.stop(); break;
    case 'metronome': $('btn-metronome').click(); break;
    case 'loop': $('btn-loop').click(); break;
    case 'zoomin': zoomStep(1); break;
    case 'zoomout': zoomStep(-1); break;
    case 'explain': toggleExplain(); break;
    case 'print': tm.print(); break;
    case 'library': toggleLibrary(); break;
    case 'stage': toggleStage(); break;
    case 'tuner': openTuner(); break;
    case 'speedtrainer': openSpeedTrainer(); break;
    case 'backing': openBacking(); break;
    case 'eartraining': openTool((el) => earTraining(el, { notation: () => notation })); break;
    case 'fretquiz': openTool((el) => fretQuiz(el, { notation: () => notation, lefty: () => lefty, tuning: currentTuning })); break;
    case 'diary': openDiary(); break;
    case 'export-gp': exportGP(); break;
    case 'practice': openPracticeMenu(); break;
    case 'mixer': if (score) $('btn-mixer').click(); break;
  }
});
document.addEventListener('keydown', (e) => {
  if (document.body.classList.contains('stage') && stageKey(e)) return;
  if (e.code === 'Space' && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement.tagName) && api && !$('btn-play').disabled) {
    e.preventDefault();
    api.playPause();
  }
});

// ------------------------------------------------------------ drag & drop
let dragDepth = 0;
if (!window.TM_NATIVE) window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('drop-overlay').classList.remove('hidden'); });
if (!window.TM_NATIVE) window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop-overlay').classList.add('hidden'); } });
if (!window.TM_NATIVE) window.addEventListener('dragover', (e) => e.preventDefault());
if (!window.TM_NATIVE) window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('drop-overlay').classList.add('hidden');
  const f = e.dataTransfer.files[0];
  if (f) tm.openFile(f);
});

window.__tm = { applyTransform: () => applyTransform(), setCapo: (c) => { $('capo-select').value = String(c); $('capo-select').onchange(); }, toggleStage: () => toggleStage(), toggleLibrary: () => toggleLibrary(), neck: () => document.querySelector('.fretboard') !== null, selectRange: (a, b) => selectRange(a, b), get api() { return api; }, get score() { return score; } };

// ------------------------------------------------------------ start
(async () => {
  // The app's saved language wins over the web view's default.
  const st = tm.getSettings ? await tm.getSettings() : null;
  if (st && st.lang && st.lang !== lang) { setLang(st.lang); location.reload(); return; }
  const recent = await tm.recent();
  if (recent.length) {
    $('recent').innerHTML = `<b>${t('Recenti')}</b>` + recent.map((p) => `<a href="#" data-path="${esc(p)}">${esc(p.split('/').pop())}</a>`).join('');
    $('recent').onclick = (e) => { const a = e.target.closest('a[data-path]'); if (a) { e.preventDefault(); tm.openPath(a.dataset.path); } };
  }
  if (!fileOpened) showView('welcome');
  Object.entries(TUNINGS).forEach(([k, tu]) => $('tuning-select').add(new Option(lang === 'en' ? tu.en : tu.it, k)));
  if (localStorage.getItem('libraryOpen') === '1') toggleLibrary(true);
  const reopen = sessionStorage.getItem('reopen');
  if (reopen && !fileOpened) { sessionStorage.removeItem('reopen'); tm.openPath(reopen); }
  if (tm.onLibraryChanged) tm.onLibraryChanged(() => renderLibrary());
})();

// ------------------------------------------------------------ fretboard in explain
function currentTuning() {
  if (tuningKey !== 'orig') return TUNINGS[tuningKey].pitches;
  if (score) {
    const ti = renderedTrackIndexes() || [0];
    const st = score.tracks[ti[0]] && score.tracks[ti[0]].staves[0];
    if (st && st.tuning.length) return st.tuning.slice();
    const any = score.tracks.map((t) => t.staves[0]).find((x) => x.tuning.length);
    if (any) return any.tuning.slice();
  }
  return TUNINGS.standard.pitches;
}
function neckHTML(a) {
  const labels = notation === 'en' ? 'en' : 'it';
  const tuning = a.playedTuning && a.playedTuning.length ? a.playedTuning : currentTuning();
  if (a.chord && !a.chord.single && !a.chord.unknown) {
    let h = '<br><b>Sul manico</b>' + (selection.played ? ' <span class="muted">(arancio = come è suonato)</span>' : '');
    h += fretboardSVG({ tuning, pcs: noteSet(a.chord), root: a.chord.root, played: selection.played || [], lefty, labels, flats: a.flats, frets: 15 });
    return h;
  }
  if (a.scales && a.scales[0]) {
    const s = a.scales[0];
    const pcs = s.notesEN.map((n) => pcOf(n));
    return `<br><b>${fmt(s.nameIT, s.nameEN)} sul manico</b>` + fretboardSVG({ tuning, pcs, root: s.root, lefty, labels, flats: a.flats, frets: 15 });
  }
  if (a.chord && a.chord.single) return fretboardSVG({ tuning, pcs: [a.chord.root], root: a.chord.root, played: selection.played || [], lefty, labels, flats: a.flats, frets: 15 });
  return '';
}
const PCN = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function pcOf(n) { return (PCN[n[0]] + (n.includes('♯') || n.includes('#') ? 1 : 0) - (n.includes('♭') || /^[A-G]b/.test(n) ? 1 : 0) + 12) % 12; }
function noteSet(chord) { return chord.notesEN.map(pcOf); }

// ------------------------------------------------------------ capo suggestion
function capoHTML() {
  let chords = [];
  if (score) chords = scoreChords(score);
  else if (current && current.kind === 'chordpro') chords = [...current.text.matchAll(/\[([^\]]+)\]/g)].map((m) => transposeSymbol(m[1], transpose));
  const sug = suggestCapo(chords);
  if (!sug || sug.capo === 0 || sug.openRatio <= sug.baseRatio) return '';
  const shapes = sug.shapes.slice(0, 8).map((x) => fmt(theory.toItalian(x.shape.replace(/m.*$|7.*$|sus.*$|add.*$|5$/, '')) + x.shape.replace(/^[A-G][#b]?/, '').replace('maj7', '7+'), x.shape)).join(', ');
  return `<div class="capo-box">🎸 Capotasto consigliato: <b>${sug.capo}° tasto</b>. <span>Suoni forme aperte:</span> ${shapes}.
    ${sug.capo !== capo ? `<br><button id="btn-apply-capo" data-capo="${sug.capo}">Applica capotasto ${sug.capo}°</button>` : ''}</div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('#btn-apply-capo');
  if (b) { $('capo-select').value = b.dataset.capo; $('capo-select').onchange(); }
});

// ------------------------------------------------------------ transpose / capo / tuning
function applyTransform() {
  if (current && current.kind === 'chordpro') { renderChordProView(); return; }
  if (!score || !api) return;
  let failed = 0;
  for (const t of score.tracks) for (const st of t.staves) {
    if (st.isPercussion) continue;
    if (st._origTransposition === undefined) st._origTransposition = st.transpositionPitch;
    if (st.stringTuning.tunings.length) {
      if (!st._origTuning) {
        st._origTuning = st.stringTuning.tunings.slice();
        st._origCapo = st.capo;
        st._origName = st.stringTuning.name;
        for (const bar of st.bars) for (const v of bar.voices) for (const b of v.beats) for (const n of b.notes) n._o = [n.string, n.fret];
      }
      for (const bar of st.bars) for (const v of bar.voices) for (const b of v.beats) for (const n of b.notes) if (n._o) [n.string, n.fret] = n._o;
      const sameStrings = tuningKey !== 'orig' && TUNINGS[tuningKey].pitches.length === st._origTuning.length;
      const base = sameStrings ? TUNINGS[tuningKey].pitches : st._origTuning;
      st.stringTuning.tunings = st._origTuning.map((p) => p + st._origCapo);
      failed += retabStaff(st, base.map((p) => p + capo), transpose);
      st.stringTuning.tunings = base.slice();
      st.stringTuning.name = sameStrings ? TUNINGS[tuningKey].en : st._origName;
      st.capo = capo;
    } else {
      st.transpositionPitch = st._origTransposition - transpose;
    }
  }
  const ti = renderedTrackIndexes();
  setLoading(true, 'Aggiorno lo spartito…');
  api.renderScore(score, ti || score.tracks.map((t) => t.index));
  songKey = analyseSong(score);
  selection = null;
  renderExplain();
  if (failed) notice(`${failed} note non si possono suonare con questa combinazione e sono rimaste al tasto originale.`);
}
$('tr-up').onclick = () => { transpose = Math.min(12, transpose + 1); $('tr-val').textContent = (transpose > 0 ? '+' : '') + transpose; applyTransform(); };
$('tr-down').onclick = () => { transpose = Math.max(-12, transpose - 1); $('tr-val').textContent = (transpose > 0 ? '+' : '') + transpose; applyTransform(); };
$('capo-select').onchange = () => { capo = parseInt($('capo-select').value, 10); applyTransform(); };
$('tuning-select').onchange = () => { tuningKey = $('tuning-select').value; applyTransform(); };

// ------------------------------------------------------------ A-B loop
$('btn-a').onclick = () => {
  if (!lastBeat) return notice('Clicca prima la nota da cui iniziare il loop, poi premi A.');
  abStart = lastBeat;
  $('btn-a').classList.add('on');
  api.highlightPlaybackRange(abStart, abStart);
};
$('btn-b').onclick = () => {
  if (!abStart || !lastBeat) return notice('Imposta prima A (clicca una nota e premi A), poi clicca la nota finale e premi B.');
  const [s, e] = abStart.absolutePlaybackStart <= lastBeat.absolutePlaybackStart ? [abStart, lastBeat] : [lastBeat, abStart];
  api.highlightPlaybackRange(s, e);
  api.applyPlaybackRangeFromHighlight();
  api.isLooping = true;
  $('btn-loop').classList.add('on');
  $('btn-b').classList.add('on');
  selectRange(s, e);
};
$('btn-ab-clear').onclick = () => {
  if (!api) return;
  api.clearPlaybackRangeHighlight();
  api.playbackRange = null;
  abStart = null;
  $('btn-a').classList.remove('on'); $('btn-b').classList.remove('on');
};

// ------------------------------------------------------------ favourites & library
function setFav(on) { $('btn-fav').textContent = on ? '★' : '☆'; $('btn-fav').classList.toggle('on', on); }
$('btn-fav').onclick = async () => { if (current && current.path) { setFav(await tm.libFav(current.path)); renderLibrary(); } };
function toggleLibrary(force) {
  const show = force !== undefined ? force : $('library').classList.contains('hidden');
  $('library').classList.toggle('hidden', !show);
  $('btn-library').classList.toggle('on', show);
  localStorage.setItem('libraryOpen', show ? '1' : '0');
  if (show) renderLibrary();
}
$('btn-library').onclick = () => toggleLibrary();
$('lib-add-folder').onclick = async () => { const n = await tm.libAddFolder(); if (n) notice(`Aggiunti ${n} file alla libreria.`); renderLibrary(); };
$('lib-search').oninput = () => renderLibrary();
document.querySelectorAll('.lib-tabs button').forEach((b) => (b.onclick = () => {
  libTab = b.dataset.tab;
  document.querySelectorAll('.lib-tabs button').forEach((x) => x.classList.toggle('on', x === b));
  renderLibrary();
}));
function itemHTML(i, extra = '') {
  const cur = current && current.path === i.path ? ' current' : '';
  return `<div class="lib-item${cur}${i.missing ? ' missing' : ''}" data-path="${esc(i.path)}" title="${esc(i.path)}">
    <button class="fav" data-act="fav">${i.favorite ? '★' : '☆'}</button>
    <div class="t"><div>${esc(i.title)}</div><div class="a">${esc(i.artist || i.path.split('.').pop().toUpperCase())}</div></div>${extra}</div>`;
}
async function renderLibrary() {
  if ($('library').classList.contains('hidden')) return;
  const lib = await tm.lib();
  const q = $('lib-search').value.trim().toLowerCase();
  const match = (i) => !q || (i.title + ' ' + (i.artist || '') + ' ' + i.path).toLowerCase().includes(q);
  const byPath = new Map(lib.items.map((i) => [i.path, i]));
  let html = '';
  if (libTab === 'sets') {
    html += '<button id="sl-new-btn">＋ Nuova scaletta</button>';
    for (const s of lib.setlists) {
      html += `<div class="setlist-head" data-set="${esc(s.name)}"><span>🎶 ${esc(s.name)} (${s.items.length})</span>
        <button data-act="play-set" title="Suona la scaletta in modalità palco">▶</button><button data-act="del-set" title="Elimina scaletta">🗑</button></div>`;
      s.items.forEach((p) => {
        const i = byPath.get(p) || { path: p, title: p.split('/').pop(), missing: true };
        if (match(i)) html += itemHTML(i, `<button data-act="up" data-set="${esc(s.name)}">↑</button><button data-act="down" data-set="${esc(s.name)}">↓</button><button data-act="unset" data-set="${esc(s.name)}">✕</button>`);
      });
    }
    if (!lib.setlists.length) html += '<p class="hint">Nessuna scaletta. Aprendo un brano puoi usare “＋ Scaletta”.</p>';
  } else {
    const items = lib.items.filter((i) => (libTab === 'fav' ? i.favorite : true) && match(i))
      .sort((x, y) => (y.lastOpened || y.addedAt) - (x.lastOpened || x.addedAt));
    html += items.map((i) => itemHTML(i, '<button data-act="remove" title="Togli dalla libreria">✕</button>')).join('');
    if (!items.length) html += `<p class="hint">${libTab === 'fav' ? 'Nessun preferito: usa ☆ accanto al titolo.' : 'La libreria è vuota: apri un file o aggiungi una cartella.'}</p>`;
  }
  $('lib-list').innerHTML = html;
}
$('lib-list').addEventListener('click', async (e) => {
  const btn = e.target.closest('button');
  const item = e.target.closest('.lib-item');
  const head = e.target.closest('.setlist-head');
  if (btn && btn.id === 'sl-new-btn') return openSetlistDialog(null);
  if (btn && head) {
    const name = head.dataset.set;
    if (btn.dataset.act === 'del-set') await tm.setlistDelete(name);
    if (btn.dataset.act === 'play-set') return playSetlist(name, 0);
    return renderLibrary();
  }
  if (!item) return;
  const p = item.dataset.path;
  if (btn) {
    const act = btn.dataset.act;
    if (act === 'fav') { const on = await tm.libFav(p); if (current && current.path === p) setFav(on); }
    if (act === 'remove') await tm.libRemove(p);
    if (act === 'unset') await tm.setlistRemove(btn.dataset.set, p);
    if (act === 'up' || act === 'down') await tm.setlistMove(btn.dataset.set, p, act === 'up' ? -1 : 1);
    return renderLibrary();
  }
  setlistCtx = null;
  tm.openPath(p);
});

// setlist dialog
let setlistTarget = null;
async function openSetlistDialog(path) {
  setlistTarget = path;
  const lib = await tm.lib();
  $('sl-existing').innerHTML = '';
  lib.setlists.forEach((s) => $('sl-existing').add(new Option(s.name, s.name)));
  $('sl-existing').classList.toggle('hidden', !path || !lib.setlists.length);
  $('sl-new').value = '';
  $('setlist-dialog').showModal();
}
$('btn-setlist-add').onclick = () => current && current.path && openSetlistDialog(current.path);
$('setlist-dialog').addEventListener('close', async () => {
  if ($('setlist-dialog').returnValue !== 'ok') return;
  const name = $('sl-new').value.trim() || (setlistTarget ? $('sl-existing').value : '');
  if (!name) return;
  if (setlistTarget) await tm.setlistAdd(name, setlistTarget); else await tm.setlistCreate(name);
  if (!$('library').classList.contains('hidden')) { libTab = 'sets'; document.querySelectorAll('.lib-tabs button').forEach((x) => x.classList.toggle('on', x.dataset.tab === 'sets')); }
  renderLibrary();
  notice(setlistTarget ? `Aggiunto alla scaletta “${name}”.` : `Scaletta “${name}” creata.`);
});

async function playSetlist(name, index) {
  const lib = await tm.lib();
  const s = lib.setlists.find((x) => x.name === name);
  if (!s || !s.items.length) return notice('La scaletta è vuota.');
  index = (index + s.items.length) % s.items.length;
  setlistCtx = { name, index, total: s.items.length };
  tm.openPath(s.items[index]);
  if (!document.body.classList.contains('stage')) toggleStage(true);
  updateStageTitle();
}
function updateStageTitle() {
  $('st-title').textContent = (current ? current.name : '') + (setlistCtx ? `  (${setlistCtx.index + 1}/${setlistCtx.total})` : '');
  $('st-prev').classList.toggle('hidden', !setlistCtx); $('st-next').classList.toggle('hidden', !setlistCtx);
}
tm.onFile(() => setTimeout(updateStageTitle, 0));

// ------------------------------------------------------------ stage mode
let scrollRaf = null, scrolling = false, scrollAcc = 0;
function scrollEl() {
  const v = [...document.querySelectorAll('.view')].find((x) => !x.classList.contains('hidden'));
  if (!v) return null;
  return v.id === 'score-view' ? $('at-viewport') : v;
}
function toggleStage(force) {
  const on = force !== undefined ? force : !document.body.classList.contains('stage');
  document.body.classList.toggle('stage', on);
  tm.fullscreen(on);
  if (!on) { stopScroll(); setlistCtx = null; }
  updateStageTitle();
}
function startScroll() {
  scrolling = true; $('st-play').textContent = '⏸';
  let last = performance.now();
  const step = (t) => {
    const el = scrollEl();
    const speed = parseInt($('st-speed').value, 10); // px per second
    scrollAcc += ((t - last) / 1000) * speed;
    last = t;
    if (el && scrollAcc >= 1) { el.scrollTop += Math.floor(scrollAcc); scrollAcc -= Math.floor(scrollAcc); }
    scrollRaf = requestAnimationFrame(step);
  };
  scrollRaf = requestAnimationFrame(step);
}
function stopScroll() { scrolling = false; cancelAnimationFrame(scrollRaf); $('st-play').textContent = '▶'; }
function stagePlay() {
  if (current && ['score', 'tex'].includes(current.kind) && api && !$('btn-play').disabled) api.playPause();
  else if (scrolling) stopScroll(); else startScroll();
}
function pageScroll(dir) { const el = scrollEl(); if (el) el.scrollBy({ top: dir * el.clientHeight * 0.85, behavior: 'smooth' }); }
function stageKey(e) {
  if (e.target.matches('input, textarea, select')) return false;
  switch (e.key) {
    case 'Escape': toggleStage(false); break;
    case ' ': stagePlay(); break;
    case 'PageDown': case 'ArrowDown': pageScroll(1); break;
    case 'PageUp': case 'ArrowUp': pageScroll(-1); break;
    case 'ArrowRight': if (setlistCtx) playSetlist(setlistCtx.name, setlistCtx.index + 1); else pageScroll(1); break;
    case 'ArrowLeft': if (setlistCtx) playSetlist(setlistCtx.name, setlistCtx.index - 1); else pageScroll(-1); break;
    default: return false;
  }
  e.preventDefault();
  return true;
}
$('btn-stage').onclick = () => toggleStage();
$('st-exit').onclick = () => toggleStage(false);
$('st-play').onclick = stagePlay;
$('st-next').onclick = () => setlistCtx && playSetlist(setlistCtx.name, setlistCtx.index + 1);
$('st-prev').onclick = () => setlistCtx && playSetlist(setlistCtx.name, setlistCtx.index - 1);
function stageZoom(dir) {
  const el = scrollEl();
  if (!el || el.id === 'at-viewport') return zoomStep(dir);
  const fs = parseFloat(getComputedStyle(el).fontSize) || 16;
  el.style.fontSize = Math.max(10, Math.min(60, fs + dir * 2)) + 'px';
}
$('st-zoom-in').onclick = () => stageZoom(1);
$('st-zoom-out').onclick = () => stageZoom(-1);
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('stage') && false) toggleStage(false); });

// ------------------------------------------------------------ tuner
let tuner = null;
async function openTuner() {
  if (tm.nativeTuner) return tm.nativeTuner({ tuning: currentTuning(), notation });
  await tm.micAccess();
  tuner = new Tuner($('tuner'), { getTuning: currentTuning, notation: () => notation });
  tuner.start();
}
$('btn-tuner').onclick = openTuner;


// ------------------------------------------------------------ tool dialog
function openTool(render) {
  const d = $('tool-dialog');
  const body = $('tool-body');
  body.innerHTML = '';
  render(body);
  if (!d.open) d.showModal();
}
$('tool-close').onclick = () => $('tool-dialog').close();
$('tool-dialog').addEventListener('close', () => { $('tool-body').innerHTML = ''; });

function openPracticeMenu() {
  openTool((el) => {
    el.innerHTML = `<h2>🎯 Esercizi</h2>
      <div class="practice-menu">
        <button data-cmd="speedtrainer">⏫ Allenatore di velocità<span>alza il tempo a ogni ripetizione del loop</span></button>
        <button data-cmd="backing">🎹 Base di accompagnamento<span>batteria, basso e tastiera dagli accordi del brano</span></button>
        <button data-cmd="eartraining">👂 Orecchio<span>riconosci intervalli e accordi</span></button>
        <button data-cmd="fretquiz">🎯 Quiz sul manico<span>impara le note sulla tastiera</span></button>
        <button data-cmd="diary">📒 Diario di pratica<span>quanto e cosa hai studiato</span></button>
      </div>`;
    el.querySelectorAll('[data-cmd]').forEach((b) => (b.onclick = () => runCmd(b.dataset.cmd)));
  });
}
function runCmd(cmd) {
  ({ speedtrainer: openSpeedTrainer, backing: openBacking, diary: openDiary,
    eartraining: () => openTool((el) => earTraining(el, { notation: () => notation })),
    fretquiz: () => openTool((el) => fretQuiz(el, { notation: () => notation, lefty: () => lefty, tuning: currentTuning })),
  })[cmd]();
}
$('btn-practice').onclick = openPracticeMenu;
$('explain-song').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  if (b.dataset.act === 'similar') similarSongs();
  if (b.dataset.act === 'backing') openBacking();
});

// ------------------------------------------------------------ speed trainer
function setSpeed(pct) {
  $('speed').value = String(pct);
  $('speed').oninput();
}
function openSpeedTrainer() {
  if (!score || !api) return notice('Apri uno spartito (Guitar Pro, MusicXML, MIDI, tab…) per usare l\'allenatore di velocità.');
  const saved = JSON.parse(localStorage.getItem('trainer') || '{"from":60,"to":100,"step":5,"every":2}');
  openTool((el) => {
    el.innerHTML = `<h2>⏫ Allenatore di velocità</h2>
      <p class="hint">Seleziona le battute da studiare (trascina sullo spartito o usa A e B), poi avvia: a ogni giro del loop la velocità sale fino all'obiettivo. Senza selezione ripete tutto il brano.</p>
      <div class="tool-row">
        <label>Da <input id="tr-from" type="number" min="25" max="150" step="5" value="${saved.from}">%</label>
        <label>a <input id="tr-to" type="number" min="25" max="150" step="5" value="${saved.to}">%</label>
        <label>+<input id="tr-step" type="number" min="1" max="25" value="${saved.step}">%</label>
        <label>ogni <input id="tr-every" type="number" min="1" max="10" value="${saved.every}"> giri</label>
      </div>
      <menu><button id="tr-cancel">Annulla</button><button id="tr-go">▶ Avvia</button></menu>`;
    el.querySelector('#tr-cancel').onclick = () => $('tool-dialog').close();
    el.querySelector('#tr-go').onclick = () => {
      const v = (id) => parseInt(el.querySelector(id).value, 10);
      const cfg = { from: v('#tr-from'), to: v('#tr-to'), step: Math.max(1, v('#tr-step')), every: Math.max(1, v('#tr-every')) };
      if (!(cfg.from >= 25 && cfg.to <= 150 && cfg.from < cfg.to)) { el.querySelector('#tr-go').textContent = 'Controlla i valori'; return; }
      localStorage.setItem('trainer', JSON.stringify(cfg));
      $('tool-dialog').close();
      startTrainer(cfg);
    };
  });
}
function startTrainer(cfg) {
  trainer = { ...cfg, speed: cfg.from, laps: 0, lastTick: -1 };
  setSpeed(cfg.from);
  api.isLooping = true;
  $('btn-loop').classList.add('on');
  $('btn-speedtrainer').classList.add('on');
  trainerStatus();
  api.stop();
  api.play();
}
function stopTrainer() {
  if (!trainer) return;
  trainer = null;
  $('btn-speedtrainer').classList.remove('on');
  $('trainer-status').textContent = '';
}
function trainerStatus(extra = '') {
  if (!trainer) return;
  $('trainer-status').textContent = `⏫ ${trainer.speed}% → ${trainer.to}% · giro ${trainer.laps + 1}${extra}`;
}
function trainerTick(e) {
  if (!trainer || !playing) return;
  if (trainer.lastTick >= 0 && e.currentTick < trainer.lastTick - 240) {
    trainer.laps++;
    if (trainer.laps % trainer.every === 0 && trainer.speed < trainer.to) {
      trainer.speed = Math.min(trainer.to, trainer.speed + trainer.step);
      setSpeed(trainer.speed);
    }
    trainerStatus(trainer.speed >= trainer.to ? ' · 🎉 obiettivo raggiunto!' : '');
  }
  trainer.lastTick = e.currentTick;
}
$('btn-speedtrainer').onclick = () => (trainer ? stopTrainer() : openSpeedTrainer());

// ------------------------------------------------------------ practice diary
function diarySave() {
  if (diary && diary.seconds >= 30) tm.savePractice({ ...diary });
}
function diaryStart(p) {
  diarySave();
  diary = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, start: new Date().toISOString(),
    name: p.name || '', title: (p.name || '').replace(/\.[^.]+$/, ''), path: p.path || '', seconds: 0, maxSpeed: 0 };
}
let lastActivity = Date.now();
for (const ev of ['mousedown', 'keydown', 'wheel']) window.addEventListener(ev, () => { lastActivity = Date.now(); }, { passive: true });
setInterval(() => {
  if (!diary || document.visibilityState !== 'visible') return;
  if (!playing && Date.now() - lastActivity > 120000) return;
  diary.seconds += 10;
  if (playing) diary.maxSpeed = Math.max(diary.maxSpeed, parseInt($('speed').value, 10));
  if (diary.seconds % 60 === 0) diarySave();
}, 10000);
window.addEventListener('pagehide', diarySave);
async function openDiary() {
  diarySave();
  const entries = await tm.practiceLog();
  openTool((el) => { el.innerHTML = diaryHTML(entries || []); });
}

// ------------------------------------------------------------ backing track
function chordProChords() {
  const fl = songKey ? songKey.keys[0].flats : false;
  const out = [];
  for (const m of current.text.matchAll(/\[([^\]\s]+)\]/g)) {
    if (/^[A-G]/.test(m[1])) out.push(transposeSymbol(m[1], transpose, fl));
  }
  return out;
}
function openBacking() {
  let chords = null, tempo = 100, title = current ? current.name.replace(/\.[^.]+$/, '') : '';
  if (score) {
    chords = barChords(score);
    tempo = score.tempo || 100;
    title = score.title || title;
  } else if (current && current.kind === 'chordpro') {
    chords = chordProChords();
  }
  if (!chords || !chords.some(Boolean)) return notice('Non trovo accordi in questo brano: apri uno spartito con accordi o un file ChordPro.');
  const isCP = !score;
  openTool((el) => {
    el.innerHTML = `<h2>🎹 Base di accompagnamento</h2>
      <p>Accordi rilevati: <span class="muted">${esc(chords.filter(Boolean).slice(0, 24).join(' '))}${chords.filter(Boolean).length > 24 ? ' …' : ''}</span></p>
      <div class="tool-row">
        <label>Stile <select id="bk-style"><option value="rock">Rock</option><option value="ballad">Ballata</option><option value="shuffle">Shuffle / blues</option></select></label>
        <label>Tempo <input id="bk-tempo" type="number" min="40" max="240" value="${Math.round(tempo)}"> bpm</label>
        ${isCP ? '<label>Battute per accordo <select id="bk-bars"><option>1</option><option>2</option></select></label>' : ''}
      </div>
      <p class="hint">La base si apre come un nuovo spartito: puoi rallentarla, metterla in loop e suonarci sopra. Gli accordi sono riconosciuti in automatico, battuta per battuta.</p>
      <menu><button id="bk-cancel">Annulla</button><button id="bk-go">Crea base</button></menu>`;
    el.querySelector('#bk-style').value = localStorage.getItem('backingStyle') || 'rock';
    el.querySelector('#bk-cancel').onclick = () => $('tool-dialog').close();
    el.querySelector('#bk-go').onclick = () => {
      const style = el.querySelector('#bk-style').value;
      localStorage.setItem('backingStyle', style);
      const per = isCP ? parseInt(el.querySelector('#bk-bars').value, 10) : 1;
      const list = chords.flatMap((c) => Array(per).fill(c));
      const tex = backingTrackTex({ title: `Base – ${title}`, chords: list, tempo: parseInt(el.querySelector('#bk-tempo').value, 10) || 100, style });
      $('tool-dialog').close();
      if (tex) handleFile({ kind: 'tex', name: `Base – ${title}`, tex });
    };
  });
}

// ------------------------------------------------------------ export
function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
async function exportGP() {
  if (!score || !api) return notice('Apri uno spartito per esportarlo in Guitar Pro.');
  try {
    const bytes = new alphaTab.exporter.Gp7Exporter().export(score, api.settings);
    const base = (score.title || (current && current.name) || 'spartito').replace(/\.[^.]+$/, '').replace(/[\/:]/g, '-');
    const suffix = (transpose ? ` trasp${transpose > 0 ? '+' : ''}${transpose}` : '') + (tuningKey !== 'orig' ? ` ${tuningKey}` : '') + (capo ? ` capo${capo}` : '');
    const saved = await tm.saveFile(`${base}${suffix}.gp`, toBase64(bytes), 'Guitar Pro 7');
    if (saved) notice(`Salvato: ${saved}`);
  } catch (err) {
    console.error(err);
    notice(`Esportazione non riuscita: ${err.message || err}`);
  }
}
$('btn-export').onclick = exportGP;

// ------------------------------------------------------------ similar songs
async function similarSongs() {
  openExplain();
  const lines = [];
  if (score) {
    if (score.title) lines.push(`Titolo: ${score.title}`);
    if (score.artist) lines.push(`Artista: ${score.artist}`);
    if (score.album) lines.push(`Album: ${score.album}`);
    lines.push(`Tempo: ${score.tempo} bpm`);
    lines.push(`Tracce: ${score.tracks.map((t) => t.name).filter(Boolean).join(', ')}`);
    const ch = scoreChords(score);
    if (ch.length) lines.push(`Accordi: ${[...new Set(ch)].slice(0, 16).join(' ')}`);
  } else if (current) {
    lines.push(`File: ${current.name}`);
    if (current.kind === 'chordpro') {
      const t = /\{(?:title|t):\s*([^}]+)\}/i.exec(current.text), a = /\{(?:artist|subtitle|st):\s*([^}]+)\}/i.exec(current.text);
      if (t) lines.push(`Titolo: ${t[1]}`);
      if (a) lines.push(`Artista: ${a[1]}`);
      lines.push(`Accordi: ${[...new Set(chordProChords())].slice(0, 16).join(' ')}`);
    }
  }
  if (songKey) lines.push(`Tonalità stimata: ${songKey.keys[0].nameEN}`);
  $('ai-answer').innerHTML = '<p class="muted">Cerco brani simili…</p>';
  const res = await tm.aiSimilar(lines.join('\n'));
  $('ai-answer').innerHTML = res.error ? `<p style="color:#f77">${esc(res.error)}</p>` : markdown(res.text);
}


// ------------------------------------------------------------ mixer (mute / solo / volume per track)
function applyMixer() {
  if (!api || !score) return;
  score.tracks.forEach((t, i) => {
    const m = mixer[i];
    if (!m) return;
    api.changeTrackMute([t], m.mute);
    api.changeTrackSolo([t], m.solo);
    api.changeTrackVolume([t], m.volume);
  });
}
function renderMixer() {
  const el = $('mixer');
  if (!score) { el.innerHTML = ''; return; }
  const anySolo = mixer.some((m) => m.solo);
  el.innerHTML = `<div class="mixer-head"><b>🎛 Mixer</b><span class="hint">M = muto · S = solo (suona solo quella)</span>
      <button data-mx="reset">Tutti attivi</button></div>` +
    score.tracks.map((t, i) => {
      const m = mixer[i];
      const silent = m.mute || (anySolo && !m.solo);
      return `<div class="mixer-row${silent ? ' silent' : ''}">
        <span class="mx-name" title="${esc(t.name || '')}">${i + 1}. ${esc(t.name || 'Traccia')}</span>
        <button class="toggle${m.mute ? ' on' : ''}" data-mx="mute" data-i="${i}" title="Muto">M</button>
        <button class="toggle${m.solo ? ' on' : ''}" data-mx="solo" data-i="${i}" title="Solo">S</button>
        <input type="range" min="0" max="2" step="0.05" value="${m.volume}" data-mx="vol" data-i="${i}" title="Volume">
      </div>`;
    }).join('');
}
$('mixer').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-mx]');
  if (!b) return;
  if (b.dataset.mx === 'reset') mixer = mixer.map(() => ({ mute: false, solo: false, volume: 1 }));
  else { const m = mixer[+b.dataset.i]; m[b.dataset.mx] = !m[b.dataset.mx]; }
  applyMixer();
  renderMixer();
});
$('mixer').addEventListener('input', (e) => {
  const r = e.target.closest('input[data-mx="vol"]');
  if (!r) return;
  mixer[+r.dataset.i].volume = parseFloat(r.value);
  if (api && score) api.changeTrackVolume([score.tracks[+r.dataset.i]], mixer[+r.dataset.i].volume);
});
$('btn-mixer').onclick = () => {
  const open = $('mixer').classList.toggle('hidden') === false;
  $('btn-mixer').classList.toggle('on', open);
  if (open) renderMixer();
};
window.__tm.mixer = () => mixer;
