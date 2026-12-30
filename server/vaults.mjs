// The vaults: one folder for each company or project. All data of a vault is in its folder .foki/, so the app itself keeps nothing.
// Only on this computer, in ~/.foki: the list of the vaults, keys, sign-ins, and what agents can use. A vault can be shared or come from another person.
// So a vault never decides which program starts, which tools agents use, or which run starts itself.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
import { HOME, env, writePrivate, setKeysDir } from './store.mjs';

const bad = (m, status = 400) => Object.assign(new Error(m), { status });
const CONFIG = env('CONFIG') || path.join(HOME, 'config.json'), IN_VAULT = ['name', 'me', 'currency', 'keys', 'runs', 'vaultSync'], OWN_ME = ['me', 'keys'], ofAll = IN_VAULT.filter(k => !OWN_ME.includes(k)), IN_APP = ['port', 'quickKey', 'models', 'agent', 'serve', 'ready', 'sample', 'vaults', 'vault'];
const pick = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => keys.includes(k))), omit = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const soft = f => { try { const d = JSON.parse(fs.readFileSync(f, 'utf8')); return d && typeof d === 'object' && !Array.isArray(d) ? d : {}; } catch { return {}; } };
const strict = f => { if (!fs.existsSync(f)) return {}; try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { throw bad(path.basename(f) + ' is not valid JSON. Correct the file first: ' + f); } };
const put = (f, d) => { const t = JSON.stringify(d, null, 2) + '\n'; try { if (fs.readFileSync(f, 'utf8') === t) return; } catch { } writePrivate(f, t); };
export const home = p => String(p || '.').trim().replace(/^~(?=$|[\\/])/, () => os.homedir());
const isDir = d => { try { return fs.statSync(d).isDirectory(); } catch { return false; } }, empty = d => !fs.readdirSync(d).some(n => n !== '.DS_Store'), within = (a, b) => a === b || a.startsWith(b + path.sep), real = d => { try { return fs.realpathSync.native(d); } catch { return d; } };
const kept = r => ({ id: r.id, name: String(r.name || r.id).slice(0, 60), ...(r.what ? { what: String(r.what).slice(0, 140) } : {}), cron: String(r.cron || ''), enabled: r.enabled !== false, ...(r.model ? { model: String(r.model) } : {}) });

