// Secrets (model keys, sign-ins to MCP servers). They live outside the project, so neither Git nor an agent run sees them.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
// Everything of the person is in one folder outside the program: settings, sign-ins and data. An update of the app does not touch it.
export const HOME = process.env.STEERING_HOME || path.join(os.homedir(), '.steering');
const FILE = process.env.STEERING_SECRETS || path.join(HOME, 'secrets.json');
export function writePrivate(f, text) { fs.mkdirSync(path.dirname(f), { recursive: true }); const tmp = f + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, text, { mode: 0o600 }); fs.chmodSync(tmp, 0o600); fs.renameSync(tmp, f); }
export function readSecrets() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } }
export function writeSecrets(fn) { const s = readSecrets(); fn(s); writePrivate(FILE, JSON.stringify(s, null, 1)); }
