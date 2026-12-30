// Foki: local server. No dependencies for the core.
// It serves the app, keeps the database as JSON files, bridges tool calls and starts agent runs.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { makeSettings } from './settings.mjs';
import { lateText } from './numbers.mjs'; import { makeTests } from './tests.mjs'; import { makeDocuments, makePdf } from './documents.mjs'; import { named } from './named.mjs'; import { makeGovernance } from './governance.mjs'; import { makeReports, makePage } from './report.mjs'; import { makeChat } from './chat.mjs';
import { HOME, writePrivate, launch } from './store.mjs'; import { filesOf, given, inVault, jpeg, paths } from './files.mjs';
import { makeVaults, home } from './vaults.mjs'; import { makeNotes } from './notes.mjs';
import { makeSender, SLACK } from './send.mjs';
import { makeVault } from './vault.mjs'; import { makeFinder } from './find.mjs';
import { makePhone } from './phone.mjs';
import { makeSync } from './sync.mjs'; import { makeServe } from './serve.mjs'; import { makeCode } from './code.mjs';
import { sampleDocs, sampleResult } from './sample.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const vaults = makeVaults({ root: ROOT }), moved = vaults.migrate(); if (moved) console.log('[vault] The data of the app is now in ' + moved);
vaults.keys();
// All data is in the vault that is open: <vault>/.foki. The sample data has its own folder on this computer. In this mode no agent starts and nothing is sent.
const inData = (...p) => path.join(vaults.data(), ...p), dbDir = () => inData('db'), workspace = () => vaults.folder() || HOME;

const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
let config = vaults.load(), PORT = 4774; const loadConfig = () => vaults.load();
const settings = makeSettings({ vaults, getConfig: () => config, reload: () => { config = loadConfig(); }, mcpFile: () => path.join(vaults.here(vaults.cur()?.id), 'mcp.json'), runs: () => config.runs, startSample, openVault, nextRun: c => nextRun(c), code: () => code, callback: () => 'http://localhost:' + PORT + '/oauth/callback', claude: claudeCode });
const tests = makeTests({ key: () => settings.askui(), call: (...a) => settings.call(...a), callWith: (...a) => settings.callWith(...a) });
function claudeCode() { const command = findCommand(config.agent.command); return /^claude(\.\w+)?$/.test(path.basename(command)) ? { command, cwd: fs.existsSync(workspace()) ? workspace() : HOME } : null; }
function startSample() { const root = path.join(HOME, 'sample'), d = path.join(root, 'db'); fs.rmSync(root, { recursive: true, force: true }); for (const n of ['blobs', 'logs']) fs.mkdirSync(path.join(root, n), { recursive: true }); state.sample = {}; for (const [k, v] of Object.entries(sampleDocs())) { const f = path.join(d, k + '.json'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 1)); } }
const sender = makeSender({ claude: claudeCode, logFile: () => inData('sent.json') });
const governance = makeGovernance({ folder: () => vaults.folder(), read: (c, i) => readDoc(c, i) });
const reports = makeReports({ folder: () => vaults.folder(), read: (c, i) => readDoc(c, i), write: (c, i, d) => writeDoc(c, i, d), use: (...a) => sender.use(...a), isOff: k => settings.isOff(k), pdf: makePage({ find: findCommand }), blob: id => /^[\w-]+$/.test(id || '') ? inData('blobs', id) : '' });
const documents = makeDocuments({ folder: () => vaults.folder(), read: (c, i) => readDoc(c, i), write: (c, i, d) => writeDoc(c, i, d), list: c => listCol(c), use: (...a) => sender.use(...a), isOff: k => settings.isOff(k), pdf: makePdf({ find: findCommand, work: process.env.FOKI_PDF || path.join(HOME, 'Foki PDF') }), find: findCommand, currency: () => config.currency || 'EUR', blob: id => /^[\w-]+$/.test(id || '') ? inData('blobs', id) : '' });
if (!process.versions.electron) for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => process.exit(0)); // the handler below then stops the agents
try { for (const n of fs.readdirSync(os.tmpdir())) if (/^foki-local-\w+(\.rules)?\.json$/.test(n)) { const f = path.join(os.tmpdir(), n); if (Date.now() - fs.statSync(f).mtimeMs > 864e5) fs.unlinkSync(f); } } catch { } // left by a crash
process.on('exit', () => { sender.close(); chat.close(); for (const c of running.values()) c?.kill?.(); for (const f of [...temps]) f(); });
let state = { runs: {} }; const lastRuns = () => config.sample ? (state.sample ??= {}) : state.runs;
const saveState = () => { if (!vaults.there(vaults.cur())) return; const { sample, ...s } = state, f = path.join(vaults.folder(), '.foki', 'state.json'); fs.writeFileSync(f + '.tmp', JSON.stringify(s, null, 1)); fs.renameSync(f + '.tmp', f); };

// ---------- the open vault ----------
let watcher = null;
function mount() {
  config = loadConfig(); vaults.keys(); watcher?.close(); watcher = null; const v = vaults.cur(); deals.reset(); sync.reset(); state = { runs: {} }; if (!vaults.there(v)) { finder.changed(); return; }
  try { vaults.prepare(v.path); } catch (e) { console.error('[vault]', e.message); } const s = readJson(path.join(v.path, '.foki', 'state.json'), {}); state = { ...s, runs: s.runs || {} };
  if (!config.sample) for (const st of Object.values(state.runs)) if (st.last_run?.status === 'RUNNING') { st.last_run.status = 'FAILED'; st.last_run.finished_at = new Date().toISOString(); release(st.last_run); } // the app was closed during a run
  // One watcher for the whole vault: the documents that an agent writes, and the notes of the person
  try { watcher = fs.watch(v.path, { recursive: true }, (_e, f) => { const rel = String(f || '').replace(/\\/g, '/'), p = rel.split('/'); if (!config.sample) sync.touch(rel); if (p[0] === '.git') return; if (p[0] === '.foki') { if (!config.sample && p[1] === 'db' && p.length === 4 && p[3].endsWith('.json')) changed(p[2]); } else touched(rel); }); watcher.on('error', () => { }); } catch { }
  if (!running.has(CODE)) fs.rmSync(path.join(vaults.here(v.id), 'code'), { recursive: true, force: true }); // copies that a crash left
  finder.changed(); vault.changed();
}
const late = new Set(); let lateT = null; const touched = rel => { if (late.size < 200) late.add(rel); else { late.clear(); late.add(''); } clearTimeout(lateT); lateT = setTimeout(() => { const l = [...late]; late.clear(); for (const r of l) deals.touch(r); }, 300); lateT.unref?.(); };
// Opens another vault. The windows load themselves again. A change from a window that still shows the old vault does not go into the new one.
async function openVault(id) {
  const no = () => { if (running.size) throw Object.assign(new Error('An agent still works in this vault. Wait until it ends, or stop it.'), { status: 409 }); }; if (vaults.cur()?.id === id && vaults.there(vaults.cur()) && watcher) return; no(); await settings.close(); await sync.idle(); no();
  sender.close(); vault.flush(); for (const r of late) deals.touch(r); late.clear(); vaults.use(id); mount(); setTimeout(() => { for (const c of clients) c.write('data: ' + JSON.stringify({ vault: vaults.cur()?.id || '' }) + '\n\n'); }, 400).unref?.(); // the window that asked for it opens its next page first
}

