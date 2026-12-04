'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('tabmaster', {
  openDialog: () => ipcRenderer.invoke('open-dialog'),
  openFile: (file) => ipcRenderer.invoke('open-path', webUtils.getPathForFile(file)),
  openPath: (p) => ipcRenderer.invoke('open-path', p),
  openSearch: (q) => ipcRenderer.invoke('open-search', q),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  recent: () => ipcRenderer.invoke('recent'),
  hasApiKey: () => ipcRenderer.invoke('has-api-key'),
  setApiKey: (k) => ipcRenderer.invoke('set-api-key', k),
  aiExplain: (context, question) => ipcRenderer.invoke('ai-explain', { context, question }),
  aiFind: (q) => ipcRenderer.invoke('ai-find', q),
  print: () => ipcRenderer.invoke('print'),
  onFile: (cb) => ipcRenderer.on('file-opened', (_e, data) => cb(data)),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, cmd) => cb(cmd)),
  onSearchQuery: (cb) => ipcRenderer.on('search-query', (_e, q) => cb(q)),
  onDownload: (cb) => ipcRenderer.on('download-status', (_e, s) => cb(s)),
});
