const { app, BrowserWindow, Menu, shell, ipcMain, session, screen, desktopCapturer, dialog } = require('electron');
let autoUpdater = null; try { ({ autoUpdater } = require('electron-updater')); } catch (e) { }
const path = require('path');
const link = require('./link-server');

let win = null, server = null, savedBounds = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 700, minHeight: 500,
    title: 'Vela', icon: path.join(__dirname, 'vela.ico'), backgroundColor: '#120c14',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false }
  });
  Menu.setApplicationMenu(null);
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.on('closed', () => { win = null; });
}

app.whenReady().then(() => {
  // Vela Link: when the page asks to capture the screen, hand it its own window content only
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      // capture only Vela's own window: its page if supported, otherwise the window itself
      if (request.frame) return callback({ video: request.frame });
    } catch (e) { }
    try {
      const srcs = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } });
      const id = win && win.getMediaSourceId(), s = srcs.find(x => x.id === id) || srcs.find(x => /^Vela/.test(x.name));
      if (s) return callback({ video: s });
    } catch (e) { }
    callback({});
  });
  ipcMain.handle('link:start', async () => {
    if (!server) server = await link.start({ root: path.join(__dirname, 'app') });
    return { port: server.port, token: server.token, urls: server.urls, addresses: server.addresses, qr: server.qr, qrs: server.urls.map(u => server.qrFor(u)) };
  });
  ipcMain.handle('link:stop', async () => { if (server) { const s = server; server = null; await s.stop(); } restoreWindow(); return true; });
  ipcMain.on('link:input', (e, ev) => { if (win && !win.isDestroyed()) { try { win.webContents.sendInputEvent(ev); } catch (err) { } } });
  ipcMain.handle('link:fit', (e, aspect) => {
    if (!win || !aspect || !isFinite(aspect)) return false;
    if (win.isMaximized()) win.unmaximize();
    if (!savedBounds) savedBounds = win.getBounds();
    const wa = screen.getDisplayMatching(win.getBounds()).workArea;
    const [cw, ch] = win.getContentSize(), [ww, wh] = win.getSize(), fx = ww - cw, fy = wh - ch;
    let h = Math.min(wa.height - fy, Math.max(600, ch)), w = Math.round(h * aspect);
    if (w + fx > wa.width) { w = wa.width - fx; h = Math.round(w / aspect); }
    win.setContentSize(w, h);
    const b = win.getBounds(); win.setPosition(Math.round(wa.x + (wa.width - b.width) / 2), Math.round(wa.y + (wa.height - b.height) / 2));
    return true;
  });
  ipcMain.handle('link:restore', () => { restoreWindow(); return true; });
  ipcMain.handle('app:version', () => app.getVersion());
  createWindow();
  setupUpdates();
});
function restoreWindow() { if (win && savedBounds) { win.setBounds(savedBounds); savedBounds = null; } }
app.on('window-all-closed', async () => { if (server) await server.stop(); app.quit(); });

/* ---------- automatic updates from GitHub (github.com/saatuoi/vela-updates releases) ---------- */
function saveWork() {
  return new Promise((res) => {
    if (!win || win.isDestroyed()) return res();
    const t = setTimeout(res, 4000); ipcMain.once('app:saved', () => { clearTimeout(t); res(); });
    win.webContents.send('app:save-now');
  });
}
const RELEASES = 'https://github.com/saatuoi/vela-updates/releases/latest';
let upd = { state: 'idle' }, manual = false, asked = false;
const updSend = (st) => { upd = Object.assign({ version: app.getVersion() }, st); if (win && !win.isDestroyed()) win.webContents.send('upd:status', upd); };
const canUpdate = () => !!(autoUpdater && app.isPackaged && !process.env.PORTABLE_EXECUTABLE_DIR);
async function installNow() { await saveWork(); autoUpdater.quitAndInstall(false, true); }
function setupUpdates() {
  ipcMain.handle('upd:state', () => Object.assign({ version: app.getVersion(), can: canUpdate() }, upd));
  ipcMain.handle('upd:check', async () => {
    if (!canUpdate()) { shell.openExternal(RELEASES); return { state: app.isPackaged ? 'portable' : 'dev' }; }
    if (upd.state === 'ready') { await installNow(); return upd; }
    if (upd.state === 'checking' || upd.state === 'downloading') return upd;
    manual = true; autoUpdater.checkForUpdates().catch((e) => updSend({ state: 'error', error: e && e.message })); return upd;
  });
  ipcMain.handle('upd:install', async () => { if (upd.state === 'ready') await installNow(); return upd; });
  // the portable .exe can't update itself; only the installed version does
  if (!canUpdate()) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => updSend({ state: 'checking' }));
  autoUpdater.on('update-not-available', () => { updSend({ state: 'latest', manual }); manual = false; });
  autoUpdater.on('update-available', (info) => updSend({ state: 'downloading', next: info.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => updSend({ state: 'downloading', next: upd.next, percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', async (info) => {
    updSend({ state: 'ready', next: info.version });
    if (asked || manual || !win) { manual = false; return; } asked = true;
    const r = await dialog.showMessageBox(win, {
      type: 'info', buttons: ['Restart now', 'Later'], defaultId: 0, cancelId: 1, title: 'Vela update',
      message: `Vela ${info.version} is ready to install`,
      detail: 'Vela will save your work, restart and reopen it. Choose Later to install the next time you close Vela, or use the Restart to update button at the top.'
    });
    if (r.response === 0) await installNow();
  });
  autoUpdater.on('error', (e) => { console.warn('update check failed', e && e.message); updSend({ state: 'error', error: e && e.message, manual }); manual = false; });
  const check = () => { if (upd.state !== 'ready' && upd.state !== 'downloading') autoUpdater.checkForUpdates().catch(() => { }); };
  setTimeout(check, 10000);
  setInterval(check, 4 * 60 * 60 * 1000);
}
