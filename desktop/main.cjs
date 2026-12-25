// Desktop shell: one window, no menu, no network access. Everything it needs ships with it.
const { app, BrowserWindow, session } = require('electron');
const fs = require('node:fs'), path = require('node:path');
const data = process.env.BLOCKOUT_DATA || path.join(app.getPath('appData'), 'Blockout Studio'); fs.mkdirSync(data, { recursive: true }); app.setPath('userData', data);
const boundsFile = path.join(data, 'window.json');
let win;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|blob|data|devtools):/.test(d.url) }));
    // The user chose the folder in the save window, so honour it. Without an answer here, saving to a protected folder hangs.
    session.defaultSession.on('file-system-access-restricted', (e, d, cb) => cb('allow'));
    session.defaultSession.on('will-download', (e, item) => item.setSaveDialogOptions({ defaultPath: item.getFilename() }));
    let b = {}; try { b = JSON.parse(fs.readFileSync(boundsFile, 'utf8')); } catch { /* first run */ }
    win = new BrowserWindow({ width: b.width || 1600, height: b.height || 950, minWidth: 900, minHeight: 600, backgroundColor: '#1b1b1b', autoHideMenuBar: true, icon: path.join(__dirname, 'icon.ico'), title: 'Blockout Studio', webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false } });
    win.setMenu(null); if (b.max) win.maximize();
    // Pinning to the taskbar should point at the single .exe, not the unpacked engine.
    const exe = process.env.BLOCKOUT_EXE; if (exe) win.setAppDetails({ appId: 'BlockoutStudio', appIconPath: exe, appIconIndex: 0, relaunchCommand: `"${exe}"`, relaunchDisplayName: 'Blockout Studio' });
    win.on('close', () => { try { fs.writeFileSync(boundsFile, JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized() })); } catch { /* not important */ } });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.loadFile(path.join(__dirname, 'app.html'));
  });
}
