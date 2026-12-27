// Secrets (model keys, sign-ins to MCP servers). They live outside the project, so neither Git nor an agent run sees them.
import fs from 'node:fs'; import os from 'node:os'; import { spawn } from 'node:child_process'; import path from 'node:path';
// Everything of the person is in one folder outside the program: settings, sign-ins and data. An update of the app does not touch it.
// The app had the names Steering and Naucrates before. Their variables and folders still work.
export const env = k => process.env['FOKI_' + k] || process.env['NAUCRATES_' + k] || process.env['STEERING_' + k];
const dirs = ['.foki', '.naucrates', '.steering'].map(n => path.join(os.homedir(), n));
export const HOME = env('HOME') || dirs.find(d => fs.existsSync(d)) || dirs[0];
const FILE = env('SECRETS') || path.join(HOME, 'secrets.json');
export function writePrivate(f, text) { fs.mkdirSync(path.dirname(f), { recursive: true }); const tmp = f + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, text, { mode: 0o600 }); fs.chmodSync(tmp, 0o600); fs.renameSync(tmp, f); }
// The sign-ins to tools belong to one vault, so each vault has its own file. Models and the access of other apps are the same for all vaults.
let keysFile = path.join(HOME, 'vaults', 'none', 'secrets.json'); export const setKeysDir = d => { keysFile = path.join(d, 'secrets.json'); };
export function readKeys() { try { return JSON.parse(fs.readFileSync(keysFile, 'utf8')); } catch { return {}; } }
export function writeKeys(fn) { const s = readKeys(); fn(s); writePrivate(keysFile, JSON.stringify(s, null, 1)); }
export function readSecrets() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } }
export function writeSecrets(fn) { const s = readSecrets(); fn(s); writePrivate(FILE, JSON.stringify(s, null, 1)); }
// npm on Windows installs a program as a .cmd file, and Node does not start such a file. This gives the program behind it.
export function behindCmd(f) { for (const m of fs.readFileSync(f, 'utf8').matchAll(/"%(?:~dp0|dp0%)\\?([^"%]+\.(?:[cm]?js|exe))"/gi)) if (!/(^|\\)node\.exe$/i.test(m[1])) return path.join(path.dirname(f), ...m[1].split('\\')); throw new Error('The app cannot read ' + f + '. Install Claude Code with its own installer.'); }
export function launch(command, args, opts = {}) {
  if (!/\.(cmd|bat)$/i.test(command)) return spawn(command, args, opts); const t = behindCmd(command);
  return /\.exe$/i.test(t) ? spawn(t, args, opts) : spawn(process.execPath, [t, ...args], { ...opts, env: { ...(opts.env || process.env), ELECTRON_RUN_AS_NODE: '1' } });
}
