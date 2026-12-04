// Search window: a small browser with presets for score/tab sites.
const tm = window.tabmaster;
const $ = (id) => document.getElementById(id);
const web = $('web');

// {q} is replaced by the encoded query
const SITES = [
  { name: 'Songsterr', desc: 'tab interattive', url: 'https://www.songsterr.com/?pattern={q}' },
  { name: 'Ultimate Guitar', desc: 'tab, accordi, Guitar Pro', url: 'https://www.ultimate-guitar.com/search.php?search_type=title&value={q}' },
  { name: 'MuseScore', desc: 'spartiti, MusicXML', url: 'https://musescore.com/sheetmusic?text={q}' },
  { name: 'IMSLP', desc: 'classica, pubblico dominio', url: 'https://imslp.org/index.php?title=Special:Search&search={q}' },
  { name: 'Guitar Pro (web)', desc: 'file .gp/.gp5', url: 'https://duckduckgo.com/?q={q}+guitar+pro+tab+gp5+OR+gpx+OR+gp' },
  { name: 'PDF spartiti', desc: 'spartiti PDF', url: 'https://duckduckgo.com/?q={q}+spartito+OR+sheet+music+filetype%3Apdf' },
  { name: 'MIDI', desc: 'file MIDI', url: 'https://duckduckgo.com/?q={q}+midi+file+download' },
  { name: 'Accordi', desc: 'accordi e testo', url: 'https://duckduckgo.com/?q={q}+accordi+chitarra' },
];
let site = parseInt(localStorage.getItem('site') || '0', 10);

function renderSites() {
  $('sites').innerHTML = '';
  SITES.forEach((s, i) => {
    const b = document.createElement('button');
    b.textContent = s.name;
    b.title = s.desc;
    b.className = i === site ? 'on' : '';
    b.onclick = () => { site = i; localStorage.setItem('site', i); renderSites(); go(); };
    $('sites').append(b);
  });
}
function go() {
  const q = $('q').value.trim();
  if (!q) return;
  web.src = SITES[site].url.replace('{q}', encodeURIComponent(q).replace(/%2B/g, '+'));
}
$('search-form').onsubmit = (e) => { e.preventDefault(); go(); };
$('back').onclick = () => web.canGoBack() && web.goBack();
$('fwd').onclick = () => web.canGoForward() && web.goForward();
$('reload').onclick = () => web.reload();
$('external').onclick = () => { const u = web.getURL(); if (/^https?:/.test(u)) tm.openExternal(u); };
web.addEventListener('did-navigate', (e) => ($('status').textContent = e.url));
web.addEventListener('did-fail-load', (e) => { if (e.errorCode !== -3) $('status').textContent = 'Errore di caricamento: ' + e.errorDescription; });

tm.onDownload((s) => {
  const msg = { started: `Scarico ${s.name}…`, completed: `Scaricato ${s.name}: aperto in TabMaster5150 se il formato è supportato.`, failed: `Download non riuscito: ${s.name}` };
  $('status').textContent = msg[s.state] || '';
});
tm.onSearchQuery((q) => { $('q').value = q; go(); });

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function markdown(md) {
  let h = esc(md);
  h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="#" data-url="$2">$1</a>');
  h = h.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/^\s*[-*] (.*)$/gm, '• $1');
  return h.split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
}
$('btn-ai-find').onclick = async () => {
  const q = $('q').value.trim();
  if (!q) { $('q').focus(); return; }
  $('ai-results').classList.remove('hidden');
  $('ai-body').innerHTML = '<p class="muted">Cerco sul web con l\'AI…</p>';
  const res = await tm.aiFind(q);
  $('ai-body').innerHTML = res.error ? `<p style="color:#f77">${esc(res.error)}</p>` : markdown(res.text);
};
$('close-ai').onclick = () => $('ai-results').classList.add('hidden');
$('ai-body').addEventListener('click', (e) => {
  const a = e.target.closest('a[data-url]');
  if (a) { e.preventDefault(); web.src = a.dataset.url; }
});

renderSites();
const q0 = new URLSearchParams(location.search).get('q');
if (q0) { $('q').value = q0; go(); }
