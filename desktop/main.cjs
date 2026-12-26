// Desktop shell for Windows and Mac: one window, no menu (only the standard one on a Mac), no network access. Everything it needs ships with it.
const { app, BrowserWindow, Menu, session } = require('electron');
const fs = require('node:fs'), path = require('node:path');
const data = process.env.BLOCKOUT_DATA || path.join(app.getPath('appData'), 'Blockout Studio'); fs.mkdirSync(data, { recursive: true }); app.setPath('userData', data);
const boundsFile = path.join(data, 'window.json');
let win; const mac = process.platform === 'darwin';
app.commandLine.appendSwitch('force_high_performance_gpu'); // on laptops with two graphics cards, use the fast one
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|blob|data|devtools):/.test(d.url) }));
    // The user chose the folder in the save window, so honour it. Without an answer here, saving to a protected folder hangs.
    session.defaultSession.on('file-system-access-restricted', (e, d, cb) => cb('allow'));
    session.defaultSession.on('will-download', (e, item) => item.setSaveDialogOptions({ defaultPath: item.getFilename() }));
    // A Mac needs a menu for Quit and for copy and paste in text fields. The page sees each shortcut first, so its own undo and copy still win.
    if (mac) Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { label: 'Window', submenu: [{ role: 'minimize', accelerator: '' }, { role: 'zoom' }, { role: 'togglefullscreen' }] }]));
    let b = {}; try { b = JSON.parse(fs.readFileSync(boundsFile, 'utf8')); } catch { /* first run */ }
    win = new BrowserWindow({ width: b.width || 1600, height: b.height || 950, minWidth: 900, minHeight: 600, backgroundColor: '#1b1b1b', autoHideMenuBar: true, ...(!mac && { icon: path.join(__dirname, 'icon.ico') }), title: 'Blockout Studio', webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false } });
    if (!mac) win.setMenu(null); if (b.max) win.maximize();
    // Pinning to the taskbar should point at the single .exe, not the unpacked engine.
    const exe = process.env.BLOCKOUT_EXE; if (exe) win.setAppDetails({ appId: 'BlockoutStudio', appIconPath: exe, appIconIndex: 0, relaunchCommand: `"${exe}"`, relaunchDisplayName: 'Blockout Studio' });
    // The page is asked first, so that it can offer to save. If it does not answer because it hangs, the window can still be closed.
    let sure = false, asking = false, stuck = false; win.on('unresponsive', () => { stuck = true; }); win.on('responsive', () => { stuck = false; }); win.webContents.on('render-process-gone', () => { sure = true; });
    win.on('close', (e) => {
      if (sure || stuck) return; e.preventDefault(); if (asking) return; asking = true; if (win.isMinimized()) win.restore(); win.focus();
      win.webContents.executeJavaScript('window.blockout?.leave ? blockout.leave() : true', true).catch(() => true).then((ok) => { asking = false; if (ok) { sure = true; win.close(); } });
    });
    win.on('close', () => { try { fs.writeFileSync(boundsFile, JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized() })); } catch { /* not important */ } });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.loadFile(path.join(__dirname, 'app.html'));
  });
}
