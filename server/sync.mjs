// Keeps a vault equal with a private Git repository, so that more than one computer or person can use it.
// Off, by hand or automatic: the person chooses it on this computer. The choice never comes from the vault, because a vault can come from another person.
// The app brings two versions together beside the files (merge-tree and an own index) and changes the folder only with the finished result. So there is never a half-finished merge.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
import { launch } from './store.mjs'; import { sameHead } from './vault.mjs';

const bad = (m, status = 400) => Object.assign(new Error(m), { status }), stop = (at, msg, more = {}) => Object.assign(new Error(msg), { at, status: 409, ...more });
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x), stable = x => JSON.stringify(x, (_k, v) => isObj(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v), same = (a, b) => stable(a) === stable(b);
const parse = t => { try { return JSON.parse(t); } catch { return undefined; } }, DB = /^\.foki\/db\/([\w.-]+)\/([\w.-]+)\.json$/, DATA = /^\.foki\/.*\.json$/;

// ---------- two versions of one document ----------
// The status of a card and what belongs to it stay together. The stronger one stays: finished work first, and a "no" is stronger than a "yes", so a mix never starts an agent.
const CARD = ['status', 'note', 'result', 'sent', 'step', 'filed', 'learned', 'stopped', 'taken', 'mail', 'act'], RANK = ['done', 'running', 'rejected', 'context', 'approved', 'delegated', 'waiting', 'failed', 'open'];
const QUIET = new Set(['at', 'rev', 'rank', 'n', 'sent', 'step', 'filed', 'learned', 'next', 'by', 'src', 'checked', 'later', 'laterAt']); // the app writes these. A question about them helps nobody.
const ASK_META = new Set(['direction', 'company', 'people']); // the other documents in meta/ come from agents and tools, and the next run writes them again
const KEYS = ['id', 'slug', 'key', 't', 'text', 'title', 'name', 'k', 'date'];
export async function mergeDoc(b, o, t, { file = '', lines, asks = [] } = {}) {
  const [, col, id] = DB.exec(file) || [], loud = !!col && col !== 'runs' && (col !== 'meta' || ASK_META.has(id));
  async function m(b, o, t, at) {
    if (same(o, t) || same(b, o)) return t; if (same(b, t)) return o; if (o === undefined) return t; if (t === undefined) return o; // changed here and deleted there: it stays
    if (isObj(o) && isObj(t)) { const B = isObj(b) ? b : {}, out = {}; for (const k of new Set([...Object.keys(t), ...Object.keys(o)])) { const v = await m(B[k], o[k], t[k], [...at, k]); if (v !== undefined) out[k] = v; } return out; }
    if (Array.isArray(o) && Array.isArray(t)) return list(Array.isArray(b) ? b : [], o, t, at);
    const k = at.at(-1); if (k === 'rev' && +o && +t) return Math.max(o, t); if (k === 'at' && typeof o === 'string') return o > t ? o : t;
    if (typeof o === 'string' && typeof t === 'string' && lines && /\n/.test(o + t)) { const r = await lines(typeof b === 'string' ? b : '', o, t); if (r.clean) return r.theirs; if (loud) asks.push({ file, field: at, mine: r.mine, theirs: r.theirs }); return r.theirs; }
    if (loud && !QUIET.has(k)) asks.push({ file, field: at, mine: o, theirs: t }); return t;
  }
  async function list(b, o, t, at) {
    const all = [b, o, t], key = KEYS.find(k => all.every(l => l.every(x => isObj(x) && ['string', 'number'].includes(typeof x[k])) && new Set(l.map(x => x[k])).size === l.length)), of = x => key ? String(x[key]) : stable(x), M = l => new Map(l.map(x => [of(x), x])), B = M(b), O = M(o), T = M(t), out = [];
    for (const x of t) { const k = of(x); if (O.has(k)) out.push(await m(B.get(k), O.get(k), x, [...at, key ? { [key]: x[key] } : k])); else if (!B.has(k) || !same(B.get(k), x)) out.push(x); }
    o.forEach((x, i) => { const k = of(x); if (!T.has(k) && (!B.has(k) || !same(B.get(k), x))) { const prev = o.slice(0, i).reverse().map(of).find(p => out.some(y => of(y) === p)); out.splice(prev === undefined ? 0 : out.findIndex(y => of(y) === prev) + 1, 0, x); } }); return out;
  }
  if (col === 'items' && isObj(o) && isObj(t)) {
    const B = isObj(b) ? b : {}, cut = x => Object.fromEntries(Object.entries(x).filter(([k]) => !CARD.includes(k))), part = x => Object.fromEntries(Object.entries(x).filter(([k]) => CARD.includes(k))), mine = !same(o.status, B.status), theirs = !same(t.status, B.status);
    if (mine || theirs) { const r = x => { const i = RANK.indexOf(x.status); return i < 0 ? 99 : i; }, both = mine && theirs && !same(o.status, t.status), win = mine && theirs ? r(o) < r(t) ? o : t : mine ? o : t, out = { ...await m(cut(B), cut(o), cut(t), []), ...part(win) }; if (both) asks.push({ file, field: ['status'], mine: part(o), theirs: part(t), now: win === o ? 'mine' : 'theirs' }); return out; }
  }
  return m(b, o, t, []);
}
// Finds a place in a document again, also in a list whose order changed.
export function setAt(doc, field, value) {
  if (field.length === 1 && field[0] === 'status' && isObj(value)) { for (const k of CARD) if (k in value) doc[k] = value[k]; else delete doc[k]; return true; }
  let x = doc; for (let i = 0; i < field.length; i++) { const f = field[i], last = i === field.length - 1; let k = f; if (isObj(f)) { const [n, v] = Object.entries(f)[0]; k = Array.isArray(x) ? x.findIndex(y => y?.[n] === v) : -1; if (k < 0) return false; } if (last) { x[k] = value; return true; } x = x?.[k]; if (x === undefined || x === null) return false; } return false;
}

// ---------- what never goes to the repository ----------
const NAMES = /(^|\/)(\.env(\.(?!example$|sample$)[^/]*)?|id_(rsa|ed25519|ecdsa)|secrets\.json|\.?mcp\.json|credentials(\.json)?|[^/]+\.(pem|key|p12|pfx|keystore))$/i, OWN = /^\.foki\/(logs\/|phone\/|state\.json$|sync\.json$|db\/meta\/(private|governance|govoff|reportset|reports)\.json$|db\/chats\/)|\.tmp$|(^|\/)(\.DS_Store|\.obsidian\/workspace[^/]*|\.[^/]+\.icloud)$/;
const SECRET = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-ant-[\w-]{20}|\bsk-(proj-)?[A-Za-z0-9_-]{32}|\b[sr]k_live_[A-Za-z0-9]{16}|\bgh[pousr]_[A-Za-z0-9]{30}|\bgithub_pat_\w{30}|\bglpat-[\w-]{20}|\bxox[abprs]-[\w-]{20}|\bAKIA[0-9A-Z]{16}\b|\bAIza[\w-]{35}\b/;
// Git settings of a folder that can start a program. The app does not use such a folder, because it can come from another person.
const DANGER = /^(core\.(sshcommand|gitproxy|askpass)|credential\..*|filter\..*|include(if)?\..*|gpg\..*program|merge\..*\.driver|remote\..*\.(uploadpack|receivepack|vcs|proxy)|url\..*|http\..*|protocol\..*|extensions\.worktreeconfig)$/i;
const BIG = 50 * 1048576, MANY = 25, HOURS = 36e5;

export function repoUrl(t) {
  const s = String(t || '').trim().replace(/\/+$/, ''), n = /^([\w-]+)\/([\w.-]+?)(?:\.git)?$/.exec(s); if (n) return 'https://github.com/' + n[1] + '/' + n[2] + '.git';
  if (/^https:\/\/[^\s@:/]+(:\d+)?\/[^\s?#]+$/.test(s) || /^ssh:\/\/[\w.-]+@[\w.-]+(:\d+)?\/[^\s?#]+$/.test(s) || /^[\w.-]+@[\w.-]+:(?!-)[^\s?#]+$/.test(s)) return s; if (path.isAbsolute(s) && fs.existsSync(s)) return s;
  throw bad(/^https:\/\/[^/]*@/.test(s) ? 'The address holds a key or a name. Write it without this part.' : 'Write the repository as owner/name, or its full address.');
}
const short = u => path.isAbsolute(String(u || '')) ? path.basename(u, '.git') : String(u || '').replace(/^https?:\/\/([^@/]*@)?/, '').replace(/^ssh:\/\//, '').replace(/^[\w.-]+@([\w.-]+):/, '$1/').replace(/^github\.com\//, '').replace(/\.git$/, '');

export function makeSync({ find, dir, get, set, busy = () => false, on = () => true, tell = () => { }, person = () => '', gits = '', quiet = 20000, every = 60000 }) {
  let st = { at: 'off' }, chain = Promise.resolve(), dirty = 0, last = 0, moving = false;
  const mode = () => on() && dir() ? get().mode || '' : '', put = x => { const n = { ...st, ...x }; if (same(n, st)) return; st = n; tell(); };
  const env = more => { const e = { ...process.env }; for (const k of Object.keys(e)) if (/^GIT_(?!CONFIG_(GLOBAL|SYSTEM|NOSYSTEM)$|SSL_)/.test(k)) delete e[k]; return { ...e, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0', GIT_LITERAL_PATHSPECS: '1', GIT_ALLOW_PROTOCOL: 'https:ssh:file', GIT_LFS_SKIP_SMUDGE: '1', SSH_ASKPASS_REQUIRE: 'never', GH_PROMPT_DISABLED: '1', ...more }; };
  function raw(args, { input, cwd = dir(), ms = 180000, more } = {}) {
    return new Promise((yes, no) => {
      const gh = '!"' + find('gh').replace(/\\/g, '/') + '" auth git-credential'; let c; try { c = launch(find('git'), ['-c', 'core.hooksPath=' + path.join(os.tmpdir(), 'foki-no-hooks'), '-c', 'core.fsmonitor=false', '-c', 'commit.gpgsign=false', '-c', 'core.quotePath=false', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', '-c', 'credential.https://github.com.helper=' + gh, ...args], { cwd, env: env(more), stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] }); } catch (e) { return no(e); }
      const out = [], err = []; const t = setTimeout(() => c.kill(), ms); c.stdout.on('data', d => out.push(d)); c.stderr.on('data', d => err.push(d)); if (input !== undefined) { c.stdin.on('error', () => { }); c.stdin.end(input); }
      c.on('error', () => { clearTimeout(t); no(stop('error', 'Git is not on this computer. Install it first.')); }); c.on('close', code => { clearTimeout(t); const b = Buffer.concat(out); yes({ code: code ?? -1, buf: b, out: b.toString('utf8'), err: Buffer.concat(err).toString('utf8') }); });
    });
  }
  // What an answer of Git means for the person
  function why(e) {
    const t = String(e), host = short(st.url).split('/')[0], says = t.split('\n').map(l => l.replace(/^(fatal|error|remote):\s*/i, '').trim()).filter(Boolean).slice(-2).join(' ').replace(/https:\/\/[^@\s/]+@/g, 'https://').slice(0, 300);
    if (/could not resolve|timed out|timeout|failed to connect|couldn't connect|connection (was )?(refused|reset|closed)|network is unreachable|could not read from remote repository[\s\S]*connect/i.test(t)) return stop('offline', 'There is no connection to the repository. Your changes wait on this computer.');
    if (/authentication failed|could not read (username|password)|permission denied \(|invalid username|terminal prompts disabled/i.test(t)) return stop('auth', 'This computer is not signed in to the repository. Run "gh auth login" in a terminal, then try again.');
    if (/GH013|push protection|secret/i.test(t) && /reject|declin/i.test(t)) return stop('refused', 'The repository refused the changes, because it found a key in them. Take the key out of the file. ' + says);
    if (/protected branch|GH006|rule violations/i.test(t)) return stop('refused', 'The branch is protected, so nobody can write to it directly. Allow it for this repository, or use another branch.');
    if (/GH001|large files|exceeds.*limit/i.test(t)) return stop('refused', 'A file is too large for the repository. ' + says);
    if (/repository.*not found|does not exist|does not appear to be a git repository|403|write access/i.test(t)) return stop('auth', 'The repository is not there, or your account cannot use it: ' + (short(st.url) || host) + '.');
    return stop('error', 'Git answered: ' + (says || 'no answer'));
  }
  const git = async (...a) => { const o = isObj(a.at(-1)) ? a.pop() : {}, r = await raw(a, o); if (r.code && !o.ok) throw why(r.err || r.out); return r; }, one = async (...a) => (await git(...a)).out.trim(), names = t => t.split('\0').filter(Boolean);
  const nameArgs = async () => { const have = async k => !!(await git('config', k, { ok: true })).out.trim(); return [...(await have('user.name') ? [] : ['-c', 'user.name=' + (person() || 'Foki')]), ...(await have('user.email') ? [] : ['-c', 'user.email=foki@localhost'])]; };

  // ---------- what this computer remembers ----------
  const memFile = () => path.join(dir(), '.foki', 'sync.json'), mem = () => { const d = parse((() => { try { return fs.readFileSync(memFile(), 'utf8'); } catch { return '{}'; } })()); return isObj(d) ? d : {}; };
  const keep = fn => { const d = mem(); fn(d); const f = memFile(), tmp = f + '.' + process.pid + '.tmp'; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(tmp, JSON.stringify(d, null, 1), { mode: 0o600 }); fs.renameSync(tmp, f); };
  const device = () => { let d = get().device; if (!d) { d = crypto.randomBytes(8).toString('hex'); set({ device: d }); } return d; };

  // ---------- the folder ----------
  // In a cloud drive, the notes can stay. The Git data cannot: the drive copies its files one by one and in any order. "apart" moves them into a folder of this computer, and ".git" becomes a small file with the address.
  const CLOUD = /com~apple~CloudDocs|\/Library\/CloudStorage\/|\/(Dropbox|OneDrive[^/]*|Google Drive)\//i;
  const away = d => { try { const f = path.join(d, '.git'); if (!fs.statSync(f).isFile()) return false; const p = /^gitdir: (.+)$/m.exec(fs.readFileSync(f, 'utf8'))?.[1].trim(); return !!p && !fs.existsSync(path.resolve(d, p)); } catch { return false; } };
  const place = d => { fs.mkdirSync(gits, { recursive: true, mode: 0o700 }); return path.join(gits, path.basename(d).replace(/[^\w.-]+/g, '-') + '-' + crypto.randomBytes(4).toString('hex')); };
  async function apart() {
    const d = dir(), g = d && path.join(d, '.git'); if (!d || !gits) throw bad('Choose a vault first.'); if (busy()) throw bad('An agent works now. Try again after it ends.', 409); if (away(d)) throw bad(AWAY); if (!fs.existsSync(g)) throw bad('This vault has no repository.');
    if (!fs.lstatSync(g).isDirectory()) throw bad('The Git data of this vault is in another folder already.'); if (CLOUD.test(gits + '/')) throw bad('The folder for the Git data is in a cloud drive too.'); if (fs.existsSync(path.join(g, 'index.lock'))) throw bad('Another Git program works in this folder. Try again after it ends.');
    if (['modules', 'worktrees'].some(x => fs.existsSync(path.join(g, x)))) throw bad('This repository has other folders that belong to it. Move its Git data by hand.'); await look().catch(e => { if (e.at !== 'open') throw e; });
    const to = place(d); await git('init', '-q', '--separate-git-dir', to); if (!fs.existsSync(path.join(to, 'HEAD')) || away(d)) throw stop('error', 'The Git data did not move.');
  }
  async function look() {
    const d = dir(); if (!d) return { at: 'none' }; if (away(d)) throw stop('error', AWAY); if (!fs.existsSync(path.join(d, '.git'))) { const up = await raw(['rev-parse', '--show-toplevel'], {}).catch(() => ({ code: 1 })); return up.code ? { at: 'none' } : { at: 'inside', url: '' }; }
    const local = names((await git('config', '--local', '--list', '--name-only', '-z')).out), ill = local.find(k => DANGER.test(k)); if (ill) throw stop('danger', 'The Git settings of this folder can start a program (' + ill + '). Foki does not use such a folder. Remove this setting first.');
    const v = /(\d+)\.(\d+)/.exec(await one('--version')); if (+v?.[1] < 2 || +v?.[1] === 2 && +v[2] < 40) throw stop('error', 'Your Git is too old for this (' + v[0] + '). Install version 2.40 or newer.');
    const gd = path.resolve(d, await one('rev-parse', '--git-dir')), open = [['MERGE_HEAD', 'merge'], ['rebase-merge', 'rebase'], ['rebase-apply', 'rebase'], ['CHERRY_PICK_HEAD', 'cherry-pick'], ['REVERT_HEAD', 'revert'], ['BISECT_LOG', 'bisect']].find(([f]) => fs.existsSync(path.join(gd, f)));
    const branch = (await git('symbolic-ref', '--short', '-q', 'HEAD', { ok: true })).out.trim(), rems = (await one('remote')).split('\n').filter(Boolean), remote = branch && (await git('config', 'branch.' + branch + '.remote', { ok: true })).out.trim() || (rems.includes('origin') ? 'origin' : rems.length === 1 ? rems[0] : ''), url = remote && remote !== '.' ? (await git('remote', 'get-url', remote, { ok: true })).out.trim() : '';
    const base = { url: url.replace(/(https?:\/\/)[^@/]*@/, '$1'), branch, cloud: CLOUD.test(gd + '/') };
    if (open) { const can = !!branch && open[1] === 'merge' && /^[0-9a-f]{40,64}\s*$/.test(fs.readFileSync(path.join(gd, 'MERGE_HEAD'), 'utf8')), files = names((await git('diff', '--name-only', '--diff-filter=U', '-z')).out); throw stop('open', 'Another program started a ' + open[1] + ' in this folder and did not finish it.' + (files.length ? ' ' + files.length + (files.length === 1 ? ' file has' : ' files have') + ' two versions: ' + files.slice(0, 3).join(', ') + (files.length > 3 ? ' and more' : '') + '.' : '') + (can ? ' Foki can finish it. Your later changes stay, and Foki shows you both versions.' : ' Finish it there. Foki changes nothing before that.'), { base, finish: can }); }
    if (!branch) throw stop('error', 'The folder is on no branch. Choose a branch in your Git program first.', { base }); if (!url) return { at: 'noremote', ...base };
    const lock = path.join(gd, 'index.lock'); if (fs.existsSync(lock)) throw stop('wait', Date.now() - fs.statSync(lock).mtimeMs > 6e5 ? 'Another Git program stopped and left a lock: ' + lock + '. If no Git program works now, delete this file.' : 'Another Git program works in this folder now.', { base });
    const up = (await git('config', 'branch.' + branch + '.merge', { ok: true })).out.trim(); return { at: 'ok', ...base, remote, ref: /^refs\/heads\/[^\s:]+$/.test(up) ? up : 'refs/heads/' + branch, head: (await git('rev-parse', '-q', '--verify', 'HEAD', { ok: true })).out.trim() };
  }
  // The changed files, and the ones that stay on this computer with the reason
  async function changes() {
    const d = dir(), go = [], held = [], L = (await git('status', '--porcelain=v1', '-z', '-uall', '--no-renames')).out.split('\0').filter(Boolean).map(l => ({ s: l.slice(0, 2), f: l.slice(3) }));
    for (const { s, f } of L) {
      if (OWN.test(f)) { if (s !== '??' && !/D/.test(s)) held.push({ f, own: !/(private|governance|reportset|reports)\.json$/.test(f), why: 'Numbers about single people and the page Governance stay here. An older version is in the repository already.' }); continue; } const gone = /D/.test(s) && !fs.existsSync(path.join(d, f)); if (gone) { go.push({ f, s: 'deleted' }); continue; }
      let w = '', z; try { z = fs.lstatSync(path.join(d, f)); } catch { continue; } if (z.isSymbolicLink()) w = 'It is a link to another place.'; else if (z.isDirectory()) w = 'It is a repository of its own.'; else if (NAMES.test(f)) w = 'It can hold keys.'; else if (z.size > BIG) w = 'It is larger than 50 MB.';
      else if (z.size < 4 * 1048576) { const t = fs.readFileSync(path.join(d, f), 'utf8'); if (SECRET.test(t)) w = 'It holds a key.'; else if (DATA.test(f) && parse(t) === undefined) w = 'It is damaged or somebody writes it now.'; else if (DB.test(f) && /"private"\s*:\s*true/.test(t)) w = 'It is private.'; else if (/^<{7} /m.test(t) && /^>{7} /m.test(t)) w = 'It still holds two versions.'; }
      if (w) held.push({ f, why: w }); else go.push({ f, s: s === '??' || /A/.test(s) ? 'new' : 'changed' });
    }
    const priv = held.filter(h => DB.test(h.f)).map(h => { try { return fs.readFileSync(path.join(d, h.f), 'utf8'); } catch { return ''; } }).join('\n'); // a file on a private card is private too
    return { held, go: go.filter(x => { const b = /^\.foki\/blobs\/([\w-]+?)(\.type)?$/.exec(x.f); if (!b || x.s !== 'new' || !priv.includes(b[1])) return true; held.push({ f: x.f, why: 'It belongs to a private card.' }); return false; }) };
  }
  const label = f => { const m = DB.exec(f); if (!m) return f; if (m[1] !== 'items') return m[1] === 'meta' ? 'Data: ' + m[2] : m[1] === 'runs' ? 'Report of a run' : m[1] + ': ' + m[2]; try { return m[2] + ' ' + (JSON.parse(fs.readFileSync(path.join(dir(), f), 'utf8')).title || ''); } catch { return m[2]; } };
  const cnt = go => go.filter(x => !/^(foki\/|\.foki\/\.gitignore$)/.test(x.f)).length || (go.length ? 1 : 0);
  const words = go => { const t = go.filter(x => /\/items\//.test(x.f)), n = go.filter(x => !x.f.startsWith('.foki/')), o = go.length - t.length - n.length, c = (n, w) => n + ' ' + w + (n === 1 ? '' : 's'); return [t.length ? t.length < 4 ? t.map(x => label(x.f).slice(0, 70)).join(', ') : c(t.length, 'task') : '', n.length && c(n.length, 'note'), o && c(o, 'data file')].filter(Boolean).join(', ') || 'Changes'; };
  async function commit(L, { go, held }, message) {
    const staged = new Set(names((await git('diff', '--cached', '--name-only', '--no-renames', '-z')).out)), back = held.map(h => h.f).filter(f => staged.has(f)); if (back.length) { if (L.head) await git('reset', '-q', '--pathspec-from-file=-', '--pathspec-file-nul', { input: back.join('\0') }); else await git('rm', '-q', '--cached', '--pathspec-from-file=-', '--pathspec-file-nul', { input: back.join('\0') }); }
    if (!go.length) return L.head; await git('add', '-A', '--pathspec-from-file=-', '--pathspec-file-nul', { input: go.map(x => x.f).join('\0') });
    if (!(await git('diff', '--cached', '--quiet', { ok: true })).code) return L.head; await git(...await nameArgs(), 'commit', '-q', '-m', String(message || '').trim().slice(0, 300) || words(go)); return one('rev-parse', 'HEAD');
  }

  // ---------- two versions of the vault ----------
  const anc = async (a, b) => !(await git('merge-base', '--is-ancestor', a, b, { ok: true })).code, diff = async (a, b, ...x) => names((await git('diff', '--name-only', '--no-renames', '-z', ...x, a, b)).out);
  const blob = async (c, f) => { const r = await git('cat-file', 'blob', c + ':' + f, { ok: true }); return r.code ? undefined : r.buf; }, text = b => b === undefined ? undefined : b.toString('utf8');
  async function lines(b, o, t) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'foki-merge-')); try { ['o', 'b', 't'].forEach((n, i) => fs.writeFileSync(path.join(d, n), [o, b, t][i])); const run = (...f) => raw(['merge-file', '-p', ...f, 'o', 'b', 't'], { cwd: d }), r = await run(); if (r.code < 0 || r.code > 127) return { clean: false, mine: o, theirs: t }; return r.code === 0 ? { clean: true, mine: r.out, theirs: r.out } : { clean: false, mine: (await run('--ours')).out, theirs: (await run('--theirs')).out }; } finally { fs.rmSync(d, { recursive: true, force: true }); }
  }
  const number = (ids, id) => { const m = /^([A-Za-z]+-)(\d+)$/.exec(id); if (!m) { let n = 2; while (ids.has(id + '-' + n)) n++; ids.add(id + '-' + n); return id + '-' + n; } const n = Math.max(0, ...[...ids].map(x => x.startsWith(m[1]) && /^\d+$/.test(x.slice(m[1].length)) ? +x.slice(m[1].length) : 0)) + 1, k = m[1] + String(n).padStart(m[2].length, '0'); ids.add(k); return k; };
  const rename = (x, map) => typeof x === 'string' ? map[x] || x.replace(/\bitems\/([\w-]+)/g, (a, k) => map[k] ? 'items/' + map[k] : a) : Array.isArray(x) ? x.map(y => rename(y, map)) : isObj(x) ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, rename(v, map)])) : x;
  const like = (t, d) => Buffer.from(/^\{\n  "/.test(t || '') ? JSON.stringify(d, null, 2) + '\n' : JSON.stringify(d, null, 1));
  async function join(mine, theirs) {
    const base = (await git('merge-base', mine, theirs, { ok: true })).out.trim().split('\n')[0]; if (!base) throw stop('error', 'The folder and the repository have no common history. Open the repository as a vault of its own.');
    const r = await git('-c', 'merge.renames=false', 'merge-tree', '--write-tree', '-z', '--name-only', '--no-messages', mine, theirs, { ok: true }); if (r.code > 1 || r.code < 0) throw why(r.err); const [tree, ...clash] = r.out.split('\0').filter(Boolean);
    const A = await diff(base, mine), T = new Set(await diff(base, theirs)), both = A.filter(f => T.has(f)), work = new Set([...clash, ...both.filter(f => DATA.test(f))]), asks = [], map = {}, set = new Map();
    // Two people made a new task with the same number: mine gets the next free number, also in the documents that name it.
    const items = async c => (await git('ls-tree', '-z', '--name-only', c, '.foki/db/items/', { ok: true })).out.split('\0').map(f => DB.exec(f)?.[2]).filter(Boolean), ids = new Set([...await items(mine), ...await items(theirs), ...disk()]);
    for (const f of both) { const m = DB.exec(f); if (m?.[1] !== 'items' || await blob(base, f)) continue; const o = parse(text(await blob(mine, f))), t = parse(text(await blob(theirs, f))); if (isObj(o) && isObj(t) && o.title !== t.title) { const k = number(ids, m[2]); map[m[2]] = k; const x = rename(o, map); if (+x.n) x.n = +(/\d+$/.exec(k)?.[0] || x.n); set.set('.foki/db/items/' + k + '.json', like('', x)); } }
    if (Object.keys(map).length) for (const f of A) if (DB.test(f) && !work.has(f)) { const t = text(await blob(mine, f)); if (t && Object.keys(map).some(k => t.includes(k))) work.add(f); }
    for (const f of work) {
      const [b, o0, t] = [await blob(base, f), await blob(mine, f), await blob(theirs, f)], id = DB.exec(f)?.[1] === 'items' && DB.exec(f)[2]; if (id && map[id]) { set.set(f, t); continue; }
      if (DATA.test(f)) { const [B, O, X] = [b, o0, t].map(x => x === undefined ? undefined : parse(text(x))), O2 = rename(O, map); if (O === undefined) set.set(f, t ?? null); else if (X === undefined) set.set(f, t === undefined && b !== undefined && same(B, O) ? null : like(text(o0), O2)); else set.set(f, like(text(t), await mergeDoc(rename(B, {}), O2, X, { file: f, lines, asks }))); continue; }
      if (o0 === undefined || t === undefined) { set.set(f, o0 ?? t ?? null); continue; }
      if (o0.includes(0) || t.includes(0) || o0.length + t.length > 4e6) { set.set(f, t); const e = path.posix.extname(f); set.set(f.slice(0, f.length - e.length) + ' (version of ' + (person().replace(/[^\p{L}\p{N} .-]/gu, '').trim() || 'another computer') + ' ' + new Date().toLocaleDateString('sv-SE') + ')' + e, o0); continue; }
      const T = text(t), x = await lines(sameHead(text(b) ?? '', T), sameHead(text(o0), T), T); set.set(f, Buffer.from(x.theirs)); if (!x.clean) asks.push({ file: f, field: [], mine: x.mine, theirs: x.theirs });
    }
    let out = tree; if (set.size) {
      const ix = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'foki-index-')), 'index'), more = { GIT_INDEX_FILE: ix }; try { await git('read-tree', tree, { more }); const info = []; for (const [f, c] of set) { if (c == null) { info.push('0 ' + '0'.repeat(40) + '\t' + f); continue; } const m = /^(100\d+)/.exec((await git('ls-tree', theirs, f, { ok: true })).out)?.[1] || '100644'; info.push(m + ' ' + (await git('hash-object', '-w', '--stdin', { input: c })).out.trim() + '\t' + f); } await git('update-index', '-z', '--index-info', { more, input: info.join('\0') + '\0' }); out = (await git('write-tree', { more })).out.trim(); } finally { fs.rmSync(path.dirname(ix), { recursive: true, force: true }); }
    }
    return { sha: (await git(...await nameArgs(), 'commit-tree', out, '-p', mine, '-p', theirs, '-m', 'Brings two versions together')).out.trim(), asks, map };
  }
  const disk = () => { try { return fs.readdirSync(path.join(dir(), '.foki', 'db', 'items')).filter(n => n.endsWith('.json')).map(n => n.slice(0, -5)); } catch { return []; } };
  // Brings the folder to a finished version. Git refuses it if a file changed in the meantime, so no work in the folder is lost.
  async function apply(from, to, { index, keepHead } = {}) {
    const more = index ? { GIT_INDEX_FILE: index } : {};
    if (from === to) return; const d = dir();
    for (const f of await diff(from, to, '--diff-filter=A')) { const m = DB.exec(f), p = path.join(d, f); if (m?.[1] !== 'items' || !fs.existsSync(p)) continue; const ids = new Set([...disk(), ...(await git('ls-tree', '-z', '--name-only', to, '.foki/db/items/')).out.split('\0').map(x => DB.exec(x)?.[2]).filter(Boolean)]), k = number(ids, m[2]), x = parse(fs.readFileSync(p, 'utf8')); if (!isObj(x)) continue; if (+x.n) x.n = +(/\d+$/.exec(k)?.[0] || x.n); fs.writeFileSync(path.join(d, '.foki', 'db', 'items', k + '.json'), JSON.stringify(x, null, 1)); fs.unlinkSync(p); } // a private task had this number
    await git('update-index', '-q', '--refresh', { ok: true, more }); const r = await git('read-tree', '-m', '-u', from, to, { ok: true, more });
    if (r.code) { const f = /(?:Entry|file|files?)\s+'([^']+)'/.exec(r.err)?.[1] || /'([^']+)' (?:not uptodate|would be)/.exec(r.err)?.[1] || ''; if (/not uptodate|would be overwritten|would be removed/i.test(r.err)) throw stop('overlap', 'Others changed ' + (f ? '"' + label(f) + '"' : 'a file') + ', and your version stays on this computer. Give your file another name. Then the version of the others can come.', { file: f }); throw why(r.err); }
    if (!keepHead) await git('update-ref', '-m', 'foki', 'HEAD', to, from);
  }

  // Gets the changes of the others and keeps the own changes unshared. The folder gets both, and only the version of the others counts as shared.
  async function blend(head, theirs, c) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'foki-index-')), index = path.join(d, 'index'), more = { GIT_INDEX_FILE: index };
    try {
      await git('read-tree', head, { more }); if (c.go.length) await git('add', '-A', '--pathspec-from-file=-', '--pathspec-file-nul', { more, input: c.go.map(x => x.f).join('\0') }); const tree = (await git('write-tree', { more })).out.trim(), mine = (await git(...await nameArgs(), 'commit-tree', tree, '-p', head, '-m', 'Not shared')).out.trim(), j = await join(mine, theirs);
      if (j.asks.length) throw stop('overlap', 'You and others changed the same text in "' + label(j.asks[0].file) + '". Share your changes. Then Foki shows you both versions.', { file: j.asks[0].file });
      await apply(mine, j.sha, { index, keepHead: true }); await git('update-ref', '-m', 'foki', 'HEAD', theirs, head); await git('read-tree', theirs); await git('update-index', '-q', '--refresh', { ok: true });
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
  }

  // Finishes a merge that another program left open. The folder keeps each text that is only there. Both versions are in the history already, and a question stays for each text with two versions.
  async function finish() {
    const d = dir(); if (busy()) throw bad('An agent works now. Try again after it ends.', 409); let e = null; try { await look(); } catch (x) { e = x; } if (e && !e.finish) throw e; if (!e) return;
    const gd = path.resolve(d, await one('rev-parse', '--git-dir')); if (fs.existsSync(path.join(gd, 'index.lock'))) throw bad('Another Git program works in this folder. Try again after it ends.', 409);
    const head = await one('rev-parse', 'HEAD'), theirs = await one('rev-parse', 'MERGE_HEAD'), open = new Set(names((await git('diff', '--name-only', '--diff-filter=U', '-z')).out)), j = await join(head, theirs), auto = (await git('-c', 'merge.renames=false', 'merge-tree', '--write-tree', '-z', '--name-only', '--no-messages', head, theirs, { ok: true })).out.split('\0')[0], write = [];
    for (const f of new Set([...await diff(head, j.sha), ...await diff(theirs, j.sha), ...open])) {
      const p = path.join(d, f), want = await blob(j.sha, f), now = (() => { try { return fs.lstatSync(p).isFile() ? fs.readFileSync(p) : null; } catch { return undefined; } })(); if (now === null || want === undefined) continue;
      if (now === undefined) { if (open.has(f) || await blob(auto, f) === undefined) write.push([f, want]); continue; } if (now.equals(want)) continue;
      const known = async () => { for (const c of [head, theirs, auto]) { const b = await blob(c, f); if (b && now.equals(b)) return true; } return false; };
      const t = now.toString('utf8'), torn = open.has(f) && /^<{7} /m.test(t) && /^>{7} /m.test(t) || DATA.test(f) && parse(t) === undefined; if (torn || await known()) write.push([f, want, torn && now]); else if (open.has(f)) j.asks = j.asks.filter(a => a.file !== f); // the person finished this file by hand
    }
    for (const [f, want, old] of write) { const p = path.join(d, f); if (old) { const l = path.join(d, '.foki', 'logs'); fs.mkdirSync(l, { recursive: true }); fs.writeFileSync(path.join(l, 'merge-' + Date.now().toString(36) + '-' + path.basename(f)), old, { mode: 0o600 }); } fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p + '.tmp', want); fs.renameSync(p + '.tmp', p); }
    saveAsks(j.asks); await git('read-tree', j.sha); await git('update-ref', '-m', 'foki', 'HEAD', j.sha, head); await git('merge', '--quit'); await git('update-index', '-q', '--refresh', { ok: true }); put({ at: mode() ? 'ok' : 'off', msg: '', asks: (mem().asks || []).length }); dirty = Date.now();
  }

  // ---------- one round: get, bring together, share ----------
  async function anonymous(url) { const m = /^(?:https:\/\/|ssh:\/\/(?:[\w.-]+@)?|[\w.-]+@)(github\.com|gitlab\.com|bitbucket\.org|codeberg\.org)[/:](.+?)(?:\.git)?$/.exec(url); if (!m) return false; const r = await raw(['-c', 'credential.helper=', '-c', 'credential.https://github.com.helper=', 'ls-remote', 'https://' + m[1] + '/' + m[2] + '.git', 'HEAD'], { cwd: os.tmpdir(), ms: 20000 }).catch(() => ({ code: 1 })); return r.code === 0; }
  const AWAY = 'The Git data of this vault is on another computer. Share the vault from that computer. Here you can read and write the notes.';
  const PUBLIC = 'This repository is public. Everybody on the internet could read your vault. Make it private first.';
  async function round({ share = false, message = '', sure = false, take = false } = {}) {
    const L = await look(); if (L.at !== 'ok') { put({ mode: mode(), msg: '', todo: 0, ...L }); return st; } const info = { mode: mode(), url: L.url, branch: L.branch, cloud: L.cloud }; st.url = L.url;
    if (Date.now() - (mem().open || 0) > 24 * HOURS) { if (await anonymous(L.url)) throw stop('public', PUBLIC, { base: info }); keep(m => { m.open = Date.now(); }); }
    const track = 'refs/remotes/' + L.remote + '/' + L.ref.replace('refs/heads/', ''), fetched = await git('fetch', '-q', '--no-tags', '--no-write-fetch-head', L.remote, '+' + L.ref + ':' + track, { ok: true }), fresh = !!fetched.code && /couldn't find remote ref/i.test(fetched.err); if (fetched.code && !fresh) { const e = why(fetched.err); const c = await changes(); throw Object.assign(e, { base: { ...info, todo: cnt(c.go), held: c.held.filter(h => !h.own).length } }); }
    let head = L.head, asks = [], sent = false, got = 0;
    for (let n = 0; ; n++) {
      const c = await changes(), theirs = fresh && !n ? '' : (await git('rev-parse', '-q', '--verify', track, { ok: true })).out.trim(), seen = (await git('rev-parse', '-q', '--verify', 'refs/foki/seen', { ok: true })).out.trim(), base = { ...info, todo: cnt(c.go), held: c.held.filter(h => !h.own).length };
      if (theirs && seen && !await anc(seen, theirs) && !(head && await anc(theirs, head))) { // somebody took something out of the history. A merge would bring it back.
        if (!take) throw stop('rewritten', 'Somebody replaced the history of the repository, for example to take out a key. Your version would bring the old text back.', { base }); const mine = await commit({ head }, c, message || words(c.go)); await git('branch', 'foki-before-' + Date.now().toString(36), mine); await apply(mine, theirs); await git('update-ref', 'refs/foki/seen', theirs); head = theirs; take = false; continue;
      }
      const lost = c.go.filter(x => x.s === 'deleted').length; if (share && lost >= MANY && !sure) throw stop('many', lost + ' files are not in the folder any more. Foki shares this only if you want it.', { base });
      if (share) { head = await commit({ head }, c, message); sure = false; } if (!head) { put({ ...base, at: 'ok', msg: '', asks: (mem().asks || []).length }); return st; }
      if (theirs && theirs !== head) { const was = head; if (await anc(head, theirs)) { if (share || !c.go.length) await apply(head, theirs); else await blend(head, theirs, c); head = theirs; } else if (!await anc(theirs, head)) { if (!share) { put({ ...base, at: 'both', msg: 'Others shared new changes. Share yours, then Foki brings both together.', ahead: +await one('rev-list', '--count', theirs + '..' + head) }); return st; } const j = await join(head, theirs); await apply(head, j.sha); head = j.sha; asks.push(...j.asks); } if (was !== head) got = (await diff(was, head)).length; }
      const ahead = theirs ? +await one('rev-list', '--count', theirs + '..' + head) : 1; if (theirs) await git('update-ref', 'refs/foki/seen', theirs);
      if (share && (ahead || !theirs)) {
        const p = await git('push', '--porcelain', L.remote, head + ':' + L.ref, { ok: true }); if (p.code) { if (/non-fast-forward|fetch first|stale info|cannot lock ref|incorrect old value/i.test(p.out + p.err) && n < 6) { await new Promise(r => setTimeout(r, 200 + Math.random() * 800 * (n + 1))); await git('fetch', '-q', '--no-tags', '--no-write-fetch-head', L.remote, '+' + L.ref + ':' + track); saveAsks(asks); asks = []; continue; } saveAsks(asks); throw Object.assign(why(p.out + p.err), { base }); }
        await git('update-ref', track, head); await git('update-ref', 'refs/foki/seen', head); if (!(await git('config', 'branch.' + L.branch + '.merge', { ok: true })).out.trim()) { await git('config', 'branch.' + L.branch + '.remote', L.remote); await git('config', 'branch.' + L.branch + '.merge', L.ref); } sent = true;
      }
      saveAsks(asks); const now = share || got ? await changes() : c, left = !share && ahead && theirs ? ahead : 0; put({ ...info, at: 'ok', msg: '', todo: cnt(now.go), ahead: left, held: now.held.filter(h => !h.own).length, asks: (mem().asks || []).length, ok: new Date().toISOString(), ...(got ? { got: { n: got, at: new Date().toISOString() } } : {}), ...(sent ? { sent: new Date().toISOString() } : {}) });
      if (!now.go.length && !left && !busy()) await release(Object.entries(mem().claims || {}).filter(([k, at]) => !k.startsWith('run_') || Date.now() - new Date(at) > 48 * HOURS).map(([k]) => k)).catch(() => { }); return st;
    }
  }
  const saveAsks = l => { if (l.length) keep(m => { const old = m.asks || [], k = a => a.file + JSON.stringify(a.field); m.asks = [...old.filter(o => !l.some(a => k(a) === k(o))), ...l.map(a => ({ id: crypto.randomBytes(5).toString('hex'), at: new Date().toISOString(), title: label(a.file), ...a }))].slice(-200); }); };
  const failed = e => { put({ mode: mode(), ...(e.base || {}), at: e.at === 'overlap' && mode() === 'auto' ? 'ok' : e.at || 'error', msg: e.message, asks: (mem().asks || []).length }); return st; };
  // One after the other. An agent that writes now keeps the folder as it is.
  function go(o = {}) { const p = chain.then(async () => { if (!mode() && !o.first) return st; if (busy() && !o.force) { if (o.share && o.click) throw bad('An agent works now. Share after it ends.', 409); return st; } moving = true; last = Date.now(); const d = dirty; try { const r = await round(o); if (dirty === d) dirty = 0; return r; } catch (e) { if (!e.at) console.error('[sync]', e.message); failed(e.at ? e : stop('error', e.message)); if (o.click) throw e; return st; } finally { moving = false; } }); chain = p.catch(() => { }); return p; }
  const NEEDS = new Set(['many', 'rewritten', 'public', 'danger', 'open', 'refused', 'auth', 'error']); // these need the person, so the app looks again less often
  function tick(now = Date.now()) { const m = mode(); if (!m || moving || busy()) return; const calm = dirty && now - dirty >= quiet; if (NEEDS.has(st.at) ? now - last >= 5 * every : m === 'auto' && calm || now - last >= every) return go({ share: m === 'auto' && (!dirty || calm) }); if (m === 'hand' && dirty && now - dirty >= 3000 && st.at !== 'open') { dirty = 0; chain = chain.then(async () => { const c = await changes(); put({ todo: cnt(c.go), held: c.held.filter(h => !h.own).length }); }).catch(() => { }); } }
  const timer = setInterval(() => tick(), Math.min(2000, quiet)); timer.unref?.();

  // ---------- a mark in the repository, so that two computers never do the same work ----------
  // The mark is a commit without files under refs/foki/claim/. The repository accepts only the first one. It holds a random number of this computer and nothing of the vault.
  const refOf = k => 'refs/foki/claim/' + k.replace(/[^\w-]/g, '_');
  // The other computer can be finished already, and its result is not in this folder yet.
  async function doneThere(L, k) {
    const id = k.replace(/^send_/, ''), f = '.foki/db/items/' + id + '.json', track = 'refs/remotes/' + L.remote + '/' + L.ref.replace('refs/heads/', ''), get = async c => { const b = await blob(c, f), d = b && parse(b.toString('utf8')); return isObj(d) ? d : null; }; if (!/^[\w-]+$/.test(id) || /^(run|slack)_/.test(k)) return false;
    const r = await get(track), base = L.head && (await git('merge-base', L.head, track, { ok: true })).out.trim().split('\n')[0], b = base ? await get(base) : null; if (!r) return false; return (r.status !== b?.status && ['running', 'done'].includes(r.status)) || (r.mail?.state !== b?.mail?.state && ['sending', 'sent', 'unsure'].includes(r.mail?.state));
  }
  async function claim(keys) {
    if (!mode() || !keys.length) return new Set(); const now = k => { try { return parse(fs.readFileSync(path.join(dir(), '.foki', 'db', 'items', k + '.json'), 'utf8'))?.status; } catch { return ''; } }, was = keys.map(now); await go({ force: true }); if (['none', 'noremote', 'inside', 'off'].includes(st.at)) return new Set(); const no = m => Object.assign(bad(m, 409), { code: 'no_repository' }); if (['public', 'danger', 'rewritten'].includes(st.at)) throw no(st.msg);
    const L = await look().catch(e => { throw no(e.message); }), me = device(), other = new Set(), ls = await raw(['ls-remote', L.remote, ...keys.map(refOf)]); if (ls.code) throw no(why(ls.err).at === 'offline' ? 'There is no connection to the repository. So Foki cannot check if another computer does this already. Try again later.' : why(ls.err).message);
    const have = new Map(ls.out.trim().split('\n').filter(Boolean).map(l => l.split('\t').reverse())), tree = (await git('mktree', { input: '' })).out.trim(), sha = (await git('-c', 'user.name=Foki', '-c', 'user.email=foki@localhost', 'commit-tree', tree, '-m', me)).out.trim();
    for (const [i, k] of keys.entries()) if (was[i] !== now(k) && ['running', 'done'].includes(now(k)) || await doneThere(L, k)) other.add(k);
    for (const k of keys) {
      if (other.has(k)) continue; const r = refOf(k), old = have.get(r) || ''; if (old) { await git('fetch', '-q', '--no-tags', '--no-write-fetch-head', L.remote, r, { ok: true }); const [by, at] = (await git('log', '-1', '--format=%s%n%ct', old, { ok: true })).out.trim().split('\n'); if (by === me) continue; if (Date.now() - at * 1000 < 24 * HOURS) { other.add(k); continue; } }
      const p = await git('push', '--porcelain', '--force-with-lease=' + r + ':' + old, L.remote, sha + ':' + r, { ok: true }); if (!p.code) continue; if (/stale info|reject|cannot lock ref|already exists/i.test(p.out + p.err)) other.add(k); else throw no(why(p.out + p.err).message);
    }
    const mine = keys.filter(k => !other.has(k)); if (mine.length) keep(m => { m.claims = { ...(m.claims || {}), ...Object.fromEntries(mine.map(k => [k, new Date().toISOString()])) }; }); return other;
  }
  async function release(keys) { const have = mem().claims || {}, l = keys.filter(k => have[k]); if (!l.length) return; const L = await look(); await git('push', '-q', L.remote, ...l.map(k => ':' + refOf(k)), { ok: true }); keep(m => { for (const k of l) delete m.claims?.[k]; }); }

  // ---------- connect ----------
  async function connect(t) {
    const url = repoUrl(t), d = dir(); if (!d) throw bad('Choose a vault first.'); const L = await look(); if (L.at === 'inside') throw bad('This vault is a part of a larger repository. Foki needs a folder that is a repository of its own.'); if (L.url) throw bad('This vault has a repository already: ' + short(L.url));
    st.url = url; const heads = await raw(['ls-remote', '--heads', url]); if (heads.code) throw why(heads.err); if (heads.out.trim()) throw bad('There are files in this repository already. Open it as a vault of its own: "Open another vault", then "From a repository".'); if (await anonymous(url)) throw bad(PUBLIC);
    if (L.at === 'none') await git('init', '-q', '-b', 'main'); await git('remote', 'add', 'origin', url); if (L.at === 'none' && gits && CLOUD.test(d + '/')) await apart(); return look();
  }
  async function clone(t, parent, name) {
    const url = repoUrl(t), n = String(name || short(url).split('/').pop() || '').replace(/[\\/:*?"<>|\0-\x1f]/g, ' ').trim().replace(/^\.+/, '').slice(0, 60), at = path.resolve(parent), d = path.join(at, n); if (!n) throw bad('Write a name.'); if (!fs.existsSync(at)) throw bad('This folder does not exist: ' + at); if (fs.existsSync(d) && fs.readdirSync(d).length) throw bad('There is a folder "' + n + '" with files already. Choose another name.');
    st.url = url; if (await anonymous(url)) throw bad(PUBLIC); const r = await raw(['clone', '-q', '--no-tags', '-o', 'origin', ...(gits && CLOUD.test(d + '/') ? ['--separate-git-dir', place(d)] : []), '--', url, d], { cwd: at, ms: 1200000 }); if (r.code) throw why(r.err); return { dir: d, empty: !!(await raw(['rev-parse', '-q', '--verify', 'HEAD'], { cwd: d })).code };
  }
  async function answer(id, keepWhat) {
    const a = (mem().asks || []).find(x => x.id === id); if (!a) throw bad('This question is not open any more.'); if (!['mine', 'theirs', 'both'].includes(keepWhat)) throw bad('Choose one version.'); if (busy()) throw bad('An agent works now. Try again after it ends.', 409); const f = path.join(dir(), a.file), write = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p + '.tmp', t); fs.renameSync(p + '.tmp', p); };
    if (a.field.length) { const d = parse(fs.readFileSync(f, 'utf8')); if (!isObj(d) || !setAt(d, a.field, a[keepWhat === 'both' ? 'theirs' : keepWhat])) throw bad('This place is not in the document any more.'); write(f, JSON.stringify(d, null, 1)); }
    else if (keepWhat === 'mine') write(f, a.mine); else if (keepWhat === 'both') { const e = path.extname(f), s = f.slice(0, f.length - e.length); let n = s + ' (my version)' + e; for (let i = 2; fs.existsSync(n); i++) n = s + ' (my version ' + i + ')' + e; write(n, a.mine); }
    keep(m => { m.asks = (m.asks || []).filter(x => x.id !== id); }); put({ asks: (mem().asks || []).length }); dirty = Date.now(); return { ok: true };
  }
  async function detail() { let c = { go: [], held: [] }, L = {}; try { L = await look(); if (L.at === 'ok') { c = await changes(); if (mode()) put({ todo: cnt(c.go), held: c.held.filter(h => !h.own).length }); } } catch (e) { L = { at: e.at || 'error', msg: e.message, finish: !!e.finish, ...(e.base || {}) }; } return { ...state(), finish: !!L.finish, ...(mode() ? L.finish ? { at: 'open', msg: L.msg } : {} : { ...L, name: short(L.url) }), files: c.go.slice(0, 300).map(x => ({ ...x, t: label(x.f) })), total: c.go.length, heldFiles: c.held.filter(h => !h.own).slice(0, 100).map(h => ({ ...h, t: label(h.f) })), questions: (mem().asks || []).map(a => ({ id: a.id, file: a.file, title: a.title, field: a.field, mine: a.mine, theirs: a.theirs, now: a.now || 'theirs', note: !a.field.length })) }; }
  function state() { const m = mode(); return { ...st, mode: m, name: short(st.url), moving, ...(m ? {} : { at: 'off' }) }; }
  async function handle(method, p, b = {}) {
    if (!on()) throw bad('The sample data has no repository.'); if (method === 'GET') return detail();
    if (p === '/mode') { const m = b.mode; if (!['', 'hand', 'auto'].includes(m)) throw bad('Choose how to share.'); if (m) { const L = await look(); if (L.at !== 'ok') throw bad(L.at === 'inside' ? 'This vault is a part of a larger repository. Foki needs a folder that is a repository of its own.' : 'Connect a repository first.'); if (await anonymous(L.url)) throw bad(PUBLIC); } else await release(Object.keys(mem().claims || {})).catch(() => { }); set({ mode: m }); st = { at: m ? 'ok' : 'off', url: st.url }; if (m) await go({ share: m === 'auto', first: true }); tell(); return state(); }
    if (p === '/apart') { const r = chain.then(apart); chain = r.catch(() => { }); await r; return detail(); } if (p === '/finish') { const r = chain.then(finish); chain = r.catch(() => { }); await r; tell(); return detail(); } if (p === '/connect') { await connect(b.url); return detail(); } if (p === '/share') { await go({ share: true, click: true, message: b.message, sure: !!b.sure, take: !!b.take }); return state(); }
    if (p === '/get') { await go({ share: mode() === 'auto', click: true }); return state(); } if (p === '/answer') return answer(b.id, b.keep); throw bad('This is not known.', 404);
  }
  return { state, handle, clone, claim, release, go, tick, touch: f => { if (!/^\.git(\/|$)/.test(f) && !OWN.test(f)) dirty = Date.now(); }, reset: () => { st = { at: 'off' }; dirty = 0; last = 0; }, idle: () => chain, close: () => clearInterval(timer), quiet: () => { dirty = 1; last = 0; } };
}
