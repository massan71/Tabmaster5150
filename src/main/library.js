'use strict';
// Personal library: files, favourites and setlists, stored as JSON in userData.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const file = () => path.join(app.getPath('userData'), 'library.json');
let cache = null;

function load() {
  if (cache) return cache;
  try { cache = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { cache = {}; }
  cache.items = cache.items || [];
  cache.setlists = cache.setlists || [];
  return cache;
}
function save() {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(cache, null, 2));
}
function snapshot() {
  const lib = load();
  return {
    items: lib.items.map((i) => ({ ...i, missing: !fs.existsSync(i.path) })),
    setlists: lib.setlists,
  };
}
function add(p, meta = {}) {
  const lib = load();
  let item = lib.items.find((i) => i.path === p);
  if (!item) {
    item = { path: p, title: path.basename(p, path.extname(p)), artist: '', favorite: false, addedAt: Date.now() };
    lib.items.push(item);
  }
  Object.assign(item, Object.fromEntries(Object.entries(meta).filter(([, v]) => v)));
  save();
  return item;
}
function touch(p) { const item = add(p); item.lastOpened = Date.now(); save(); }
function scanFolder(dir, exts) {
  const found = [];
  const walk = (d, depth) => {
    if (depth > 6 || found.length > 5000) return;
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full, depth + 1);
      else if (exts.includes(path.extname(e.name).toLowerCase())) found.push(full);
    }
  };
  walk(dir, 0);
  found.forEach((p) => add(p));
  return found.length;
}
function toggleFavorite(p) { const item = add(p); item.favorite = !item.favorite; save(); return item.favorite; }
function remove(p) {
  const lib = load();
  lib.items = lib.items.filter((i) => i.path !== p);
  lib.setlists.forEach((s) => (s.items = s.items.filter((x) => x !== p)));
  save();
}
function createSetlist(name) {
  const lib = load();
  if (!lib.setlists.find((s) => s.name === name)) lib.setlists.push({ name, items: [] });
  save();
}
function deleteSetlist(name) { const lib = load(); lib.setlists = lib.setlists.filter((s) => s.name !== name); save(); }
function addToSetlist(name, p) {
  createSetlist(name);
  add(p);
  const s = load().setlists.find((x) => x.name === name);
  if (!s.items.includes(p)) s.items.push(p);
  save();
}
function removeFromSetlist(name, p) { const s = load().setlists.find((x) => x.name === name); if (s) s.items = s.items.filter((x) => x !== p); save(); }
function moveInSetlist(name, p, dir) {
  const s = load().setlists.find((x) => x.name === name);
  if (!s) return;
  const i = s.items.indexOf(p), j = i + dir;
  if (i < 0 || j < 0 || j >= s.items.length) return;
  [s.items[i], s.items[j]] = [s.items[j], s.items[i]];
  save();
}

module.exports = { snapshot, add, touch, scanFolder, toggleFavorite, remove, createSetlist, deleteSetlist, addToSetlist, removeFromSetlist, moveInSetlist };
