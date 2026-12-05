'use strict';
const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');

const file = () => path.join(app.getPath('userData'), 'settings.json');

function load() {
  try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return {}; }
}
function save(s) {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(s, null, 2));
}
function getApiKey() {
  const s = load();
  if (s.apiKeyEnc && safeStorage.isEncryptionAvailable()) {
    try { return safeStorage.decryptString(Buffer.from(s.apiKeyEnc, 'base64')); } catch { /* ignore */ }
  }
  return process.env.ANTHROPIC_API_KEY || '';
}
function setApiKey(key) {
  const s = load();
  if (!key) delete s.apiKeyEnc;
  else if (safeStorage.isEncryptionAvailable()) s.apiKeyEnc = safeStorage.encryptString(key).toString('base64');
  else throw new Error('Il sistema non permette di salvare la chiave in modo cifrato.');
  save(s);
}
function enc(v) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Encryption not available.');
  return safeStorage.encryptString(v).toString('base64');
}
function dec(v) {
  try { return v && safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(v, 'base64')) : ''; } catch { return ''; }
}
function getSettings() {
  const s = load();
  return {
    lang: s.lang || (app.getLocale().startsWith('it') ? 'it' : 'en'),
    provider: s.provider || 'claude',
    ollamaURL: s.ollamaURL || 'http://localhost:11434',
    ollamaModel: s.ollamaModel || '',
    hasApiKey: Boolean(getApiKey()),
    hasOllamaKey: Boolean(dec(s.ollamaKeyEnc) || process.env.OLLAMA_API_KEY),
    iCloud: false,
    iCloudAvailable: false,
  };
}
function setSettings(o) {
  const s = load();
  for (const k of ['lang', 'provider', 'ollamaURL', 'ollamaModel']) if (typeof o[k] === 'string') s[k] = o[k].trim();
  if (typeof o.ollamaKey === 'string') { if (o.ollamaKey.trim()) s.ollamaKeyEnc = enc(o.ollamaKey.trim()); else delete s.ollamaKeyEnc; }
  save(s);
  if (typeof o.apiKey === 'string') setApiKey(o.apiKey.trim());
}
/** Everything the AI module needs. */
function aiConfig() {
  const st = getSettings(), s = load();
  return { ...st, apiKey: getApiKey(), ollamaKey: dec(s.ollamaKeyEnc) || process.env.OLLAMA_API_KEY || '' };
}
function addRecent(p) {
  const s = load();
  s.recent = [p, ...(s.recent || []).filter((x) => x !== p)].slice(0, 10);
  save(s);
  return s.recent;
}
function getRecent() { return (load().recent || []).filter((p) => fs.existsSync(p)); }

module.exports = { getApiKey, setApiKey, getSettings, setSettings, aiConfig, addRecent, getRecent };
