'use strict';
// Optional AI explanations: Claude API (user's key, with web search) or Ollama
// (local server or Ollama Cloud, with Ollama web search when a key is set).
const Anthropic = require('@anthropic-ai/sdk');
const PROMPTS = require('../shared/prompts.json');

const MODEL = 'claude-opus-5-5';

const fill = (s, vars = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
const P = (lang) => PROMPTS[lang === 'en' ? 'en' : 'it'];

class AIError extends Error {}

function textOf(content) {
  return content.filter((b) => b.type === 'text').map((b) => b.text).join('');
}

// ------------------------------------------------------------ Claude
async function askClaude(cfg, system, userText) {
  const client = new Anthropic({ apiKey: cfg.apiKey });
  const messages = [{ role: 'user', content: userText }];
  const params = {
    model: MODEL,
    max_tokens: 8000,
    system,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium' },
    tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 4 }],
  };
  let out = '';
  for (let i = 0; i < 4; i++) {
    const res = await client.beta.messages.create({ ...params, messages });
    if (res.stop_reason === 'refusal') return `${out}\n\n${P(cfg.lang).refused}`;
    out = textOf(res.content);
    if (res.stop_reason !== 'pause_turn') return out;
    messages.push({ role: 'assistant', content: res.content });
  }
  return out;
}

// ------------------------------------------------------------ Ollama
const OLLAMA_CLOUD = 'https://ollama.com';
const baseURL = (u) => (u || 'http://localhost:11434').replace(/\/+$/, '');
const authHeaders = (key) => (key ? { Authorization: `Bearer ${key}` } : {});

async function ollamaFetch(cfg, path, body, method = 'POST') {
  const url = baseURL(cfg.ollamaURL);
  let res;
  try {
    res = await fetch(url + path, {
      method,
      headers: { 'content-type': 'application/json', ...authHeaders(cfg.ollamaKey) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(600000),
    });
  } catch {
    throw new AIError(fill(P(cfg.lang).ollamaOffline, { url }));
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json.error || res.statusText;
    if (res.status === 401 || res.status === 403) throw new AIError(P(cfg.lang).badKey);
    if (res.status === 404 && /model/i.test(msg)) throw new AIError(fill(P(cfg.lang).ollamaModelMissing, { model: cfg.ollamaModel }));
    if (res.status === 429) throw new AIError(P(cfg.lang).rateLimit);
    throw new AIError(fill(P(cfg.lang).serviceError, { status: res.status, message: msg }));
  }
  return json;
}

/** Ollama web search (needs an ollama.com API key). Returns '' when unavailable. */
async function ollamaWebSearch(cfg, query) {
  if (!cfg.ollamaKey || !query) return '';
  try {
    const res = await fetch(`${OLLAMA_CLOUD}/api/web_search`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders(cfg.ollamaKey) },
      body: JSON.stringify({ query, max_results: 6 }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) return '';
    const json = await res.json();
    const lines = (json.results || []).map((r) => `- ${r.title || ''} (${r.url}): ${String(r.content || '').replace(/\s+/g, ' ').slice(0, 600)}`);
    return lines.length ? fill(P(cfg.lang).webResults, { results: lines.join('\n') }) : '';
  } catch {
    return '';
  }
}

async function askOllama(cfg, system, userText, searchQuery) {
  if (!cfg.ollamaModel) throw new AIError(P(cfg.lang).noModel);
  const web = await ollamaWebSearch(cfg, searchQuery);
  const json = await ollamaFetch(cfg, '/api/chat', {
    model: cfg.ollamaModel,
    stream: false,
    messages: [
      { role: 'system', content: system + P(cfg.lang).noWeb },
      { role: 'user', content: userText + web },
    ],
  });
  return (json.message && json.message.content) || '';
}

async function ollamaModels(cfg) {
  const json = await ollamaFetch(cfg, '/api/tags', null, 'GET');
  return (json.models || []).map((m) => m.name || m.model).filter(Boolean).sort();
}

// ------------------------------------------------------------ public
function ask(cfg, kind, userText, searchQuery) {
  const system = P(cfg.lang)[kind];
  if (cfg.provider === 'ollama') return askOllama(cfg, system, userText, searchQuery);
  if (!cfg.apiKey) throw new AIError(P(cfg.lang).noKey);
  return askClaude(cfg, system, userText);
}

async function explain(cfg, context, question) {
  const p = P(cfg.lang);
  const text = fill(p.explainUser, { context }) + (question ? fill(p.explainQuestion, { question }) : p.explainDefault);
  const title = /^(?:Titolo|Title): (.+)$/m.exec(context);
  return ask(cfg, 'explain', text, title ? `${title[1]} guitar chords key` : '');
}
async function findScores(cfg, query) {
  return ask(cfg, 'find', fill(P(cfg.lang).findUser, { query }), `${query} guitar pro tab sheet music`);
}
async function similarSongs(cfg, context) {
  const title = /^(?:Titolo|Title): (.+)$/m.exec(context), artist = /^(?:Artista|Artist): (.+)$/m.exec(context);
  const q = [title && title[1], artist && artist[1]].filter(Boolean).join(' ');
  return ask(cfg, 'similar', fill(P(cfg.lang).similarUser, { context }), q ? `${q} genre style similar songs` : '');
}

function friendlyError(err, lang) {
  const p = P(lang);
  if (err instanceof AIError) return err.message;
  if (err instanceof Anthropic.AuthenticationError) return p.badKey;
  if (err instanceof Anthropic.RateLimitError) return p.rateLimit;
  if (err instanceof Anthropic.APIConnectionError) return p.offline;
  if (err instanceof Anthropic.APIError) return fill(p.serviceError, { status: err.status, message: err.message });
  return String(err && err.message ? err.message : err);
}

module.exports = { explain, findScores, similarSongs, ollamaModels, friendlyError };
