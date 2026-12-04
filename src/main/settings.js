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
function addRecent(p) {
  const s = load();
  s.recent = [p, ...(s.recent || []).filter((x) => x !== p)].slice(0, 10);
  save(s);
  return s.recent;
}
function getRecent() { return (load().recent || []).filter((p) => fs.existsSync(p)); }

module.exports = { getApiKey, setApiKey, addRecent, getRecent };
