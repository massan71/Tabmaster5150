// Interface language. Source strings are Italian; when the user picks English,
// t() and the DOM translator swap them with i18n-en.json.
const norm = (s) => s.replace(/\s+/g, ' ').trim();
let EN = {};
let PATTERNS = [];
export let lang = localStorage.getItem('lang') || ((navigator.language || 'it').startsWith('it') ? 'it' : 'en');

try {
  const res = await fetch(new URL('./i18n-en.json', import.meta.url));
  const json = await res.json();
  for (const [k, v] of Object.entries(json.strings)) EN[norm(k)] = v;
  PATTERNS = json.patterns.map(([re, out]) => [new RegExp(`^${re}$`), out]);
} catch (e) {
  console.error('i18n', e);
}

export function setLang(l) { lang = l; localStorage.setItem('lang', l); }

/** Translates an Italian string; {name} placeholders are filled from vars. */
export function t(it, vars = {}) {
  let s = it;
  if (lang === 'en') {
    const key = norm(it);
    if (EN[key] !== undefined) s = EN[key];
    else for (const [re, out] of PATTERNS) { const m = key.match(re); if (m) { s = out.replace(/\$(\d)/g, (_, i) => tr(m[+i])); break; } }
  }
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}
// translate a captured fragment if it is a known string, else keep it
const tr = (x) => (x !== undefined && EN[norm(x)] !== undefined ? EN[norm(x)] : x ?? '');

const SKIP = '#at, #text-view, #chordpro-view, #ai-answer, #doc-title, #st-title, .lib-item .t, .mx-name, svg, code, pre, #recent';
const ATTRS = ['title', 'placeholder', 'aria-label'];

function translateText(node) {
  const raw = node.nodeValue;
  if (!raw || !/[a-zà-ù]/i.test(raw)) return;
  const out = t(raw);
  if (out !== raw && norm(out) !== norm(raw)) {
    const lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0];
    node.nodeValue = lead + out + trail;
  }
}
function translateEl(el) {
  for (const a of ATTRS) {
    const v = el.getAttribute && el.getAttribute(a);
    if (v) { const o = t(v); if (o !== v) el.setAttribute(a, o); }
  }
}
export function translateDOM(root) {
  if (lang !== 'en' || !root) return;
  if (root.nodeType === 3) {
    if (!root.parentElement || !root.parentElement.closest(SKIP)) translateText(root);
    return;
  }
  if (root.nodeType !== 1 || root.closest(SKIP)) return;
  translateEl(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === 3) translateText(n); else translateEl(n);
  }
}

/** Translates the page now and every node added later. */
export function startTranslator() {
  if (lang !== 'en') return;
  document.documentElement.lang = 'en';
  translateDOM(document.body);
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'childList') m.addedNodes.forEach(translateDOM);
      else if (m.type === 'attributes') translateEl(m.target);
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ATTRS });
}