export function makeVaults({ root }) {
  const base = () => soft(path.join(root, 'config.default.json')), app = () => soft(CONFIG);
  const list = (a = app()) => (Array.isArray(a.vaults) ? a.vaults : []).filter(v => v?.id && v.path), cur = (a = app()) => list(a).find(v => v.id === a.vault) || null;
  const here = id => path.join(HOME, 'vaults', String(id || 'none').replace(/[^\w-]/g, '')), dataOf = v => path.join(v.path, '.foki'), setFile = v => path.join(dataOf(v), 'settings.json');
  const own = (read = soft) => { const a = read(CONFIG), v = cur(a), l = read(path.join(here(v?.id), 'config.json')); return { ...a, ...l, ...(v ? pick(read(setFile(v)), l.shared ? ofAll : IN_VAULT) : {}) }; };
  const there = v => !!v && isDir(v.path), alive = () => app().sample ? true : there(cur());
  const gone = () => { const v = cur(); return bad(v ? 'The folder of your vault is not there: ' + v.path : 'Choose a vault first.', 409); };

  // Each setting goes into its own place: the vault, this computer for this vault, or this computer for all vaults.
  function save(fn) {
    const c = own(strict), v = cur(); fn(c); const inVault = { ...pick(c, c.shared ? ofAll : IN_VAULT), ...(v && c.shared ? pick(strict(setFile(v)), OWN_ME) : {}) }; /* more than one person uses a shared vault, so name and shortcuts stay on this computer */ if (inVault.runs) inVault.runs = inVault.runs.map(kept); if (v && !there(v)) throw gone();
    if (v) { fs.mkdirSync(dataOf(v), { recursive: true }); put(setFile(v), inVault); }
    put(path.join(here(v?.id), 'config.json'), { ...omit(c, [...IN_APP, ...IN_VAULT]), ...(v ? c.shared ? pick(c, OWN_ME) : {} : inVault) }); put(CONFIG, pick(c, IN_APP));
  }
  const promptFile = r => /^own-/.test(r.id) ? path.join(cur() ? dataOf(cur()) : here(), 'prompts', r.id + '.md') : [path.join(HOME, 'prompts', path.basename(r.prompt)), path.resolve(root, r.prompt)].find(f => fs.existsSync(f)) || path.resolve(root, r.prompt);
  // A run starts itself only if the person set its time and its text on this computer. An agent, another computer or a vault from another person cannot do that.
  const mark = r => { let t = ''; if (/^own-/.test(r.id)) try { t = fs.readFileSync(promptFile(r), 'utf8'); } catch { } return crypto.createHash('sha256').update(JSON.stringify([r.id, r.cron || '', t])).digest('hex').slice(0, 32); };
  function load() {
    const b = base(), o = own(), std = b.runs || [], mine = (Array.isArray(o.runs) ? o.runs : []).filter(r => r && (std.some(s => s.id === r.id) || /^own-[a-z0-9]+$/.test(r.id)));
    const runs = [...mine.map(r => ({ ...(std.find(s => s.id === r.id) || {}), ...kept(r) })), ...std.filter(s => !mine.some(r => r.id === s.id))].map(r => { const held = !!r.cron && r.enabled !== false && o.starts?.[r.id] !== mark(r); return held ? { ...r, enabled: false, held } : r; });
    return { ...b, ...o, agent: { ...(b.agent || {}), ...(o.agent || {}) }, tools: { ...(b.tools || {}), ...(o.tools || {}) }, runs };
  }
  const started = id => { const r = (own().runs || []).find(x => x.id === id); save(c => { c.starts = { ...(c.starts || {}) }; if (r?.cron && r.enabled !== false) c.starts[id] = mark(r); else delete c.starts[id]; }); };

  // ---------- open, create and find vaults ----------
  function check(p, id) {
    if (!String(p || '').trim()) throw bad('Write the folder.'); const d = path.resolve(home(p)), r = real(d), h = real(HOME);
    if (d === path.parse(d).root || r === real(os.homedir())) throw bad('Choose a folder of its own. Agents can change each file in it.'); if (within(r, h) || within(h, r)) throw bad('This folder holds the settings of the app. Choose another one.');
    if (fs.existsSync(d) && !isDir(d)) throw bad('This is a file. Choose a folder.');
    const o = list().find(v => v.id !== id && real(v.path) !== r && (within(r, real(v.path)) || within(real(v.path), r))); if (o) throw bad('This folder and your vault "' + nameOf(o) + '" are in each other. Each vault needs its own folder, because agents can read all of it.'); return d;
  }
  const nameOf = v => String(soft(setFile(v)).name || '').trim() || path.basename(v.path);
  // Git must never get the logs, the numbers about single people and the page Governance. An older vault gets the missing lines.
  function ignore(d) { const g = path.join(d, '.foki', '.gitignore'); let t = ''; try { t = fs.readFileSync(g, 'utf8'); } catch { } const L = t.split(/\r?\n/).map(x => x.trim()), add = ['logs/', 'phone/', 'state.json', 'sync.json', '*.tmp', 'db/meta/private.json', 'db/meta/governance.json', 'db/meta/govoff.json', 'db/meta/reportset.json', 'db/meta/reports.json', 'db/chats/'].filter(x => !L.includes(x)); if (add.length) fs.writeFileSync(g, (t && !t.endsWith('\n') ? t + '\n' : t) + add.join('\n') + '\n'); }
  // Makes the folder ready. A new or empty folder gets a copy of the starter vault. A folder with files gets only .foki/.
  function prepare(d) {
    try { fs.mkdirSync(d, { recursive: true }); if (empty(d)) fs.cpSync(path.join(root, 'vault'), d, { recursive: true }); const f = path.join(d, '.foki'); for (const s of ['db', 'blobs', 'logs', 'prompts']) fs.mkdirSync(path.join(f, s), { recursive: true }); ignore(d); }
    catch (e) { throw bad('The app cannot write in this folder: ' + e.message); }
  }
  // `shared`: the vault comes from a repository, so the name of the person is not the one in the vault.
  function add(p, shared) {
    const d = check(p), old = list().find(v => real(v.path) === real(d)); if (old) return old.id; if (!isDir(d)) throw bad('This folder does not exist: ' + d);
    const was = own(); prepare(d); const id = crypto.randomUUID().slice(0, 8), first = !list().length, v = { id, path: d }, f = setFile(v), s = soft(f);
    if (first && isDir(here())) { fs.renameSync(here(), here(id)); const c = path.join(here(id), 'config.json'); put(c, omit(soft(c), IN_VAULT)); } // tools that the person connected before the first vault
    if (!shared || !fs.existsSync(f)) put(f, { ...pick(was, ['me', 'currency', 'keys']), ...pick(s, IN_VAULT) }); const lc = path.join(here(id), 'config.json'); put(lc, { vaultAuto: !shared, ...soft(lc), ...(shared ? { shared: true, ...pick(was, OWN_ME) } : {}) });
    put(CONFIG, { ...strict(CONFIG), vaults: [...list(), v] }); return id;
  }
  function create(name, parent) {
    const n = String(name || '').replace(/[\\/:*?"<>|\0-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 60); if (!n) throw bad('Write a name.'); const at = path.resolve(home(parent || '~')); if (!isDir(at)) throw bad('This folder does not exist: ' + at);
    const d = check(path.join(at, n)); if (fs.existsSync(d) && !empty(d)) throw bad('There is a folder "' + n + '" with files already. Open it, or choose another name.'); fs.mkdirSync(d, { recursive: true }); return add(d);
  }
  const change = (id, fn) => { if (!list().some(v => v.id === id)) throw bad('This vault is not known.'); const a = strict(CONFIG); put(CONFIG, { ...a, ...fn(a) }); };
  const use = id => change(id, () => ({ vault: id }));
  const move = (id, p) => { const d = check(p, id); if (!isDir(d)) throw bad('This folder does not exist: ' + d); if (list().some(v => v.id !== id && real(v.path) === real(d))) throw bad('This folder is another vault in your list.'); change(id, a => ({ vaults: a.vaults.map(v => v.id === id ? { ...v, path: d } : v) })); prepare(d); };
  const forget = id => { if (cur()?.id === id && there(cur())) throw bad('Open another vault first.'); change(id, a => ({ vaults: a.vaults.filter(v => v.id !== id), ...(a.vault === id ? { vault: '' } : {}) })); fs.rmSync(here(id), { recursive: true, force: true }); /* its sign-ins and rights on this computer. The vault stays. */ };
  // The vaults that Obsidian knows on this computer. The app reads only their folders from the settings of Obsidian.
  const show = p => within(p, os.homedir()) ? '~' + p.slice(os.homedir().length) : p; // short, for the page
  function found() {
    const f = env('OBSIDIAN') || path.join(process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support') : process.platform === 'win32' ? process.env.APPDATA || os.homedir() : path.join(os.homedir(), '.config'), 'obsidian', 'obsidian.json'), have = list().map(v => real(v.path));
    return Object.values(soft(f).vaults || {}).filter(v => typeof v?.path === 'string' && isDir(v.path) && !have.includes(real(v.path))).sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 6).map(v => ({ path: v.path, show: show(v.path), name: path.basename(v.path) }));
  }

  // Version 1 kept the data in ~/.foki. This copies all of it into the vault, checks the copy, and puts the old files into one folder.
  function migrate() {
    const a = app(), src = env('DATA') || path.join(HOME, 'data'), files = d => { try { return fs.readdirSync(d, { recursive: true }).filter(n => { try { return fs.statSync(path.join(d, n)).isFile(); } catch { return false; } }); } catch { return []; } };
    if (a.vaults || !(a.ready || files(path.join(src, 'db')).length)) return null;
    const ws = a.workspace || '~/' + (['Foki', 'Naucrates', 'Steering'].find(n => fs.existsSync(path.join(os.homedir(), n))) || 'Foki'), d = path.resolve(HOME, home(ws)), v = { id: crypto.randomUUID().slice(0, 8), path: d }, to = dataOf(v), fresh = !files(path.join(to, 'db')).length;
    check(d); prepare(d); const part = ['db', 'blobs', 'logs', 'state.json', 'sent.json'];
    if (fresh) { for (const n of part) if (fs.existsSync(path.join(src, n))) fs.cpSync(path.join(src, n), path.join(to, n), { recursive: true }); for (const n of ['db', 'blobs']) for (const f of files(path.join(src, n))) if (!fs.readFileSync(path.join(src, n, f)).equals(fs.readFileSync(path.join(to, n, f)))) throw new Error('The copy of ' + f + ' is not equal.'); }
    const pd = path.join(HOME, 'prompts'), mine = files(pd).filter(n => /^own-[a-z0-9]+\.md$/.test(n)); for (const n of mine) if (!fs.existsSync(path.join(to, 'prompts', n))) fs.copyFileSync(path.join(pd, n), path.join(to, 'prompts', n));
    const s = pick(a, IN_VAULT); if (s.runs) s.runs = s.runs.map(kept); put(setFile(v), { ...s, ...pick(soft(setFile(v)), IN_VAULT) });
    const sec = soft(env('SECRETS') || path.join(HOME, 'secrets.json')), mcp = path.resolve(HOME, a.agent?.mcpConfig || 'mcp.json'), h = here(v.id); if (sec.oauth) put(path.join(h, 'secrets.json'), { oauth: sec.oauth }); if (fs.existsSync(mcp)) put(path.join(h, 'mcp.json'), soft(mcp));
    put(path.join(h, 'config.json'), omit(a, [...IN_APP, ...IN_VAULT, 'workspace'])); const ag = omit(a.agent || {}, ['mcpConfig']);
    const old = path.join(HOME, 'before-version-2'); fs.mkdirSync(old, { recursive: true }); try { fs.copyFileSync(CONFIG, path.join(old, 'config.json')); } catch { }
    put(CONFIG, { ...pick(a, IN_APP), ...(a.agent ? { agent: ag } : {}), vaults: [v], vault: v.id }); // from here on, the vault is the only place
    const l = own(); for (const r of l.runs || []) if (r.cron && r.enabled !== false) { const c = path.join(h, 'config.json'), x = soft(c); put(c, { ...x, starts: { ...(x.starts || {}), [r.id]: mark(r) } }); }
    if (sec.oauth) writePrivate(env('SECRETS') || path.join(HOME, 'secrets.json'), JSON.stringify(omit(sec, ['oauth']), null, 1));
    for (const [f, n] of [[src, 'data'], [mcp, 'mcp.json'], ...mine.map(n => [path.join(pd, n), n])]) try { if (fs.existsSync(f) && !fs.existsSync(path.join(old, n))) fs.renameSync(f, path.join(old, n)); } catch (e) { console.error('[vault]', e.message); }
    return d;
  }

  return { check, load, save, own, cur, list, there, alive, gone, here, home: d => here(cur()?.id), started, promptFile, add, create, use, move, forget, found, migrate, nameOf, prepare, keys: () => setKeysDir(here(cur()?.id)),
    // The folder of all data now. The sample data never goes into a vault.
    data: () => app().sample ? path.join(HOME, 'sample') : cur() ? dataOf(cur()) : path.join(here(), 'data'), folder: () => cur()?.path || '',
    all: () => { const c = cur(); return list().map(v => ({ id: v.id, name: nameOf(v), path: v.path, show: show(v.path), there: there(v), open: v.id === c?.id })); } };
}
