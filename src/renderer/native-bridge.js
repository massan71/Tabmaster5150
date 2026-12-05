// Bridge used only by the native macOS (Swift) app: implements the same
// window.tabmaster API that Electron's preload provides, on top of
// WKScriptMessageHandlerWithReply ("tm") and the app:// scheme.
(() => {
  window.TM_NATIVE = true;
  const call = (cmd, ...args) => window.webkit.messageHandlers.tm.postMessage({ cmd, args });
  const listeners = { file: [], menu: [], library: [] };
  // A file opened at launch (Finder double-click) can arrive before app.js has
  // registered its listeners: keep it and deliver it once they are in place.
  const pendingFiles = [];
  const emitFile = (payload) => {
    if (listeners.file.length) listeners.file.forEach((cb) => cb(payload));
    else pendingFiles.push(payload);
  };

  window.__tmNative = {
    async fileOpened(info) {
      try {
        const res = await fetch(info.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const bytes = new Uint8Array(await res.arrayBuffer());
        const a = window.TMCore.analyse(info.name, bytes);
        const payload = { ...a, name: info.name, path: info.path, favorite: Boolean(info.favorite) };
        if (a.kind === 'score') payload.bytes = bytes;
        if (a.kind === 'pdf' || a.kind === 'image') payload.url = info.url;
        emitFile(payload);
      } catch (e) {
        emitFile({ kind: 'error', name: info.name, message: String(e && e.message ? e.message : e) });
      }
    },
    menu(cmd) { listeners.menu.forEach((cb) => cb(cmd)); },
    libraryChanged() { listeners.library.forEach((cb) => cb()); },
  };

  window.tabmaster = {
    openDialog: () => call('openDialog'),
    openFile: () => {}, // drops are handled natively by the web view
    openPath: (p) => call('openPath', p),
    openSearch: (q) => call('openSearch', q || ''),
    openExternal: (url) => call('openExternal', url),
    recent: () => call('recent'),
    hasApiKey: () => call('hasApiKey'),
    setApiKey: (k) => call('setApiKey', k || ''),
    aiExplain: (context, question) => call('aiExplain', context, question || ''),
    aiFind: (q) => call('aiFind', q),
    aiSimilar: (context) => call('aiSimilar', context),
    getSettings: () => call('getSettings'),
    setSettings: (o) => call('setSettings', o),
    ollamaModels: (url, key) => call('ollamaModels', url || '', key || ''),
    onLibraryChanged: (cb) => listeners.library.push(cb),
    print: () => call('print'),
    lib: () => call('lib'),
    libAddFolder: () => call('libAddFolder'),
    libMeta: (p, meta) => call('libMeta', p, { title: meta.title || '', artist: meta.artist || '' }),
    libFav: (p) => call('libFav', p),
    libRemove: (p) => call('libRemove', p),
    setlistCreate: (n) => call('setlistCreate', n),
    setlistDelete: (n) => call('setlistDelete', n),
    setlistAdd: (n, p) => call('setlistAdd', n, p),
    setlistRemove: (n, p) => call('setlistRemove', n, p),
    setlistMove: (n, p, d) => call('setlistMove', n, p, d),
    fullscreen: (on) => call('fullscreen', Boolean(on)),
    micAccess: () => Promise.resolve(true),
    nativeTuner: (opts) => call('tuner', opts),
    savePractice: (entry) => call('savePractice', entry),
    practiceLog: () => call('practiceLog'),
    saveFile: (name, b64, kind) => call('saveFile', name, b64, kind),
    onFile: (cb) => {
      listeners.file.push(cb);
      // Flush after the current script has registered all its listeners.
      if (listeners.file.length === 1 && pendingFiles.length) {
        setTimeout(() => pendingFiles.splice(0).forEach((p) => listeners.file.forEach((l) => l(p))), 0);
      }
    },
    onMenu: (cb) => listeners.menu.push(cb),
    onSearchQuery: () => {},
    onDownload: () => {},
  };
})();

document.addEventListener('DOMContentLoaded', () => document.body.classList.add('native'));
