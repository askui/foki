// The window of the app. Start it with "npm run app", or build an installer with "npm run dist".
const { app, BrowserWindow, shell, dialog, nativeTheme } = require('electron');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { pathToFileURL } = require('node:url');
const ROOT = path.resolve(__dirname, '..'), NAME = 'Naucrates', env = k => process.env['NAUCRATES_' + k] || process.env['STEERING_' + k];
const at = n => path.join(os.homedir(), n), HOME = env('HOME') || (!fs.existsSync(at('.naucrates')) && fs.existsSync(at('.steering')) ? at('.steering') : at('.naucrates')); // same rule as in server/store.mjs
app.setName(NAME); if (!app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', path.join(app.getPath('appData'), NAME));
// An app that starts from the Dock has a short PATH. Agents and MCP servers need the usual install folders.
process.env.PATH = [...new Set([...(process.env.PATH || '').split(path.delimiter), path.join(os.homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin'])].filter(Boolean).join(path.delimiter);
const conf = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } };
const port = +process.env.PORT || conf(env('CONFIG') || path.join(HOME, 'config.json')).port || conf(path.join(ROOT, 'config.default.json')).port || 4774, url = 'http://localhost:' + port;
// A program from nvm, fnm or a similar tool is only in the PATH of a terminal. So the app asks the shell of the person one time.
const shellPath = () => new Promise(done => { if (process.platform === 'win32' || !app.isPackaged) return done(); const { execFile } = require('node:child_process'); execFile(process.env.SHELL || '/bin/zsh', ['-ilc', 'printf "__P__%s__P__" "$PATH"'], { timeout: 4000 }, (_e, out) => { const m = /__P__(.*?)__P__/s.exec(out || ''); if (m) process.env.PATH = [...new Set([...m[1].split(':'), ...process.env.PATH.split(':')])].filter(Boolean).join(':'); done(); }).on('error', () => done()); });
let win = null, own = false, opening = false, sure = false;

// The answer is null if no Naucrates server uses the port.
const running = async () => { try { const r = await fetch(url + '/api/config', { signal: AbortSignal.timeout(3000) }), c = await r.json(); return c.app === 'naucrates' && Array.isArray(c.runs) ? c.runs.filter(x => x.last_run?.status === 'RUNNING') : null; } catch { return null; } };
async function open() {
  if (win) { if (win.isMinimized()) win.restore(); return win.focus(); }
  if (opening) return; opening = true;
  try {
    // Two servers on one database start each scheduled run twice. So use a server that runs already.
    if (!own && !await running()) { await shellPath(); const { start } = await import(pathToFileURL(path.join(ROOT, 'server', 'server.mjs')).href); await start(port); own = true; }
    win = new BrowserWindow({ width: 1360, height: 900, minWidth: 380, title: NAME, backgroundColor: nativeTheme.shouldUseDarkColors ? '#161616' : '#ffffff', webPreferences: { contextIsolation: true, nodeIntegration: false } });
    win.on('closed', () => { win = null; });
    win.webContents.setWindowOpenHandler(({ url: u }) => { const local = u.startsWith(url + '/'); if (!local && /^(https?|mailto):/.test(u)) shell.openExternal(u); return { action: local ? 'allow' : 'deny' }; });
    win.webContents.on('will-navigate', (e, u) => { if (!u.startsWith(url + '/')) { e.preventDefault(); if (/^https?:/.test(u)) shell.openExternal(u); } });
    await win.loadURL(url);
  } catch (e) {
    dialog.showErrorBox(NAME + ' did not start', e.code === 'EADDRINUSE' ? 'Another program uses port ' + port + '. Close it, or change "port" in ' + path.join(HOME, 'config.json') + '.' : String(e.message || e)); sure = true; app.quit();
  } finally { opening = false; }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', open);
  app.on('activate', open);
  app.whenReady().then(open);
  // On a Mac the app stays in the Dock without a window, so that agents and scheduled runs continue.
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('before-quit', e => {
    if (sure || !own) return; e.preventDefault();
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
