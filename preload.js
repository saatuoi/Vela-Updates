const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('velaDesktop', {
  platform: process.platform,
  linkStart: () => ipcRenderer.invoke('link:start'),
  linkStop: () => ipcRenderer.invoke('link:stop'),
  linkInput: (ev) => ipcRenderer.send('link:input', ev),
  linkFit: (aspect) => ipcRenderer.invoke('link:fit', aspect),
  linkRestore: () => ipcRenderer.invoke('link:restore'),
  // before an update restarts Vela, the page saves the current work so it can be restored
  onSaveNow: (fn) => ipcRenderer.on('app:save-now', async () => { try { await fn(); } catch (e) { } ipcRenderer.send('app:saved'); }),
  version: () => ipcRenderer.invoke('app:version'),
});
