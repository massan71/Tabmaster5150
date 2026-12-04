import * as alphaTab from '/vendor/alphatab/alphaTab.mjs';
import * as theory from './theory.js';
import { renderChordPro, chordSymbolToPitches } from './chordpro.js';

const $ = (id) => document.getElementById(id);
const tm = window.tabmaster;

// ------------------------------------------------------------ state
let api = null;
let current = null;      // payload of the open file
let score = null;
let songKey = null;      // best detected key of the song
let selection = null;    // {notes:[...], beats:[...], label}
let notation = localStorage.getItem('notation') || 'both';

// ------------------------------------------------------------ helpers
function showView(id) {
  for (const v of document.querySelectorAll('.view')) v.classList.toggle('hidden', v.id !== id);
  document.querySelectorAll('.score-only').forEach((g) => g.classList.toggle('hidden', id !== 'score-view'));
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
  if (notation === 'it') return it;
  if (notation === 'en') return en;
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
    core: { fontDirectory: '/vendor/alphatab/font/', engine: 'svg' },
    display: { layoutMode: alphaTab.LayoutMode.Page, staveProfile: alphaTab.StaveProfile.Default, scale: 1 },
    player: {
      playerMode: alphaTab.PlayerMode.EnabledAutomatic,
      soundFont: '/vendor/alphatab/soundfont/sonivox.sf2',
      scrollElement: $('at-viewport'),
      enableUserInteraction: true,
    },
  });
  api.scoreLoaded.on((s) => {
    score = s;
    fillTracks(s);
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
  api.playerReady.on(() => { $('btn-play').disabled = false; setLoading(false); });
  api.playerStateChanged.on((e) => { $('btn-play').textContent = e.state === 1 ? '⏸' : '▶'; });
  api.playerPositionChanged.on((e) => { $('time').textContent = `${fmtTime(e.currentTime)} / ${fmtTime(e.endTime)}`; });
  api.beatMouseDown.on((beat) => selectRange(beat, beat));
  api.playbackRangeHighlightChanged.on((e) => { if (e.startBeat && e.endBeat) selectRange(e.startBeat, e.endBeat); });
  return api;
}

function fillTracks(s) {
  const sel = $('track-select');
  sel.innerHTML = '';
  s.tracks.forEach((t, i) => sel.add(new Option(`${i + 1}. ${t.name || 'Traccia'}`, String(i))));
  if (s.tracks.length > 1) sel.add(new Option('Tutte le tracce', 'all'));
  sel.value = '0';
}

// ------------------------------------------------------------ open files
tm.onFile((p) => handleFile(p));

function handleFile(p) {
  current = p;
  score = null; songKey = null; selection = null;
  notice(null);
  $('doc-title').textContent = p.name || 'TabMaster5150';
  $('btn-text').classList.add('hidden');
  $('btn-text').classList.remove('on');
  $('btn-play').disabled = true;
  if (api) api.stop();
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
  const label = (sym) => {
    if (!sym) return '';
    const it = sym.replace(/([A-G])([#b]?)/g, (_, l, a) => theory.toItalian(l + a)).replace('maj7', '7+');
    return notation === 'it' ? it : notation === 'en' ? sym : sym;
  };
  $('chordpro-view').innerHTML = renderChordPro(current.text, label);
  showView('chordpro-view');
  songKey = analyseChordSheet(current.text);
  renderExplain();
}
$('chordpro-view').addEventListener('click', (e) => {
  const c = e.target.closest('.cp-chord');
  if (!c || !c.dataset.chord) return;
  const pitches = chordSymbolToPitches(c.dataset.chord);
  if (!pitches) return;
  selection = { notes: pitches.map((p) => ({ pitch: p, duration: 1 })), beats: [pitches], label: `Accordo ${c.dataset.chord}` };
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
    const p = chordSymbolToPitches(m[1]);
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
    beats.push({ t, ps });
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
      html += `<br><span class="muted">${['tonica', '2ª minore', '2ª', '3ª minore', '3ª maggiore', '4ª', '4ª aumentata', '5ª', '6ª minore', '6ª', '7ª minore', '7ª maggiore'][rel]} della tonalità</span>`;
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
  if (on) { $('text-view').textContent = current.text; showView('text-view'); $('btn-text').classList.remove('hidden'); document.querySelectorAll('.score-only').forEach((g) => g.classList.remove('hidden')); }
  else showView('score-view');
};
$('btn-explain').onclick = toggleExplain;
$('notation').onchange = () => {
  notation = $('notation').value;
  localStorage.setItem('notation', notation);
  if (current && current.kind === 'chordpro') renderChordProView(); else renderExplain();
};

// ------------------------------------------------------------ settings
async function openSettings() {
  $('api-key').value = '';
  $('key-status').textContent = (await tm.hasApiKey()) ? 'Una chiave è già salvata.' : 'Nessuna chiave salvata.';
  $('settings').showModal();
}
$('btn-settings').onclick = openSettings;
$('settings').addEventListener('close', async () => {
  const v = $('settings').returnValue;
  if (v === 'save' && $('api-key').value.trim()) await tm.setApiKey($('api-key').value.trim());
  if (v === 'clear') await tm.setApiKey('');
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
  }
});
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement.tagName) && api && !$('btn-play').disabled) {
    e.preventDefault();
    api.playPause();
  }
});

// ------------------------------------------------------------ drag & drop
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('drop-overlay').classList.remove('hidden'); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop-overlay').classList.add('hidden'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('drop-overlay').classList.add('hidden');
  const f = e.dataTransfer.files[0];
  if (f) tm.openFile(f);
});

window.__tm = { selectRange: (a, b) => selectRange(a, b), get api() { return api; }, get score() { return score; } };

// ------------------------------------------------------------ start
(async () => {
  const recent = await tm.recent();
  if (recent.length) {
    $('recent').innerHTML = '<b>Recenti</b>' + recent.map((p) => `<a href="#" data-path="${esc(p)}">${esc(p.split('/').pop())}</a>`).join('');
    $('recent').onclick = (e) => { const a = e.target.closest('a[data-path]'); if (a) { e.preventDefault(); tm.openPath(a.dataset.path); } };
  }
  showView('welcome');
})();
