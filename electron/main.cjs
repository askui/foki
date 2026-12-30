// The window of the app. Start it with "npm run app", or build an installer with "npm run dist".
const { app, BrowserWindow, Menu, globalShortcut, screen, shell, dialog, nativeTheme } = require('electron');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { pathToFileURL } = require('node:url');
const ROOT = path.resolve(__dirname, '..'), NAME = 'Foki', env = k => process.env['FOKI_' + k] || process.env['NAUCRATES_' + k] || process.env['STEERING_' + k];
const at = n => path.join(os.homedir(), n), HOME = env('HOME') || ['.foki', '.naucrates', '.steering'].map(at).find(d => fs.existsSync(d)) || at('.foki'); // same rule as in server/store.mjs
app.setName(NAME); if (!app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', path.join(app.getPath('appData'), NAME));
// An app that starts from the Dock has a short PATH. Agents and MCP servers need the usual install folders.
process.env.PATH = [...new Set([...(process.env.PATH || '').split(path.delimiter), path.join(os.homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin'])].filter(Boolean).join(path.delimiter);
const conf = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } };
const port = +process.env.PORT || conf(env('CONFIG') || path.join(HOME, 'config.json')).port || conf(path.join(ROOT, 'config.default.json')).port || 4774, url = 'http://localhost:' + port;
// A program from nvm, fnm or a similar tool is only in the PATH of a terminal. So the app asks the shell of the person one time.
const shellPath = () => new Promise(done => { if (process.platform === 'win32' || !app.isPackaged) return done(); const { execFile } = require('node:child_process'); execFile(process.env.SHELL || '/bin/zsh', ['-ilc', 'printf "__P__%s__P__" "$PATH"'], { timeout: 4000 }, (_e, out) => { const m = /__P__(.*?)__P__/s.exec(out || ''); if (m) process.env.PATH = [...new Set([...m[1].split(':'), ...process.env.PATH.split(':')])].filter(Boolean).join(':'); done(); }).on('error', () => done()); });
let win = null, qwin = null, own = false, opening = false, sure = false;

// The answer is null if no Foki server uses the port.
const running = async () => { try { const r = await fetch(url + '/api/config', { signal: AbortSignal.timeout(3000) }), c = await r.json(); return c.app === 'foki' && Array.isArray(c.runs) ? c.runs.filter(x => x.last_run?.status === 'RUNNING') : null; } catch { return null; } };
async function open() {
  if (win) { if (win.isMinimized()) win.restore(); return win.focus(); }
  if (opening) return; opening = true;
  try {
    // Two servers on one database start each scheduled run twice. So use a server that runs already.
    if (!own && !await running()) { await shellPath(); const { start } = await import(pathToFileURL(path.join(ROOT, 'server', 'server.mjs')).href); await start(port); own = true; }
    win = new BrowserWindow({ width: 1360, height: 900, minWidth: 380, title: NAME, backgroundColor: nativeTheme.shouldUseDarkColors ? '#161616' : '#ffffff', webPreferences: { contextIsolation: true, nodeIntegration: false } });
    win.on('closed', () => { win = null; if (process.platform !== 'darwin') app.quit(); });
    // A web page, an email, or a note in Obsidian. No other command of Obsidian can start from the page.
    const outside = u => /^(https?|mailto):/.test(u) || /^obsidian:\/\/open\?vault=[\w%.~!'()*-]+&file=[\w%.~!'()*-]+$/.test(u);
    win.webContents.setWindowOpenHandler(({ url: u }) => { const local = u.startsWith(url + '/'); if (!local && outside(u)) shell.openExternal(u); return { action: local ? 'allow' : 'deny' }; });
    win.webContents.on('will-navigate', (e, u) => { if (!u.startsWith(url + '/')) { e.preventDefault(); if (outside(u)) shell.openExternal(u); } });
    await win.loadURL(url); quickWindow(); if (!quick.key) quick.set(conf(env('CONFIG') || path.join(HOME, 'config.json')).quickKey ?? 'Control+Alt+Space');
  } catch (e) {
    dialog.showErrorBox(NAME + ' did not start', e.code === 'EADDRINUSE' ? 'Another program uses port ' + port + '. Close it, or change "port" in ' + path.join(HOME, 'config.json') + '.' : String(e.message || e)); sure = true; app.quit();
  } finally { opening = false; }
}

// Quick entry: a small window over each app. It loads the same page with ?quick=1 and stays loaded, so it opens at once.
function quickWindow() {
  if (qwin) return qwin;
  qwin = new BrowserWindow({ width: 620, height: 300, show: false, frame: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, title: NAME, ...(process.platform === 'darwin' ? { type: 'panel' } : {}), backgroundColor: nativeTheme.shouldUseDarkColors ? '#1e1e1e' : '#ffffff', webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  if (process.platform === 'darwin') qwin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  qwin.on('page-title-updated', (e, t) => { e.preventDefault(); if (/^hide /.test(t)) qwin.hide(); });
  qwin.on('close', e => { if (!sure) { e.preventDefault(); qwin.hide(); } }); qwin.on('closed', () => { qwin = null; });
  qwin.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); qwin.webContents.on('will-navigate', (e, u) => { if (!u.startsWith(url + '/')) e.preventDefault(); });
  qwin.loadURL(url + '/?quick=1').catch(() => { if (qwin) { const w = qwin; qwin = null; w.destroy(); } }); return qwin;
}
function quickShow() { const q = quickWindow(); if (q.isVisible()) return q.hide(); const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea; q.setPosition(Math.round(a.x + (a.width - 620) / 2), Math.round(a.y + a.height * .22)); q.show(); q.focus(); }
// The server runs in this process. Its settings page reads and changes the shortcut here.
globalThis.fokiPick = async p => { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], buttonLabel: 'Use this folder', ...(p && fs.existsSync(p) ? { defaultPath: p } : {}) }); return r.canceled ? '' : r.filePaths[0] || ''; };
// The monthly report as a PDF (server/report.mjs). The window is hidden, runs no script and loads nothing from other computers.
globalThis.fokiPdf = async html => { const w = new BrowserWindow({ show: false, width: 1280, height: 720, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false, partition: 'foki-pdf' } }); w.webContents.session.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(data|blob|devtools):/.test(d.url) })); try { await w.loadURL('data:text/html;charset=utf-8;base64,' + Buffer.from(html).toString('base64')); return await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true }); } finally { w.destroy(); } };
const quick = globalThis.fokiQuick = { key: '', on: false, set(k) { const was = this.key; if (was) globalShortcut.unregister(was); let ok = false; try { ok = !k || globalShortcut.register(k, quickShow); } catch { } if (!ok && was && was !== k) { this.on = globalShortcut.register(was, quickShow); return false; } this.key = k; this.on = ok && !!k; return ok; } };

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', open);
  app.on('activate', open);
  app.whenReady().then(() => { app.dock?.setMenu(Menu.buildFromTemplate([{ label: 'Quick entry', click: quickShow }])); return open(); });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  // On a Mac the app stays in the Dock without a window, so that agents and scheduled runs continue.
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('before-quit', e => {
    if (sure || !own) { sure = true; return; } e.preventDefault();
    (async () => {
      const r = await running() || [];
      if (r.length) {
        const { response } = await dialog.showMessageBox({ type: 'warning', message: 'An agent still works', detail: r.map(x => x.name).join('\n') + '\n\nIf you quit, the app stops it.', buttons: ['Keep the app open', 'Stop the agent and quit'], defaultId: 0, cancelId: 0 });
        if (response === 0) return;
        for (const x of r) await fetch(url + '/api/tool', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ server: 'Runs', tool: 'stop_trigger', args: { trigger_id: x.id } }) }).catch(() => { });
      }
      sure = true; app.quit();
    })();
  });
}