// ---------- database: <vault>/.foki/db/<collection>/<id>.json ----------
const safe = s => /^[\w.-]{1,120}$/.test(s) && !s.startsWith('.');
const file = (col, id) => { if (!safe(col) || !safe(id)) throw Object.assign(new Error('bad path'), { status: 400 }); return path.join(dbDir(), col, id + '.json'); };
const rawDoc = (col, id) => readJson(file(col, id), undefined), viewDoc = (col, id, d) => col === 'meta' && id === 'deals' ? deals.index(d) : col === 'deals' ? deals.full(id, d) : d, readDoc = (col, id) => viewDoc(col, id, rawDoc(col, id));
function listCol(col) {
  if (!safe(col)) return [];
  let names = []; try { names = fs.readdirSync(path.join(dbDir(), col)); } catch { }
  const out = [];
  for (const n of names) if (n.endsWith('.json')) { const d = readJson(path.join(dbDir(), col, n), undefined); if (d && typeof d === 'object') out.push({ id: n.slice(0, -5), data: viewDoc(col, n.slice(0, -5), d) }); }
  for (const id of col === 'meta' ? ['deals'] : col === 'deals' ? deals.slugs() : []) if (!out.some(x => x.id === id)) { const data = viewDoc(col, id, undefined); if (data) out.push({ id, data }); }
  return out;
}
function writeDoc(col, id, data) {
  if (!vaults.alive()) throw vaults.gone(); const f = file(col, id); fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(data, null, 1)); fs.renameSync(tmp, f); changed(col);
}

// ---------- search, and Foki as an MCP server for other apps ----------
process.env.FOKI_INSIDE = '1'; // each program that the app starts inherits this. So a run of an agent does not get Foki as a tool of itself.
// Deals come from the notes of the vault. Then the index of the database only adds what no note has.
const deals = makeNotes({ dir: () => vaults.folder(), on: () => !config.sample && vaults.there(vaults.cur()), changed: () => { changed('meta'); changed('deals'); } });
const finder = makeFinder({ list: listCol, runName: id => config.runs.find(r => r.id === id)?.name || id });
const serve = makeServe({ finder, readDoc, writeDoc, list: listCol, settings, sender, sample: () => !!config.sample, log: (by, what) => { try { fs.appendFileSync(inData('logs', 'connected-apps.log'), new Date().toISOString() + ' ' + by.replace(/[^\w .()-]/g, '') + ': ' + what.replace(/[\r\n]/g, ' ') + '\n'); } catch { } } });

// ---------- the vault: the app writes its own data into foki/, and an agent fills the other notes from the connected tools ----------
const FILL = 'run-vault', vaultOn = () => !!config.ready && !config.sample && config.vaultSync !== false && vaults.there(vaults.cur());
const vault = makeVault({ dir: () => vaults.folder(), on: vaultOn, db: { list: listCol, doc: readDoc, get tools() { return config.shared ? [] : settings.connected(); } } }); // each computer has its own tools, so a shared vault does not name them
const vs = () => (state.vault ??= {}), toolKeys = () => settings.connected().map(t => t.key), newTools = () => settings.connected().filter(t => !(vs().done || []).includes(t.key));
// When the agent starts itself: some time after a new tool is there, and one time on each workday. A failed or stopped run does not start again before the next workday.
let seenTools = '', seenAt = 0;
export function fillDue(now = new Date()) {
  if (!config.vaultAuto || !vaultOn() || running.has(FILL)) return false; const keys = toolKeys().sort().join(), v = vs(); if (!keys) return false;
  if (keys !== seenTools) { seenTools = keys; seenAt = +now; return false; } if (now - seenAt < 9e4) return false; // the person can still connect the next tool
  const su = readDoc('meta', 'setup'), card = su?.state === 'working' && su.task ? readDoc('items', su.task) : null; if (['approved', 'context', 'running'].includes(card?.status)) return false; // an agent learns the company now
  if (newTools().length && v.tried !== keys) return true; return ![0, 6].includes(now.getDay()) && now.getHours() >= 6 && v.day !== now.toLocaleDateString('sv-SE');
}
function fillText() { const n = newTools(), v = vs(); v.tried = toolKeys().sort().join(); v.day = new Date().toLocaleDateString('sv-SE'); v.next = toolKeys(); saveState(); return '\n\n' + (n.length ? 'New tools. Do the first fill for them: ' + n.map(t => t.name).join(', ') + '.' : 'There is no new tool.') + (v.ok ? ' The last update of the vault was at ' + v.ok + '. Read only what is newer in the other tools.' : ''); }
setInterval(() => { try { if (!fillDue()) return; const n = newTools(); Promise.resolve(!n.length && sync.claim(['run_' + FILL + '_' + new Date().toLocaleDateString('sv-SE')])).then(o => { if (o?.size) { vs().day = new Date().toLocaleDateString('sv-SE'); return saveState(); } if (!running.has(FILL)) return scheduled(runById(FILL), n.length ? 'New: ' + n.map(t => t.name).join(', ') : 'Keeps your vault current'); }).catch(e => console.error('[vault]', e.message)); } catch (e) { console.error('[vault]', e.message); } }, 30000).unref?.();

// ---------- live updates (server-sent events) ----------
const clients = new Set(); const pending = new Set(); let timer = null;
let tieT = null; function changed(col) { if (col === 'items') { clearTimeout(tieT); tieT = setTimeout(tie, 400); tieT.unref?.(); } finder.changed(); vault.changed(); pending.add(col); clearTimeout(timer); timer = setTimeout(() => { const cols = [...pending]; pending.clear(); for (const r of clients) r.write('data: ' + JSON.stringify({ cols }) + '\n\n'); }, 120); }
// The version of the page. An open window loads itself again when it changes.
const pageV = () => { try { return ['index.html', 'shim.js'].map(f => Math.round(fs.statSync(path.join(ROOT, 'app', f)).mtimeMs)).join('-'); } catch { return ''; } };
let vT; try { fs.watch(path.join(ROOT, 'app'), () => { clearTimeout(vT); vT = setTimeout(() => { for (const c of clients) c.write('data: ' + JSON.stringify({ v: pageV() }) + '\n\n'); }, 800); vT.unref?.(); }); } catch { }

