'use strict';
const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, shell, session } = require('electron');
const fs = require('fs');
const path = require('path');
const { analyse, ALL_SUPPORTED } = require('./detect');
const settings = require('./settings');
const ai = require('./ai');
const library = require('./library');

const ROOT = path.join(__dirname, '..', '..');
const RENDERER = path.join(ROOT, 'src', 'renderer');
const ALPHATAB = path.join(ROOT, 'node_modules', '@coderline', 'alphatab', 'dist');
const SOUNDFONT = path.join(ROOT, 'node_modules', 'generaluser');
const ORIGIN = 'app://tabmaster';

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff': 'font/woff',
  '.woff2': 'font/woff2', '.otf': 'font/otf', '.eot': 'application/vnd.ms-fontobject',
  '.sf2': 'application/octet-stream', '.sf3': 'application/octet-stream', '.pdf': 'application/pdf',
};

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

let mainWindow = null;
let searchWindow = null;
let pendingOpen = [];
const docs = new Map(); // id -> {path, mime}
let docCounter = 0;

function safeJoin(base, rel) {
  const p = path.normalize(path.join(base, rel));
  return p.startsWith(base) ? p : null;
}

function registerProtocol() {
  protocol.handle('app', async (req) => {
    const url = new URL(req.url);
    let file = null;
    let mime = null;
    const p = decodeURIComponent(url.pathname);
    if (p.startsWith('/vendor/alphatab/')) file = safeJoin(ALPHATAB, p.slice('/vendor/alphatab/'.length));
    else if (p.startsWith('/vendor/soundfont/')) file = safeJoin(SOUNDFONT, p.slice('/vendor/soundfont/'.length));
    else if (p.startsWith('/doc/')) {
      const d = docs.get(p.slice(5));
      if (d) { file = d.path; mime = d.mime; }
    } else file = safeJoin(RENDERER, p === '/' ? 'index.html' : p.slice(1));
    if (!file || !fs.existsSync(file)) return new Response('Not found', { status: 404 });
    const data = await fs.promises.readFile(file);
    return new Response(data, { headers: { 'content-type': mime || MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' } });
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 800,
    minHeight: 500,
    title: 'TabMaster5150',
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#1d1f24',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: false,
      plugins: true, // built-in PDF viewer
    },
  });
  mainWindow.loadURL(ORIGIN + '/index.html');
  mainWindow.webContents.on('did-finish-load', () => {
    const queued = pendingOpen;
    pendingOpen = [];
    queued.forEach(openPath);
  });
  // Links clicked inside the app open in the system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.on('closed', () => (mainWindow = null));
}

async function openPath(filePath) {
  if (!mainWindow || mainWindow.webContents.isLoading()) {
    pendingOpen.push(filePath);
    if (!mainWindow && app.isReady()) createWindow();
    return;
  }
  try {
    const buf = await fs.promises.readFile(filePath);
    const info = analyse(filePath, buf);
    const payload = { ...info, name: path.basename(filePath), path: filePath };
    if (info.kind === 'score') payload.bytes = buf;
    if (info.kind === 'pdf' || info.kind === 'image') {
      const id = String(++docCounter);
      docs.set(id, { path: filePath, mime: info.kind === 'pdf' ? 'application/pdf' : info.mime });
      payload.url = `${ORIGIN}/doc/${id}`;
    }
    settings.addRecent(filePath);
    library.touch(filePath);
    payload.favorite = library.snapshot().items.find((i) => i.path === filePath)?.favorite || false;
    app.addRecentDocument(filePath);
    buildMenu();
    mainWindow.webContents.send('file-opened', payload);
    mainWindow.setRepresentedFilename(filePath);
    mainWindow.setTitle(path.basename(filePath) + ' — TabMaster5150');
  } catch (err) {
    mainWindow.webContents.send('file-opened', { kind: 'error', name: path.basename(filePath), message: err.message });
  }
}

async function showOpenDialog() {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Apri spartito o tablatura',
    properties: ['openFile'],
    filters: [
      { name: 'Tutti i formati supportati', extensions: ALL_SUPPORTED.map((e) => e.slice(1)) },
      { name: 'Guitar Pro', extensions: ['gp3', 'gp4', 'gp5', 'gpx', 'gp'] },
      { name: 'MusicXML', extensions: ['xml', 'musicxml', 'mxl'] },
      { name: 'MIDI', extensions: ['mid', 'midi', 'kar'] },
      { name: 'Tab di testo / ChordPro', extensions: ['txt', 'tab', 'cho', 'chopro', 'chordpro', 'crd'] },
      { name: 'PDF e immagini', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp'] },
      { name: 'Tutti i file', extensions: ['*'] },
    ],
  });
  if (!res.canceled && res.filePaths[0]) openPath(res.filePaths[0]);
}

// ------------------------------------------------------------------ search
const SEARCH_DIR = () => path.join(app.getPath('downloads'), 'TabMaster5150');

function openSearchWindow(query) {
  if (searchWindow) {
    searchWindow.focus();
    if (query) searchWindow.webContents.send('search-query', query);
    return;
  }
  searchWindow = new BrowserWindow({
    width: 1200,
    height: 850,
    title: 'Cerca spartiti online',
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#1d1f24',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false, webviewTag: true },
  });
  searchWindow.loadURL(ORIGIN + '/search.html' + (query ? '?q=' + encodeURIComponent(query) : ''));
  searchWindow.on('closed', () => (searchWindow = null));
}

function setupDownloads() {
  const ses = session.fromPartition('persist:search');
  ses.on('will-download', (_e, item) => {
    const dir = SEARCH_DIR();
    fs.mkdirSync(dir, { recursive: true });
    let target = path.join(dir, item.getFilename());
    const ext = path.extname(target);
    for (let i = 2; fs.existsSync(target); i++) target = path.join(dir, `${path.basename(item.getFilename(), ext)} (${i})${ext}`);
    item.setSavePath(target);
    const notify = (msg) => searchWindow && searchWindow.webContents.send('download-status', msg);
    notify({ state: 'started', name: path.basename(target) });
    item.once('done', (_ev, state) => {
      if (state !== 'completed') return notify({ state: 'failed', name: path.basename(target) });
      notify({ state: 'completed', name: path.basename(target), path: target });
      if (ALL_SUPPORTED.includes(path.extname(target).toLowerCase())) {
        if (!mainWindow) createWindow();
        openPath(target);
        mainWindow.focus();
      }
    });
  });
}

// ------------------------------------------------------------------ menu
function buildMenu() {
  const recent = settings.getRecent();
  const template = [
    { role: 'appMenu', submenu: [
      { role: 'about', label: 'Informazioni su TabMaster5150' },
      { type: 'separator' },
      { label: 'Impostazioni…', accelerator: 'Cmd+,', click: () => mainWindow && mainWindow.webContents.send('menu', 'settings') },
      { type: 'separator' },
      { role: 'hide', label: 'Nascondi TabMaster5150' }, { role: 'hideOthers', label: 'Nascondi altre' }, { role: 'unhide', label: 'Mostra tutte' },
      { type: 'separator' },
      { role: 'quit', label: 'Esci da TabMaster5150' },
    ] },
    { label: 'File', submenu: [
      { label: 'Apri…', accelerator: 'CmdOrCtrl+O', click: showOpenDialog },
      { label: 'Apri recenti', submenu: recent.length ? recent.map((p) => ({ label: path.basename(p), click: () => openPath(p) })) : [{ label: 'Nessun file', enabled: false }] },
      { type: 'separator' },
      { label: 'Cerca spartiti online…', accelerator: 'CmdOrCtrl+Shift+F', click: () => openSearchWindow() },
      { label: 'Apri cartella download di TabMaster5150', click: () => { fs.mkdirSync(SEARCH_DIR(), { recursive: true }); shell.openPath(SEARCH_DIR()); } },
      { type: 'separator' },
      { label: 'Esporta Guitar Pro…', accelerator: 'CmdOrCtrl+Shift+E', click: () => mainWindow && mainWindow.webContents.send('menu', 'export-gp') },
      { label: 'Esporta PDF / Stampa…', accelerator: 'CmdOrCtrl+P', click: () => mainWindow && mainWindow.webContents.send('menu', 'print') },
      { role: 'close', label: 'Chiudi finestra' },
    ] },
    { role: 'editMenu', label: 'Modifica' },
    { label: 'Riproduzione', submenu: [
      { label: 'Play / Pausa', accelerator: 'Space', registerAccelerator: false, click: () => mainWindow && mainWindow.webContents.send('menu', 'playpause') },
      { label: 'Stop', accelerator: 'CmdOrCtrl+.', click: () => mainWindow && mainWindow.webContents.send('menu', 'stop') },
      { label: 'Metronomo', click: () => mainWindow && mainWindow.webContents.send('menu', 'metronome') },
      { label: 'Ripeti (loop)', click: () => mainWindow && mainWindow.webContents.send('menu', 'loop') },
      { label: 'Allenatore di velocità…', click: () => mainWindow && mainWindow.webContents.send('menu', 'speedtrainer') },
      { label: 'Mixer tracce (muto / solo / volume)', accelerator: 'CmdOrCtrl+Alt+M', click: () => mainWindow && mainWindow.webContents.send('menu', 'mixer') },
      { label: 'Base di accompagnamento', accelerator: 'CmdOrCtrl+B', click: () => mainWindow && mainWindow.webContents.send('menu', 'backing') },
    ] },
    { label: 'Strumenti', submenu: [
      { label: 'Accordatore', accelerator: 'CmdOrCtrl+T', click: () => mainWindow && mainWindow.webContents.send('menu', 'tuner') },
      { label: 'Allenamento orecchio…', click: () => mainWindow && mainWindow.webContents.send('menu', 'eartraining') },
      { label: 'Quiz sul manico…', click: () => mainWindow && mainWindow.webContents.send('menu', 'fretquiz') },
      { label: 'Diario di pratica', accelerator: 'CmdOrCtrl+D', click: () => mainWindow && mainWindow.webContents.send('menu', 'diary') },
    ] },
    { label: 'Vista', submenu: [
      { label: 'Ingrandisci spartito', accelerator: 'CmdOrCtrl+=', click: () => mainWindow && mainWindow.webContents.send('menu', 'zoomin') },
      { label: 'Riduci spartito', accelerator: 'CmdOrCtrl+-', click: () => mainWindow && mainWindow.webContents.send('menu', 'zoomout') },
      { label: 'Libreria', accelerator: 'CmdOrCtrl+L', click: () => mainWindow && mainWindow.webContents.send('menu', 'library') },
      { label: 'Modalità palco', accelerator: 'CmdOrCtrl+Shift+P', click: () => mainWindow && mainWindow.webContents.send('menu', 'stage') },
      { label: 'Pannello Spiega', accelerator: 'CmdOrCtrl+E', click: () => mainWindow && mainWindow.webContents.send('menu', 'explain') },
      { type: 'separator' },
      { role: 'togglefullscreen', label: 'Schermo intero' },
      { role: 'toggleDevTools', label: 'Strumenti sviluppatore' },
    ] },
    { role: 'windowMenu', label: 'Finestra' },
  ];
  if (settings.getSettings().lang === 'en') {
    const EN = require('../renderer/i18n-en.json').strings;
    const walk = (items) => items.forEach((i) => { if (i.label && EN[i.label]) i.label = EN[i.label]; if (Array.isArray(i.submenu)) walk(i.submenu); });
    walk(template);
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ------------------------------------------------------------------ ipc
ipcMain.handle('open-dialog', () => showOpenDialog());
ipcMain.handle('open-path', (_e, p) => openPath(p));
ipcMain.handle('open-search', (_e, q) => openSearchWindow(q));
ipcMain.handle('open-external', (_e, url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); });
ipcMain.handle('recent', () => settings.getRecent());
ipcMain.handle('has-api-key', () => Boolean(settings.getApiKey()));
ipcMain.handle('set-api-key', (_e, key) => { settings.setApiKey((key || '').trim()); return true; });
const aiCall = async (fn) => {
  const cfg = settings.aiConfig();
  try { return { text: await fn(cfg) }; } catch (err) { return { error: ai.friendlyError(err, cfg.lang) }; }
};
ipcMain.handle('ai-explain', (_e, { context, question }) => aiCall((cfg) => ai.explain(cfg, context, question)));
ipcMain.handle('ai-find', (_e, query) => aiCall((cfg) => ai.findScores(cfg, query)));
ipcMain.handle('ai-similar', (_e, context) => aiCall((cfg) => ai.similarSongs(cfg, context)));
ipcMain.handle('get-settings', () => settings.getSettings());
ipcMain.handle('set-settings', (_e, o) => {
  const before = settings.getSettings().lang;
  try { settings.setSettings(o || {}); } catch (err) { return { error: err.message }; }
  if (settings.getSettings().lang !== before) buildMenu();
  return { ok: true };
});
ipcMain.handle('ollama-models', async (_e, url, key) => {
  const cfg = settings.aiConfig();
  if (url) cfg.ollamaURL = url;
  if (key) cfg.ollamaKey = key;
  try { return { models: await ai.ollamaModels(cfg) }; } catch (err) { return { error: ai.friendlyError(err, cfg.lang) }; }
});
const PRACTICE = () => path.join(app.getPath('userData'), 'practice.json');
function practiceLog() { try { return JSON.parse(fs.readFileSync(PRACTICE(), 'utf8')); } catch { return []; } }
ipcMain.handle('practice-log', () => practiceLog());
ipcMain.handle('save-practice', (_e, entry) => {
  const all = practiceLog();
  const i = entry && entry.id ? all.findIndex((x) => x.id === entry.id) : -1;
  if (i >= 0) all[i] = entry; else all.push(entry);
  fs.writeFileSync(PRACTICE(), JSON.stringify(all, null, 1));
});
ipcMain.handle('save-file', async (_e, name, b64, kind) => {
  const ext = path.extname(name).slice(1);
  const r = await dialog.showSaveDialog(mainWindow, { defaultPath: name, filters: [{ name: kind || ext, extensions: [ext] }] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, Buffer.from(b64, 'base64'));
  return r.filePath;
});
ipcMain.handle('lib-get', () => library.snapshot());
ipcMain.handle('lib-add-folder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, { title: 'Aggiungi cartella alla libreria', properties: ['openDirectory'] });
  if (res.canceled || !res.filePaths[0]) return 0;
  return library.scanFolder(res.filePaths[0], ALL_SUPPORTED);
});
ipcMain.handle('lib-meta', (_e, p, meta) => library.add(p, meta));
ipcMain.handle('lib-fav', (_e, p) => library.toggleFavorite(p));
ipcMain.handle('lib-remove', (_e, p) => library.remove(p));
ipcMain.handle('setlist-create', (_e, name) => library.createSetlist(name));
ipcMain.handle('setlist-delete', (_e, name) => library.deleteSetlist(name));
ipcMain.handle('setlist-add', (_e, name, p) => library.addToSetlist(name, p));
ipcMain.handle('setlist-remove', (_e, name, p) => library.removeFromSetlist(name, p));
ipcMain.handle('setlist-move', (_e, name, p, dir) => library.moveInSetlist(name, p, dir));
ipcMain.handle('fullscreen', (_e, on) => mainWindow && mainWindow.setFullScreen(Boolean(on)));
ipcMain.handle('mic-access', async () => {
  if (process.platform !== 'darwin') return true;
  const { systemPreferences } = require('electron');
  if (systemPreferences.getMediaAccessStatus('microphone') === 'granted') return true;
  return systemPreferences.askForMediaAccess('microphone');
});
ipcMain.handle('print', () => mainWindow && mainWindow.webContents.print({ printBackground: false }));

// ------------------------------------------------------------------ app lifecycle
app.on('open-file', (e, p) => { e.preventDefault(); openPath(p); });

const DISCLAIMER_IT = 'TabMaster5150 è un tributo a Eddie Van Halen. Non è affiliato, sponsorizzato o approvato da Fender, EVH o dagli eredi di Eddie Van Halen. Tutti i marchi appartengono ai rispettivi proprietari.';

app.whenReady().then(() => {
  app.setAboutPanelOptions({
    applicationName: 'TabMaster5150',
    applicationVersion: app.getVersion(),
    credits: ['Lettore di tablature e spartiti per chitarra.', 'Rendering e riproduzione: alphaTab (MPL-2.0), font Bravura (OFL), suoni Sonivox.', 'Software libero con licenza GPL-3.0.', '', DISCLAIMER_IT]
      .map((l) => (settings.getSettings().lang === 'en' ? require('../renderer/i18n-en.json').strings[l] || l : l)).join('\n'),
  });
  if (process.platform === 'darwin' && app.dock && !app.isPackaged) app.dock.setIcon(path.join(ROOT, 'build', 'icon.png'));
  registerProtocol();
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb, details) => {
    cb(permission === 'media' && (!details.mediaTypes || details.mediaTypes.every((t) => t === 'audio')) || permission === 'fullscreen');
  });
  setupDownloads();
  buildMenu();
  createWindow();
  const arg = process.argv.slice(app.isPackaged ? 1 : 2).find((a) => !a.startsWith('-') && fs.existsSync(a) && fs.statSync(a).isFile());
  if (arg) openPath(path.resolve(arg));
  app.on('activate', () => { if (!mainWindow) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// Developer smoke test: TM_SMOKE=/path/file TM_SHOT=/out.png electron .
if (process.env.TM_SMOKE) {
  app.whenReady().then(() => setTimeout(async () => {
    await openPath(process.env.TM_SMOKE);
    if (process.env.TM_SEARCH) openSearchWindow(process.env.TM_SEARCH);
    setTimeout(async () => {
      const win = process.env.TM_SEARCH ? searchWindow : mainWindow;
      if (process.env.TM_JS) {
        try { console.log('JS:', JSON.stringify(await win.webContents.executeJavaScript(process.env.TM_JS))); } catch (e) { console.log('JSERR', e.message); }
      }
      const img = await win.webContents.capturePage();
      fs.writeFileSync(process.env.TM_SHOT || '/tmp/shot.png', img.toPNG());
      app.exit(0);
    }, parseInt(process.env.TM_WAIT || '6000', 10));
  }, 1500));
}