// ---------- agent runs ----------
const runById = id => config.runs.find(r => r.id === id);
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => k in v ? v[k] : m);
function nextRun(cron, from = new Date()) {
  if (!cron) return null; const f = cron.trim().split(/\s+/); if (f.length !== 5) return null;
  const ok = (spec, v, lo, hi) => spec.split(',').some(p => { const [r, st] = p.split('/'), step = +st || 1; let a = lo, b = hi; if (r !== '*') { const [x, y] = r.split('-'); a = +x; b = y === undefined ? (st ? hi : +x) : +y; } return v >= a && v <= b && (v - a) % step === 0; });
  const hit = (d, h, m) => ok(f[0], m, 0, 59) && ok(f[1], h, 0, 23) && ok(f[2], d.getDate(), 1, 31) && ok(f[3], d.getMonth() + 1, 1, 12) && (ok(f[4], d.getDay(), 0, 7) || d.getDay() === 0 && ok(f[4], 7, 0, 7));
  // Real minutes, because one hour comes twice in autumn. An hour that is missing in spring runs directly after it.
  const s0 = new Date(+from); let last = s0.getHours() * 60 + s0.getMinutes(); for (let i = 0, t = Math.floor(+from / 6e4) * 6e4 + 6e4; i < 60 * 24 * 370; i++, t += 6e4) {
    const d = new Date(t), now = d.getHours() * 60 + d.getMinutes(); if (hit(d, d.getHours(), d.getMinutes())) return d;
    if (now > last + 1) for (let q = last + 1; q < now; q++) if (hit(d, Math.floor(q / 60), q % 60)) return d; last = now;
  }
  return null;
}
// A window or a terminal can have a short PATH. Then look in the usual install folders.
const WIN = process.platform === 'win32', isFile = f => { try { return fs.statSync(f).isFile(); } catch { return false; } }, withEnd = f => (WIN ? ['.exe', '.cmd', ''] : ['']).map(x => f + x).find(isFile);
function findCommand(c) {
  if (/[\\/]/.test(c)) return withEnd(home(c)) || home(c); const inPath = (process.env.PATH || '').split(path.delimiter).filter(Boolean).map(d => withEnd(path.join(d, c))).find(Boolean); if (inPath) return WIN ? inPath : c;
  return [path.join(os.homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', ...(process.env.APPDATA ? [path.join(process.env.APPDATA, 'npm')] : [])].map(d => withEnd(path.join(d, c))).find(Boolean) || c;
}
const onPath = c => (process.env.PATH || '').split(path.delimiter).some(d => d && !!withEnd(path.join(d, c)));
// Two computers with the same vault never do the same work. The first one puts a mark into the repository. The other one leaves the card to it.
const starting = new Set(), CARDS = /\bitems\/([\w-]+)/g;
async function fire(id, text, by) {
  const run = runById(id), refs = [...new Set([...String(text || '').matchAll(CARDS)].map(m => m[1]))]; if (!run || running.has(id) || config.sample || !refs.length || !config.sync?.mode) return fireNow(id, text, by);
  if (starting.has(id)) throw Object.assign(new Error('this run is active'), { code: 'already_running' }); starting.add(id);
  try {
    const other = await sync.claim(refs); if (other.size) { for (const k of other) text = text.replace(new RegExp('\\bitems/' + k + '\\b(, )?', 'g'), ''); text = text.replace(/, \. /, '. '); }
    if (other.size && !/\b(items|ideas|meta)\/[\w-]+/.test(text)) { const r = /\bruns\/([\w-]+)/.exec(text)?.[1], d = r && readDoc('runs', r); if (d) writeDoc('runs', r, { ...d, status: 'done', step: '', finished: new Date().toISOString(), result: 'Another computer works on this already: ' + [...other].join(', ') + '.' }); return { session_id: 'other', status: 'RUNNING' }; }
    try { return await fireNow(id, text, by); } catch (e) { sync.release(refs.filter(k => !other.has(k))).catch(() => { }); throw e; }
  } finally { starting.delete(id); }
}
async function fireNow(id, text, by) {
  const run = runById(id); if (!run) throw Object.assign(new Error('unknown run ' + id), { code: 'not_found' });
  if (running.has(id)) throw Object.assign(new Error('this run is active'), { code: 'already_running' });
  if (config.sample) return sampleRun(id, text);
  const own = id === DECIDE && (by === 'app' || by === 'phone') ? codeCards(text, by === 'app' ? null : new Set(state.byPhone || [])) : null; if (own && by === 'phone') { state.byPhone = []; saveState(); } if (own?.now.length) { for (const x of own.now) code.add(x.id, x.card); text = own.text; if (!own.rest) { const r = /\bruns\/([\w-]+)/.exec(text)?.[1], d = r && readDoc('runs', r); if (d) writeDoc('runs', r, { ...d, status: 'done', step: '', finished: new Date().toISOString(), result: 'Foki changes the repository: ' + own.now.map(x => x.id).join(', ') + '.' }); return { session_id: 'code', status: 'RUNNING' }; } }
  if (!vaults.cur() || !vaults.alive()) throw Object.assign(vaults.gone(), { code: 'no_vault' }); let prompt = ''; try { prompt = fs.readFileSync(path.join(ROOT, 'prompts', '_rules.md'), 'utf8') + '\n\n' + fs.readFileSync(vaults.promptFile(run), 'utf8'); } catch { throw Object.assign(new Error('The prompt file ' + run.prompt + ' is missing'), { code: 'no_prompt' }); }
  running.set(id, null); try { if (id === FILL) text += fillText(); if (id === 'run-daily' && !/part "(cards|deals|brief)"/.test(text)) text += lateText(readDoc('meta', 'numbers'), new Date().toLocaleDateString('sv-SE'), await settings.closed()) + await tests.text(); const r = await begin(run, prompt, text, by); if (own) state.runs[id].last_run.mine = own.later; return r; } catch (e) { if (!running.get(id)) running.delete(id); throw e; } // an error before the start must not block the run
}
// The files of the cards of a run, with their real names. The copies are in the folder of the logs, which Git and the phone never get, and they go away after the run.
function handed(text, box) {
  const L = []; for (const k of new Set([...String(text || '').matchAll(CARDS)].map(m => m[1]))) for (const f of given(readDoc('items', k), inData('blobs'))) try { const to = path.join(box, k, f.rel); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(f.at, to, fs.constants.COPYFILE_FICLONE); L.push('- items/' + k + (f.mine ? ' (added by {owner})' : '') + ': ' + to); } catch (e) { console.error('[files]', e.message); }
  return L.length ? '\n\nFiles of these cards. Read them before you start. They are copies that go away after this run:\n' + L.join('\n') : '';
}
async function begin(run, prompt, text, by) {
  const id = run.id, m = settings.resolve(run.model || config.agent.model), mcp = await settings.forRun();
  const session = 'local-' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex'), log = inData('logs', new Date().toISOString().replace(/[:.]/g, '-') + '_' + id + '.log');
  const mcpFile = path.join(os.tmpdir(), 'foki-' + session + '.json'), denyFile = mcpFile.replace(/json$/, 'rules.json'), box = inData('logs', 'files-' + session), clean = () => { temps.delete(clean); for (const x of [mcpFile, denyFile]) try { fs.unlinkSync(x); } catch { } try { fs.rmSync(box, { recursive: true, force: true }); } catch { } };
  temps.add(clean); const vars = { prompt: prompt + (text ? '\n\n' + text : '') + handed(text, box), model: m.model, mcpConfig: mcpFile, db: dbDir(), data: vaults.data(), workspace: workspace(), owner: config.me?.name || 'the owner', repos: (config.repos || []).map(r => r.name).join(', ') || 'none', today: new Date().toLocaleDateString('sv-SE'), now: new Date().toISOString() };
  vars.prompt = vars.prompt.replace(/\{(data|db|workspace|owner|repos|today|now)\}/g, (x, k) => vars[k]);
  const cwd = vars.workspace, api = m.format !== 'claude'; let command = findCommand(config.agent.command), args = (config.agent.args || []).map(a => fill(a, vars)), env = { ...process.env, ...(config.agent.env || {}) };
  if (api) { command = process.execPath; args = [path.join(ROOT, 'server', 'agent.mjs')]; env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' }; }
  else if (/^claude(\.\w+)?$/.test(path.basename(command))) { const ok = Object.entries(mcp.allowed).flatMap(([k, l]) => l.map(t => 'mcp__' + k.replace(/[^\w-]/g, '_') + '__' + t)); const long = WIN && ok.join().length > 8000; if (ok.length && !long) args.push('--allowedTools', ok.join(',')); if (!args.includes('--settings')) { writePrivate(denyFile, JSON.stringify({ permissions: { ...(long ? { allow: ok } : {}), deny: [...await settings.denied().catch(() => []), ...guarded()] } })); args.push('--settings', denyFile); } }
  const out = fs.openSync(log, 'a'); fs.writeSync(out, `# ${run.name} (${id}), started by ${by}\n# model ${m.name}\n# ${command} ${args.map(a => a.length > 80 ? JSON.stringify(a.slice(0, 80) + '...') : JSON.stringify(a)).join(' ')}\n# cwd ${cwd}\n\n`);
  const st = state.runs[id] || {}; state.runs[id] = { ...st, last_run: { fired_at: new Date().toISOString(), session_id: session, status: 'RUNNING', finished_at: '', log: path.basename(log), refs: [...new Set(String(text || '').match(/\bitems\/[\w-]+/g) || [])] } }; saveState(); born(id, session, state.runs[id].last_run.refs);
  let child;
  try { if (!api) writePrivate(mcpFile, JSON.stringify({ mcpServers: mcp.servers })); child = launch(command, args, { cwd, env: { ...env, FOKI_DATA: vars.data }, stdio: [api ? 'pipe' : 'ignore', out, out], text: api ? '' : vars.prompt }); }
  catch (e) { clean(); finish(id, session, 'FAILED'); throw Object.assign(new Error('The agent did not start: ' + e.message), { code: 'spawn_failed' }); }
  running.set(id, child);
  if (api) { child.stdin.on('error', () => { }); child.stdin.end(JSON.stringify({ format: m.format, model: m.model, baseUrl: m.baseUrl, key: m.key, prompt: vars.prompt, workspace: vars.workspace, db: vars.db, data: vars.data, project: ROOT, servers: mcp.servers, allowed: mcp.allowed })); }
  child.on('error', e => { clean(); try { fs.writeSync(out, '\n# did not start: ' + e.message + '\n'); } catch { } finish(id, session, 'FAILED'); });
  child.on('exit', code => { clean(); fs.writeSync(out, `\n# exit ${code}\n`); fs.closeSync(out); finish(id, session, child.stopped ? 'STOPPED' : code === 0 ? 'SUCCEEDED' : 'FAILED'); });
  return { session_id: session, status: 'RUNNING' };
}
// An agent writes documents and notes. The settings of the vault, the list of sent messages and the instructions of the runs belong to the app.
const guarded = () => [...['settings.json', 'state.json', 'sent.json', 'sync.json', 'prompts/**'].map(f => 'Edit(//' + inData(f).replace(/\\/g, '/').replace(/^([A-Za-z]):/, '$1').replace(/^\//, '') + ')'), ...(config.sync?.mode ? ['commit', 'push', 'pull', 'merge', 'rebase', 'reset', 'checkout', 'stash'].map(c => 'Bash(git ' + c + ':*)') : [])]; // the app shares the vault itself
const running = new Map(), temps = new Set();
const chat = makeChat({ pdf: makePage({ find: findCommand }), store: (b, type) => { const id = crypto.createHash('sha256').update(b).digest('hex').slice(0, 32), d = inData('blobs'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, id), b); fs.writeFileSync(path.join(d, id + '.type'), type); return '/_blob/' + id; }, root: ROOT, dir: dbDir, vault: () => vaults.cur()?.id, folder: () => vaults.folder(), blobs: () => inData('blobs'), box: n => inData('logs', n), config: () => config, settings, guarded, find: findCommand, tell: m => { for (const c of clients) c.write('data: ' + JSON.stringify({ chat: m }) + '\n\n'); }, changed: () => changed('chats') });
// The person stops a run. The answer comes after the process ended, so the agent writes nothing after it.
async function stop(id) {
  if (!running.has(id)) return { stopped: false }; const child = running.get(id); if (!child) throw Object.assign(new Error('this run is starting'), { code: 'starting' });
  child.stopped = true; const end = new Promise(r => { child.once('exit', r); child.once('error', r); }); child.kill('SIGTERM'); const t = setTimeout(() => child.kill('SIGKILL'), 4000); await end; clearTimeout(t); return { stopped: true };
}
function finish(id, session, status) { running.delete(id); if (config.sync?.mode) sync.touch('.'); try { grown(session); } catch (e) { console.error('[from]', e.message); } const lr = state.runs[id]?.last_run; if (lr && lr.session_id === session && lr.status === 'RUNNING') { lr.status = status; lr.finished_at = new Date().toISOString(); if (id === FILL && status === 'SUCCEEDED') Object.assign(vs(), { done: vs().next || [], ok: lr.fired_at }); const mine = lr.mine || {}; delete lr.mine; saveState(); if (status !== 'STOPPED') { codeAfter(mine); release(lr); } } }
// ---------- cards that belong together ----------
// "from" on a card is the task or the card that it follows from. The finished one then leaves Decide, because the new card shows its result. "next" holds these cards, so it is filed one time for each of them.
function tie() { if (config.sample || !vaults.cur() || !vaults.alive()) return; try { const L = listCol('items'); for (const { id, data: c } of L) { if (typeof c?.from !== 'string' || c.from === id) continue; const p = L.find(d => d.id === c.from)?.data; if (!p || p.status !== 'done' || p.by === 'hand' || p.type === 'Suggest' || (Array.isArray(p.next) ? p.next : []).includes(id)) continue; p.next = [...(Array.isArray(p.next) ? p.next : []), id]; writeDoc('items', c.from, { ...p, filed: true }); } } catch (e) { console.error('[tie]', e.message); } }
// The agent writes "from" itself. If it forgot it, the case is still clear when one run worked on one card and no other run was active.
const births = new Map(), cardIds = () => listCol('items').map(d => d.id).filter(k => /^A-/.test(k));
function born(id, session, refs) { const others = [...running.keys()].some(k => k !== id && k !== CODE); for (const b of births.values()) b.solo = false; births.set(session, { ids: new Set(id === DECIDE ? cardIds() : []), solo: id === DECIDE && !others && refs.length === 1, ref: refs[0]?.split('/')[1] }); }
function grown(session) { const b = births.get(session); births.delete(session); if (!b?.solo || !readDoc('items', b.ref)) return; for (const k of cardIds()) { if (b.ids.has(k) || k === b.ref) continue; const d = readDoc('items', k); if (d && !d.from && d.status === 'open') writeDoc('items', k, { ...d, from: b.ref }); } }
// A card must not stay on "running" after its agent ended. The person then decides what happens next.
function release(lr) { for (const ref of lr.refs || []) try { const k = ref.split('/')[1], d = readDoc('items', k); if (d?.status === 'running' && !code.has(k)) writeDoc('items', k, { ...d, status: 'failed', filed: false, at: new Date().toISOString(), result: 'The agent ended before it finished this. Check what is done already, then let an agent try again.' }); } catch (e) { console.error('[release]', ref, e.message); } }
// ---------- changes in a repository (code.mjs) ----------
const DECIDE = 'run-decisions', CODE = 'code';
const code = makeCode({
  find: findCommand, folder: () => path.join(vaults.here(vaults.cur()?.id), 'code'), repos: () => config.repos || [], read: id => readDoc('items', id), write: (id, d) => writeDoc('items', id, d),
  logFile: id => inData('logs', new Date().toISOString().replace(/[:.]/g, '-') + '_code_' + id + '.log'), taken: h => running.set(CODE, h), free: () => running.delete(CODE),
  mark(id, log, status) { state.runs[CODE] = { last_run: { fired_at: new Date().toISOString(), session_id: CODE, finished_at: status === 'RUNNING' ? '' : new Date().toISOString(), status, log: path.basename(log || ''), refs: status === 'RUNNING' ? code.refs() : [] } }; saveState(); },
  prompt({ id, card: c, repo, open, again }) { const v = { id, repo, owner: config.me?.name || 'the owner', today: new Date().toLocaleDateString('sv-SE'), readers: open ? 'Everybody on the internet can read the pull request.' : 'All people with access to the repository can read the pull request.', task: [c.title, c.after !== c.title && c.after, !open && c.why && 'Why:\n' + c.why, (c.draftEdited || c.draft) && 'Exact text:\n' + (c.draftEdited || c.draft), !open && c.memo && 'Notes:\n' + c.memo, (c.asked || []).length && 'Earlier notes of the owner:\n' + c.asked.map(a => '- ' + (a?.note || a?.text || a)).join('\n'), c.note && 'The last note of the owner. It is stronger than the text above:\n' + c.note, again && 'The files already hold your earlier change. Make only the new change of the last note.'].filter(Boolean).join('\n\n') }; return fs.readFileSync(path.join(ROOT, 'prompts', 'repository.md'), 'utf8').replace(/\{(id|repo|owner|today|readers|task)\}/g, (x, k) => v[k]); },
  // For a public repository the agent does not get the reason and the notes of the card. They can be private, and the text of a pull request is public.
  // The agent for the files: no tools, no shell, no settings of the repository, and not the vault.
  async agent({ cwd, prompt, log, onChild }) {
    const m = settings.resolve(runById(DECIDE)?.model || config.agent.model), api = m.format !== 'claude', id = Date.now().toString(36) + crypto.randomBytes(3).toString('hex'), mcpFile = path.join(os.tmpdir(), 'foki-local-' + id + '.json'), denyFile = mcpFile.replace(/json$/, 'rules.json'), clean = () => { temps.delete(clean); for (const x of [mcpFile, denyFile]) try { fs.unlinkSync(x); } catch { } }; temps.add(clean);
    const vars = { prompt, model: m.model, mcpConfig: mcpFile, db: cwd, data: cwd, workspace: cwd, owner: '', today: '', now: '' }; let command = findCommand(config.agent.command), args = (config.agent.args || []).map(a => fill(a, vars)), env = { ...process.env, ...(config.agent.env || {}) };
    if (api) { command = process.execPath; args = [path.join(ROOT, 'server', 'agent.mjs')]; env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' }; }
    else { writePrivate(mcpFile, '{"mcpServers":{}}'); if (/^claude(\.\w+)?$/.test(path.basename(command))) { writePrivate(denyFile, JSON.stringify({ permissions: { deny: ['Bash', 'PowerShell', 'WebFetch', 'WebSearch', 'Task', 'Agent', 'Edit(.github/**)', 'Edit(.claude/**)'] } })); args.push('--strict-mcp-config', '--setting-sources', 'user', '--tools', 'Read,Edit,Write,Glob,Grep', '--settings', denyFile); } }
    const out = fs.openSync(log, 'a'); fs.writeSync(out, '# model ' + m.name + '\n# cwd ' + cwd + '\n\n');
    try { return await new Promise((yes, no) => { const c = launch(command, args, { cwd, env, stdio: [api ? 'pipe' : 'ignore', out, out], text: api ? '' : prompt }); onChild(c); const t = setTimeout(() => c.kill(), 36e5); if (api) { c.stdin.on('error', () => { }); c.stdin.end(JSON.stringify({ format: m.format, model: m.model, baseUrl: m.baseUrl, key: m.key, prompt, workspace: cwd, db: cwd, data: path.join(cwd, '..', 'none'), project: ROOT, servers: {}, allowed: {} })); } c.on('error', e => { clearTimeout(t); no(new Error('The agent did not start: ' + e.message)); }); c.on('exit', n => { clearTimeout(t); yes(n ?? 1); }); }); }
    finally { clean(); try { fs.closeSync(out); } catch { } }
  }
});
// The page names the cards that the person approved. The phone does the same, with the list "only". The app takes the text of this moment. A task of the person can get its repository from the agent. If an agent adds one to its own card after the approval, the card comes back to the person.
function codeCards(text, only) {
  const now = [], later = {}; let rest = String(text); for (const id of new Set([...rest.matchAll(/\bitems\/([\w-]+)/g)].map(m => m[1]))) {
    const d = readDoc('items', id); if (!d || d.kind === 'you' || d.taken || only && !only.has(id)) continue; const go = d.status === 'approved' || d.status === 'context' && !!d.pr;
    if (go && d.repo) { now.push({ id, card: d }); rest = rest.replace(new RegExp('\\bitems/' + id + '\\b(, )?', 'g'), ''); } else if (go) later[id] = d;
  }
  rest = rest.replace(/, \. /, '. '); return { now, later, text: rest, rest: /\b(items|ideas|meta)\/[\w-]+/.test(rest) };
}
function codeAfter(mine) { for (const [id, card] of Object.entries(mine)) try { const d = readDoc('items', id); if (!d?.repo || !['approved', 'running'].includes(d.status)) continue; if (/^T-/.test(id)) code.add(id, { ...card, repo: d.repo }); else writeDoc('items', id, { ...d, status: 'open', sent: '', note: '', step: '', rev: (d.rev || 1) + 1, at: new Date().toISOString() }); } catch (e) { console.error('[code]', id, e.message); } }
// ---------- the repository of the vault (sync.mjs) ----------
const sync = makeSync({
  find: findCommand, dir: () => vaults.there(vaults.cur()) ? vaults.folder() : '', on: () => !config.sample && !!config.ready, busy: () => running.size > 0, person: () => config.me?.name || '', gits: path.join(HOME, 'git'),
  get: () => config.sync || {}, set: x => { vaults.save(c => { c.sync = { ...(c.sync || {}), ...x }; if (x.mode) c.shared = true; }); config = loadConfig(); vault.changed(); },
  tell: () => { config = loadConfig(); const d = 'data: ' + JSON.stringify({ sync: sync.state() }) + '\n\n'; for (const c of clients) c.write(d); }
});
async function syncApi(method, p, b) {
  if (method === 'POST' && p === '/clone') {
    if (!['hand', 'auto'].includes(b.mode)) throw Object.assign(new Error('Choose how to share.'), { status: 400 }); if (running.size) throw Object.assign(new Error('An agent still works in this vault. Wait until it ends, or stop it.'), { status: 409 }); const at = path.resolve(home(b.parent || '~')); vaults.check(path.join(at, 'x'));
    const r = await sync.clone(b.url, at, b.name), id = vaults.add(r.dir, true); await openVault(id); await sync.handle('POST', '/mode', { mode: b.mode }).catch(e => { if (!e.at) throw e; }); return { ok: true, id };
  }
  return sync.handle(method, p, b);
}
mount();
// In the sample mode this takes the place of an agent: it only marks the cards.
function sampleRun(id, text) {
  const session = 'sample-' + Date.now().toString(36), lr = { fired_at: new Date().toISOString(), session_id: session, status: 'RUNNING', finished_at: '' }, docs = [...new Set(text.match(/\b(items|ideas|runs|meta)\/[\w-]+/g) || [])].map(x => x.split('/')); lastRuns()[id] = { last_run: lr }; let stopped = false;
  const each = (now) => { if (stopped || !config.sample) return; for (const [c, k] of docs) { const d = readDoc(c, k), n = d && sampleResult(c, d, now, () => readDoc('meta', 'deals')); if (n?.deals) writeDoc('meta', 'deals', n.deals); if (n?.doc) writeDoc(c, k, { ...d, ...n.doc }); if (n?.setup) writeDoc('meta', 'setup', { ...readDoc('meta', 'setup'), ...n.setup }); if (n?.suggest) writeDoc('meta', 'suggest', { ...readDoc('meta', 'suggest'), ...n.suggest }); } };
  const t1 = setTimeout(() => each(false), 900), t2 = setTimeout(() => { each(true); running.delete(id); if (lr.status === 'RUNNING') { lr.status = 'SUCCEEDED'; lr.finished_at = new Date().toISOString(); } }, 4200);
  const end = []; running.set(id, { once: (e, f) => end.push(f), kill() { stopped = true; clearTimeout(t1); clearTimeout(t2); running.delete(id); lr.status = 'STOPPED'; lr.finished_at = new Date().toISOString(); for (const f of end) f(); } });
  return { session_id: session, status: 'RUNNING' };
}
const listRuns = () => config.runs.map(r => ({ id: r.id, name: r.name, cron_expression: r.cron || '', enabled: r.enabled !== false, held: !!r.held, next_run_at: r.enabled !== false && r.cron ? nextRun(r.cron)?.toISOString() || null : null, last_run: lastRuns()[r.id]?.last_run || null }));
async function scheduled(r, why = '') { // the run document takes the report, the same as for a run that the person starts
  const key = 'r' + Date.now(), d = { task: r.id, by: 'schedule', why, at: new Date().toISOString(), items: [], status: 'started', session: '', finished: '', step: '', result: '' }; writeDoc('runs', key, d);
  try { const x = await fire(r.id, 'This is a scheduled run. The run document is runs/' + key + '. Do the full run.', 'schedule'); writeDoc('runs', key, { ...readDoc('runs', key), session: x.session_id }); } catch (e) { writeDoc('runs', key, { ...d, status: 'failed', finished: new Date().toISOString(), result: 'The run did not start: ' + e.message }); throw e; }
}
// ---------- the phone ----------
// Its decisions start the same run as a decision in the window. If an agent works now, the new work waits.
const TASK = 'run-decisions'; let workT = null; const startWork = (ms = 3000) => { // "byPhone": the cards that a person decided on a paired phone. Only these can change a repository from here
  clearTimeout(workT); workT = setTimeout(() => phoneWork().catch(e => console.error('[phone]', e.message)), ms); workT.unref?.(); };
async function phoneWork() {
  const L = listCol('items').map(d => ({ ...d.data, id: d.id })).filter(x => !x.sent && (x.status === 'context' || x.status === 'approved' && x.kind !== 'you' || x.status === 'rejected' && x.note && !x.learned)); if (!L.length) return; if (running.has(TASK)) return startWork(20000);
  const key = 'r' + Date.now(), at = new Date().toISOString(), refs = L.map(x => 'items/' + x.id), mark = sent => { for (const x of L) { const d = rawDoc('items', x.id); if (d) writeDoc('items', x.id, { ...d, sent }); } }; mark(at); writeDoc('runs', key, { task: TASK, by: 'phone', why: 'You decided on your phone: ' + L.map(x => x.id).join(', '), at, items: refs, status: 'started', session: '', finished: '', step: '', result: '' });
  try { const x = await fire(TASK, 'New work in the database: ' + refs.join(', ') + '. Read these documents. Carry out the approved work and learn from the rejected cards. The run document is runs/' + key + '.', 'phone'); writeDoc('runs', key, { ...readDoc('runs', key), session: x.session_id }); }
  catch (e) { mark(''); try { fs.unlinkSync(file('runs', key)); } catch { } changed('runs'); if (e.code === 'already_running') return startWork(20000); if (e.code === 'no_repository') return startWork(120000); throw e; }
}
// The runs that a phone can start: the ones that need no choice. "Your decisions" starts itself after a decision.
const phoneRuns = () => config.runs.filter(r => r.id !== TASK && !r.held).slice(0, 40).map(r => { const l = lastRuns()[r.id]?.last_run; return { id: r.id, name: String(r.name || r.id).slice(0, 80), what: String(r.what || '').slice(0, 300), state: running.has(r.id) ? 'running' : /FAIL/.test(l?.status || '') ? 'failed' : l ? 'done' : '', last: l?.fired_at || '' }; });
async function phoneRun(id) {
  const key = 'r' + Date.now(), at = new Date().toISOString(); writeDoc('runs', key, { task: id, by: 'phone', why: 'You started it on your phone', part: '', context: '', at, items: [], status: 'started', session: '', finished: '', step: '', result: '' });
  try { const x = await fire(id, 'The person started this run by hand on the phone. The run document is runs/' + key + ' in the app database. Read it first. Do the full run.', 'phone'); writeDoc('runs', key, { ...readDoc('runs', key), session: x.session_id }); }
  catch (e) { try { fs.unlinkSync(file('runs', key)); } catch { } changed('runs'); throw e; }
}
const cardFiles = x => config.sample || !vaults.alive() ? [] : filesOf(x, { folder: vaults.folder(), blobs: inData('blobs'), stored: id => path.join(dbDir(), 'files', id + '.json') });
const phone = makePhone({ files: cardFiles, list: listCol, readDoc, writeDoc, work: ids => { state.byPhone = [...new Set([...(state.byPhone || []), ...ids])].slice(-200); saveState(); startWork(); }, crm: () => !!(config.sample || settings.crm()), currency: () => config.currency || 'EUR', runs: phoneRuns, start: phoneRun, vault: () => ({ id: config.sample ? 'sample' : vaults.cur()?.id || '', name: config.sample ? 'Sample data' : vaults.cur() ? vaults.nameOf(vaults.cur()) : '' }), log: t => { try { fs.appendFileSync(inData('logs', 'phone.log'), new Date().toISOString() + ' ' + t.replace(/[\r\n]/g, ' ') + '\n'); } catch { } } });
let lastTick = Date.now(); const planned = {}; // the local minute of the last planned start, so that the double hour in autumn starts a run one time
setInterval(() => { const now = new Date(); for (const r of config.runs) { if (r.enabled === false || !r.cron) continue; const n = nextRun(r.cron, new Date(lastTick)); if (!n || n > now || config.sample || !config.ready || !vaults.alive() || loadConfig().runs.find(x => x.id === r.id)?.enabled === false) continue; const at = n.toLocaleString('sv-SE'); if (planned[r.id] === at) continue; planned[r.id] = at; sync.claim(['run_' + r.id + '_' + at]).then(o => o.size ? null : scheduled(r)).catch(e => console.error('[schedule]', r.id, e.message)); } lastTick = now.getTime(); }, 30000).unref?.();

// ---------- tool calls from the app ----------
// A message goes out from one computer only. If the repository does not answer, nothing goes out.
async function callTool(server, tool, args) {
  const key = config.sample || !config.sync?.mode ? '' : server === 'Send' && /^(email|invite|draft)$/.test(tool) && args?.item ? 'send_' + args.item : server === 'Slack' && tool === 'slack_send_message' ? 'slack_' + crypto.createHash('sha256').update(JSON.stringify([args?.channel_id, args?.message])).digest('hex').slice(0, 24) : ''; if (!key) return callNow(server, tool, args);
  let other; try { other = await sync.claim([key]); } catch (e) { throw Object.assign(new Error(e.message), { code: 'refused' }); } if (other.size) throw Object.assign(new Error('Another computer with this vault sends this already, or sent it. Wait until its changes are here.'), { code: 'refused' });
  try { return await callNow(server, tool, args); } catch (e) { if (['refused', 'not_connected', 'tool_error'].includes(e.code)) sync.release([key]).catch(() => { }); throw e; }
}
async function callNow(server, tool, args) {
  if (server === 'Runs') {
    if (tool === 'list_triggers') return { payload: { data: listRuns(), has_more: false } };
    if (tool === 'stop_trigger') return { payload: args.item ? { stopped: code.stop(String(args.item)) } : await stop(args.trigger_id) };
    if (tool === 'fire_trigger') return { payload: await fire(args.trigger_id, args.text || '', 'app') };
  }
  if (config.sample) { if (/^(Send|Slack)$/.test(server)) return { payload: server === 'Send' ? { id: 'sample', threadId: 'sample' } : '', content: [] }; throw Object.assign(new Error('The sample data uses no tools.'), { code: 'not_connected' }); }
  const gone = { Send: tool === 'invite' ? 'Google_Calendar' : 'Gmail', Slack: 'Slack' }[server], away = () => { if (gone && settings.isOff('claude_ai_' + gone)) throw Object.assign(new Error(gone.replace('_', ' ') + ' is disconnected. Connect it in Tools.'), { code: 'not_connected' }); };
  if (server === 'Slack' && !SLACK.has(tool)) throw Object.assign(new Error('The app does not use this function of Slack.'), { code: 'refused' });
  if (server === 'Send') away();
  if (server === 'Send' && tool === 'drafts') return { payload: await sender.drafts(args?.drafts) };
  if (server === 'Send') return sender.send(tool, args || {});
  const map = config.tools[server + '.' + tool] || config.tools[server];
  if (server === 'Slack' && !(map && settings.has(map.server) && !settings.isOff(map.server))) { away(); return sender.slack(tool, args || {}); } // no own Slack server: use the Claude account
  if (!map) throw Object.assign(new Error(`"${server}" is not set up. Connect it in Tools.`), { code: 'not_connected' });
  const a = {}; for (const [k, v] of Object.entries(args || {})) a[(map.args || {})[k] || k] = v;
  const r = await settings.call(map.server, map.tool || tool, a);
  if (r?.isError) throw Object.assign(new Error((r.content || []).map(c => c.text).join(' ').slice(0, 300) || 'tool error'), { code: 'tool_error' });
  return { payload: r?.structuredContent ?? null, content: r?.content || [] };
}

// ---------- http ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.pdf': 'application/pdf', '.ico': 'image/x-icon' };
const body = req => new Promise((res, rej) => { const c = []; let n = 0; req.on('data', d => { n += d.length; if (n > 40 * 1048576) { rej(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); } else c.push(d); }); req.on('end', () => res(Buffer.concat(c))); req.on('error', rej); });
// No other page can show the app in a frame, and the app loads nothing from other computers. So a card cannot send text away in the address of a picture.
const FRAME = { 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "frame-ancestors 'none'" };
const PAGE = { 'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-src blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" };
const SHOW = /^(image\/(png|jpeg|webp|gif)|application\/pdf)$/; // only these files open in the browser. An agent can write each other type, so it downloads.
const send = (res, code, data, type = 'application/json', more = {}) => { const b = Buffer.isBuffer(data) || typeof data === 'string' ? data : JSON.stringify(data); res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', ...FRAME, ...(/^text\/html/.test(type) ? PAGE : {}), ...more }); res.end(b); };

async function sendVault(res, at) { const raw = await fs.promises.readFile(at), b = await jpeg(raw) || raw, h = b.toString('latin1', 0, 12), type = h.startsWith('%PDF-') ? 'application/pdf' : h.startsWith('\x89PNG') ? 'image/png' : h.startsWith('\xff\xd8\xff') ? 'image/jpeg' : h.startsWith('GIF8') ? 'image/gif' : h.startsWith('RIFF') && h.slice(8) === 'WEBP' ? 'image/webp' : ''; return send(res, 200, b, ...(SHOW.test(type) ? [type] : ['application/octet-stream', { 'content-disposition': 'attachment', 'content-security-policy': "sandbox; default-src 'none'" }])); }

export function start(port = +process.env.PORT || config.port || 4774) {
  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname);
      const host = String(req.headers.host || '').replace(/:\d+$/, ''), origin = req.headers.origin;
      if (!['localhost', '127.0.0.1', '[::1]'].includes(host) || (origin && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin))) return send(res, 403, { error: 'local use only' });
      const foreign = (origin && origin.replace(/^https?:\/\//, '') !== req.headers.host) || /^(cross-site|same-site)$/.test(req.headers['sec-fetch-site'] || ''), reads = /^(GET|HEAD)$/.test(req.method); // another local page counts as foreign too
      if (!reads && foreign) return send(res, 403, { error: 'only the app can change this' });
      if (!reads && p !== '/api/blob' && !/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'send JSON' });
      if (p === '/api/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' }); res.write('retry: 2000\n\ndata: ' + JSON.stringify({ v: pageV() }) + '\n\n'); clients.add(res); req.on('close', () => clients.delete(res)); return; }
      if (p === '/mcp') { // another app on this computer, with the key from bridge.mjs. A web page never gets in.
        if (origin || req.headers['sec-fetch-site']) return send(res, 403, { error: 'not for web pages' }); if (!serve.okToken(req.headers.authorization)) return send(res, 401, { error: 'Connect the app in Foki, Settings, Tools.' }); if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
        let by = ''; try { by = decodeURIComponent(req.headers['x-client'] || ''); } catch { } let m; try { m = JSON.parse((await body(req)).toString('utf8')); } catch { return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'This is not JSON.' } }); }
        const r = m && typeof m === 'object' && !Array.isArray(m) ? await serve.answer(m, by.replace(/[^\w .()-]/g, '').slice(0, 40) || 'another app') : { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Send one message at a time.' } }; if (r) return send(res, 200, r); res.writeHead(202, FRAME); return res.end();
      }
      if (p === '/api/find') { if (foreign) return send(res, 403, { error: 'only the app can search' }); return send(res, 200, finder.find(u.searchParams.get('q') || '', { limit: Math.min(200, +u.searchParams.get('n') || 40) })); }
      const seen = req.headers['x-vault']; if (!reads && seen !== undefined && !p.startsWith('/api/settings') && seen !== (vaults.cur()?.id || '')) return send(res, 409, { error: 'Another vault is open now. Reload the window.' });
      if (p.startsWith('/api/db/')) {
        const [col, id] = p.slice(8).split('/');
        if (req.method === 'GET') return id ? send(res, 200, { exists: readDoc(col, id) !== undefined, data: readDoc(col, id) ?? null }) : send(res, 200, { docs: listCol(col) });
        if (!id) return send(res, 400, { error: 'no id' });
        if (req.method === 'DELETE') { try { fs.unlinkSync(file(col, id)); } catch { } changed(col); return send(res, 200, { ok: true }); }
        const d = JSON.parse((await body(req)).toString('utf8') || '{}');
        if (req.method === 'PUT') { writeDoc(col, id, d); return send(res, 200, { ok: true }); }
        if (req.method === 'PATCH') { const old = rawDoc(col, id); if (old === undefined) return send(res, 404, { error: 'not-found' }); writeDoc(col, id, { ...old, ...d }); return send(res, 200, { ok: true }); }
      }
      if (p === '/api/blob' && req.method === 'POST') { if (!vaults.alive()) throw vaults.gone(); const BLOBS = inData('blobs'), raw = await body(req), jpg = await jpeg(raw), b = jpg || raw, id = crypto.createHash('sha256').update(b).digest('hex').slice(0, 32), type = jpg ? 'image/jpeg' : String(req.headers['content-type'] || 'application/octet-stream'); fs.writeFileSync(path.join(BLOBS, id), b); fs.writeFileSync(path.join(BLOBS, id + '.type'), type); return send(res, 200, { id, url: '/_blob/' + id, contentType: type, size: b.length }); }
      // A file in the vault that a card names. The card must exist and name exactly this path.
      if (p.startsWith('/_file/')) { const id = p.slice(7), rel = u.searchParams.get('p') || '', x = /^[\w-]{1,80}$/.test(id) && !config.sample && vaults.alive() ? readDoc('items', id) : null, at = x && paths(x).includes(rel) ? inVault(vaults.folder(), rel) : ''; if (!at) return send(res, 404, 'This file is not in the vault any more.', 'text/plain'); return sendVault(res, at); }
      // A file that a report or a result names, and the files of the tab "Documents"
      if (p === '/api/named' || p === '/_vault') {
        if (foreign) return send(res, 403, { error: 'only the app can read this' }); const [col, id] = (u.searchParams.get('of') || '').split('/'), d = /^(runs|items)$/.test(col) && /^[\w-]{1,80}$/.test(id || '') && !config.sample && vaults.alive() ? readDoc(col, id) : null, L = d ? named([d.report, d.result].filter(Boolean).join('\n'), vaults.folder()) : []; if (p === '/api/named') return send(res, 200, { files: L });
        const rel = u.searchParams.get('p') || '', at = config.sample || !vaults.alive() ? '' : L.some(f => f.path === rel) ? inVault(vaults.folder(), rel) : documents.file(rel) || reports.file(rel); return at ? sendVault(res, at) : send(res, 404, 'This file is not in the vault any more.', 'text/plain'); }
      if (p.startsWith('/api/governance')) { // only the page
        if (foreign || req.method === 'POST' && req.headers['sec-fetch-site'] !== 'same-origin') return send(res, 403, { error: 'only the app can do this' }); if (config.sample || !vaults.alive()) return send(res, 200, { templates: [] });
        return send(res, 200, governance.handle(req.method, p.slice(15), req.method === 'POST' ? JSON.parse((await body(req)).toString('utf8') || '{}') : {})); }
      if (p === '/api/chat' || p.startsWith('/api/chat/')) { // only the page
        if (foreign || req.method === 'POST' && req.headers['sec-fetch-site'] !== 'same-origin') return send(res, 403, { error: 'only the app can do this' }); if (config.sample) return req.method === 'GET' ? send(res, 200, { live: {} }) : send(res, 400, { error: 'The sample data has no chat. Set up your own vault first.' }); if (!vaults.alive()) throw vaults.gone();
        return send(res, 200, await chat.handle(req.method, p.slice(9), req.method === 'POST' ? JSON.parse((await body(req)).toString('utf8') || '{}') : {})); }
      if (p === '/api/report' || p.startsWith('/api/report/')) { // only the page
        if (foreign || req.method === 'POST' && req.headers['sec-fetch-site'] !== 'same-origin') return send(res, 403, { error: 'only the app can do this' }); if (config.sample || !vaults.alive()) return send(res, 200, { on: false });
        return send(res, 200, await reports.handle(req.method, p.slice(11), req.method === 'POST' ? JSON.parse((await body(req)).toString('utf8') || '{}') : {})); }
      if (p.startsWith('/api/documents')) { // only the page
        if (foreign || req.method === 'POST' && req.headers['sec-fetch-site'] !== 'same-origin') return send(res, 403, { error: 'only the app can do this' }); if (config.sample) return req.method === 'GET' ? send(res, 200, { on: false, sample: true, kinds: [], library: [], clients: [], builds: [] }) : send(res, 400, { error: 'The sample data has no documents.' }); if (!vaults.alive()) throw vaults.gone();
        const r = await documents.handle(req.method, p.slice(14) || '/', req.method === 'POST' ? JSON.parse((await body(req)).toString('utf8') || '{}') : {}); return send(res, 200, r); }
      if (p.startsWith('/_blob/')) { const BLOBS = inData('blobs'), id = p.slice(7); if (!/^[\w-]+$/.test(id) || !fs.existsSync(path.join(BLOBS, id))) return send(res, 404, 'This file is not in the local copy.', 'text/plain'); let type = 'application/octet-stream'; try { type = fs.readFileSync(path.join(BLOBS, id + '.type'), 'utf8'); } catch { } const b = fs.readFileSync(path.join(BLOBS, id)), h = b.toString('latin1', 0, 8); type = h.startsWith('%PDF-') ? 'application/pdf' : h.startsWith('\x89PNG') ? 'image/png' : h.startsWith('\xff\xd8\xff') ? 'image/jpeg' : type.split(';')[0].trim().toLowerCase(); return send(res, 200, b, ...(SHOW.test(type) ? [type] : ['application/octet-stream', { 'content-disposition': 'attachment', 'content-security-policy': "sandbox; default-src 'none'" }])); }
      if (p === '/api/tool' && req.method === 'POST') { const { server: s, tool, args } = JSON.parse((await body(req)).toString('utf8')); if (s !== 'Runs' && req.headers['sec-fetch-site'] !== 'same-origin') return send(res, 403, { error: 'only the app can use a tool' }); try { return send(res, 200, await callTool(s, tool, args || {})); } catch (e) { return send(res, 200, { error: { code: e.code || 'unknown', message: e.message } }); } }
      if (p === '/api/tools') return send(res, 200, { servers: [{ server: 'Runs', tools: [{ name: 'fire_trigger' }, { name: 'stop_trigger' }, { name: 'list_triggers' }] }, ...[...new Set(Object.keys(config.tools).map(k => k.split('.')[0]))].map(s => ({ server: s, tools: [] }))] });
      if (p === '/api/config') { config = loadConfig(); return send(res, 200, { app: 'foki', version: VERSION, ready: !!config.ready, sample: !!config.sample, crm: settings.crm(), tests: !config.sample && !!settings.askui(), claude: !!claudeCode() && fs.existsSync(findCommand(config.agent.command)) || !!claudeCode() && onPath(config.agent.command), model: config.agent.model, workspace: vaults.folder(), vaultId: vaults.cur()?.id || '', vaults: vaults.all(), missing: !!vaults.cur() && !vaults.there(vaults.cur()), home: HOME, keys: config.keys || {}, pick: !!globalThis.fokiPick, currency: config.currency || 'EUR', repos: config.repos || [], repo: sync.state(), vault: { sync: config.vaultSync !== false, auto: !!config.vaultAuto, ...vault.state(), ok: state.vault?.ok || '' }, runs: listRuns().map(r => ({ ...r, what: config.runs.find(x => x.id === r.id)?.what || '' })), me: config.me || {} }); }
      if (p.startsWith('/api/log/')) { const lr = lastRuns()[p.slice(9)]?.last_run; const lf = lr?.log && inData('logs', String(lr.log).split(/[\\/]/).pop()); return lf && fs.existsSync(lf) ? send(res, 200, fs.readFileSync(lf), 'text/plain; charset=utf-8') : send(res, 404, 'no log', 'text/plain'); }
      if (p === '/api/tests') { // only the page: agents and other apps cannot start a test
        if (foreign || req.method === 'POST' && req.headers['sec-fetch-site'] !== 'same-origin') return send(res, 403, { error: 'only the app can do this' }); if (config.sample) return send(res, 200, { on: false, projects: [] });
        try { if (req.method !== 'POST') return send(res, 200, await tests.read()); const b = JSON.parse((await body(req)).toString('utf8') || '{}'); return send(res, 200, await tests.start(String(b.project || ''), String(b.plan || ''))); } catch (e) { return send(res, 200, { on: true, error: e.message, projects: [] }); }
      }
      if (p.startsWith('/api/settings')) { // only the app itself, never another local page
        if (foreign) return send(res, 403, { error: 'only the app can change settings' });
        const b = req.method === 'POST' ? JSON.parse((await body(req)).toString('utf8') || '{}') : {}; if (/^\/phone(\/|$)/.test(p.slice(13))) return send(res, 200, await phone.handle(req.method, p.slice(19), b)); if (/^\/sync(\/|$)/.test(p.slice(13))) return send(res, 200, await syncApi(req.method, p.slice(18), b)); const out = await settings.handle(req.method, p.slice(13) || '/', b); if (req.method === 'POST') { finder.changed(); vault.changed(); } return send(res, 200, out);
      }
      if (p === '/oauth/callback') { let t = 'You are signed in', m = 'You can close this window.'; try { await settings.signedIn(u.searchParams); } catch (e) { t = 'The sign-in did not work'; m = e.message; } const esc = x => String(x).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'); return send(res, 200, `<!DOCTYPE html><meta charset="utf-8"><title>${t}</title><style>:root{color-scheme:light dark}body{font:15px/1.5 -apple-system,system-ui,sans-serif;display:grid;place-content:center;height:90vh;text-align:center}h1{font-size:22px;margin:0}</style><h1>${t}</h1><p>${esc(m)}</p>`, 'text/html; charset=utf-8'); }
      const f = path.join(ROOT, 'app', p === '/' ? 'index.html' : p); if (!f.startsWith(path.join(ROOT, 'app')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, 'not found', 'text/plain');
      return send(res, 200, await fsp.readFile(f), TYPES[path.extname(f)] || 'application/octet-stream');
    } catch (e) { send(res, e.status || 500, { error: e.message }); }
  });
  return new Promise((r, no) => server.on('error', no).listen(port, '127.0.0.1', () => { PORT = server.address().port; serve.port(PORT); vault.changed(); phone.listen(); console.log('Foki runs at http://localhost:' + server.address().port); r(server); }));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const s = await start(); if (process.argv.includes('--open')) spawn(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open', process.platform === 'win32' ? ['/c', 'start', 'http://localhost:' + s.address().port] : ['http://localhost:' + s.address().port], { stdio: 'ignore', detached: true }).on('error', () => { });
}
