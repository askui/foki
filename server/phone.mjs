// The door for a phone. It is a second server, only for the phones that the person connected, and it is off at the start.
// The main server still answers only this computer. This door does not pass a request on to it: it has two addresses, /pair and /sync, and a short list of actions.
// If the person wants it, a phone that is far away uses an encrypted folder in iCloud Drive for the same changes. The computer opens nothing to the internet.
// A phone never sends a message, never starts a tool and never changes a setting. A card that sends something waits for a press on the computer.
import https from 'node:https'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
import { HOME, writePrivate } from './store.mjs'; import { qr, qrPath } from './qr.mjs';

const FILE = path.join(HOME, 'phone.json'), sha = s => crypto.createHash('sha256').update(s).digest('hex'), same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b)), bad = (m, status = 400) => Object.assign(new Error(m), { status });
const read = () => { try { const d = JSON.parse(fs.readFileSync(FILE, 'utf8')); return { devices: [], done: [], ...d }; } catch { return { devices: [], done: [] }; } }, save = d => writePrivate(FILE, JSON.stringify(d, null, 1));

// ---------- the certificate: made here, one time. The phone gets its fingerprint with the QR code and accepts no other one. ----------
const tlv = (t, ...c) => { const b = Buffer.concat(c), n = b.length, l = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255]; return Buffer.concat([Buffer.from([t, ...l]), b]); };
function certificate() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }), alg = tlv(0x30, Buffer.from('06082a8648ce3d040302', 'hex')), name = tlv(0x30, tlv(0x31, tlv(0x30, Buffer.from('0603550403', 'hex'), tlv(0x0c, Buffer.from('Foki')))));
  const at = y => tlv(0x18, Buffer.from(new Date(Date.now() + y * 31557600000).toISOString().replace(/[-:T]|\.\d+/g, ''))), serial = crypto.randomBytes(16); serial[0] = serial[0] & 0x7f | 1;
  const tbs = tlv(0x30, tlv(0xa0, tlv(2, Buffer.from([2]))), tlv(2, serial), alg, name, tlv(0x30, at(-0.01), at(20)), name, publicKey.export({ type: 'spki', format: 'der' })), der = tlv(0x30, tbs, alg, tlv(3, Buffer.from([0]), crypto.sign('sha256', tbs, privateKey)));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: '-----BEGIN CERTIFICATE-----\n' + der.toString('base64').replace(/.{64}/g, '$&\n').trim() + '\n-----END CERTIFICATE-----\n', print: crypto.createHash('sha256').update(der).digest('base64url') };
}

// ---------- the way over iCloud Drive, for a phone that is not in the same network ----------
// The phone and the computer never meet there. Each one writes one file in the folder "Foki" and reads the file of the other one. Both files are encrypted.
// The key comes from the key of the phone. The computer has only its hash, so the hash in phone.json is a secret too: it never leaves this computer.
const derive = (hash, what) => Buffer.from(crypto.hkdfSync('sha256', Buffer.from(hash, 'hex'), 'foki-box-1', what, 32));
export const boxName = hash => derive(hash, 'name').subarray(0, 16).toString('hex');
export const seal = (hash, who, data) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', derive(hash, 'key'), iv); c.setAAD(Buffer.from('foki-box-1|' + who)); return Buffer.concat([iv, c.update(JSON.stringify(data), 'utf8'), c.final(), c.getAuthTag()]); };
export const unseal = (hash, who, b) => { const c = crypto.createDecipheriv('aes-256-gcm', derive(hash, 'key'), b.subarray(0, 12)); c.setAAD(Buffer.from('foki-box-1|' + who)); c.setAuthTag(b.subarray(-16)); return JSON.parse(Buffer.concat([c.update(b.subarray(12, -16)), c.final()]).toString('utf8')); };
const CLOUD = process.env.FOKI_CLOUD || (process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Mobile Documents', 'com~apple~CloudDocs') : ''),
  // 'drive' is the folder "Foki" in iCloud Drive. 'drive:<path>' is a folder that the person chose, for example the vault. The path always ends with one of two names, stays in iCloud Drive, and its folder must exist.
  real = p => { try { return fs.realpathSync(p); } catch { return ''; } }, placeOf = n => {
    if (!CLOUD) return ''; if (n === 'drive') return path.join(CLOUD, 'Foki'); if (typeof n !== 'string' || n.length > 1000 || !n.startsWith('drive:') || n.includes('\0')) return '';
    const parts = n.slice(6).split('/'), ok = parts.at(-1) === 'Foki' || parts.at(-1) === 'phone' && parts.at(-2) === '.foki'; if (!ok || parts.some(p => !p || p === '.' || p === '..')) return '';
    const base = real(CLOUD), at = real(path.join(CLOUD, ...parts.slice(0, -1))); return base && at && (at === base || at.startsWith(base + path.sep)) && fs.statSync(at).isDirectory() ? path.join(at, parts.at(-1)) : '';
  }, cloudOk = n => n === 'drive' || !!placeOf(n), boxOf = v => path.join(placeOf(v.cloud), boxName(v.hash));
const emptyBox = v => { if (CLOUD && cloudOk(v.cloud)) try { fs.rmSync(boxOf(v), { recursive: true, force: true }); fs.rmdirSync(placeOf(v.cloud)); } catch { } }; // rmdir takes only an empty folder

// ---------- the progress of a key result. The page has the same rules (gnum, lowT, share), and a test compares them. ----------
export const gnum = t=>{const x=String(t??'').replace(/(?<![\d.,])([1-9]\d{0,2})((?:[ \u00a0'\u2019]\d{3})+)(?!\d)/g,(m,a,b)=>a+b.replace(/\D/g,'')).replace(/(?<![\d.,])([1-9]\d{0,2})((?:[.,]\d{3})+)(?!\d)(\s?%)?/g,(m,a,b,c)=>c&&b.length===4?m:a+b.replace(/\D/g,'')+(c||'')),m=x.match(/-?\d+(?:[.,]\d+)?/);if(!m)return null;const u=x.slice(m.index+m[0].length).match(/^\s?(?:(k|tsd|thousand)|(M|[Mm]io|[Mm]n|[Mm]illion|m(?=\s?(?:EUR|USD|\u20ac|\$)))|(bn|[Bb]illion))(?![A-Za-z])/);return Math.round(parseFloat(m[0].replace(',','.'))*(u?u[1]?1e3:u[2]?1e6:1e9:1)*1e6)/1e6};
const lowT = t=>/\b(or less|or fewer|at most|less than|fewer than|below|under|no more than|up to|max(imum)?)\b|^\s*[<\u2264]/i.test(t||''), low = g => g.low ?? (lowT(g.target) || gnum(g.target) === 0), share = (c, t, l) => c == null || t == null ? null : t === 0 ? (c <= 0 ? 100 : l ? 0 : null) : l ? (c <= t ? 100 : t / c * 100) : c / t * 100;

// ---------- only the same network ----------
export const near = a => { const p = String(a || '').replace(/^::ffff:/, ''), [x, y] = p.split('.').map(Number); return /^\d+\.\d+\.\d+\.\d+$/.test(p) && (x === 10 || x === 127 || x === 172 && y > 15 && y < 32 || x === 192 && y === 168 || x === 169 && y === 254); };
const hosts = () => { const l = os.hostname().replace(/\.local$/i, ''), ip = Object.entries(os.networkInterfaces()).filter(([n]) => !/^(utun|awdl|llw|bridge|docker|veth|vmnet|vboxnet)/.test(n)).flatMap(([, v]) => v).filter(i => i.family === 'IPv4' && !i.internal && near(i.address)).map(i => i.address); return [...new Set([...ip, ...(/^[\w-]+$/.test(l) ? [l + '.local'] : [])])].slice(0, 4); };

// ---------- what the phone sees, and what it can do ----------
const T = x => /^T-\d+$/.test(x.id), stuck = x => x.status === 'failed' && !x.filed, fresh = x => x.status === 'done' && !x.filed && x.by !== 'hand', todo = x => (T(x) || x.taken) && x.kind === 'you' && x.status === 'open' && !x.ask, open = x => x.status === 'open' && !todo(x) || stuck(x) || fresh(x), cut = (s, n) => typeof s === 'string' ? s.slice(0, n) : '';
// The approval of these cards sends something, so it needs the button on the computer.
const sends = x => !stuck(x) && !fresh(x) && !!(x.slack?.id || x.invite || x.flow || x.mail || /gmail draft|email/i.test(x.type || ''));
const mailDraft = x => /gmail draft|email/i.test(x.type || '') && x.kind !== 'you' && !!x.draft && !(x.slack?.id || x.invite || x.flow || x.mail) && !stuck(x) && !fresh(x); // the phone can ask for a draft, which goes to nobody
// Why a card is back, and what it follows from. The page has the same words (trail): change both.
const stamp = s => { const d = new Date(s || ''); return isNaN(d) ? '' : ' on ' + d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', ' at'); };
const trail = x => { const a = (Array.isArray(x.asked) ? x.asked : []).at(-1), last = a?.note && Math.abs(Date.parse(a.at) - Date.parse(x.sent)) < 6e5, did = T(x) ? 'You gave this to an agent' : last ? 'You asked for a change' : 'You approved this';
  return fresh(x) ? { k: 'Result', v: x.sent ? did + stamp(x.sent) + '.' : 'An agent finished this.' } : stuck(x) ? { k: 'Not finished', v: x.sent ? did + stamp(x.sent) + '. The agent needs your step.' : 'The agent needs your step.' } : a?.note && +x.rev > 1 ? { k: 'Version ' + x.rev, v: 'You asked: ' + cut(a.note, 160) } : T(x) && x.kind === 'agent' ? { k: 'Your task', v: 'An agent prepared it. Now you decide.' } : null; };
const origin = (x, L) => { const p = x.from && x.from !== x.id && L.find(i => i.id === x.from); return p ? { k: cut(p.title, 300), v: cut(p.result, 600) } : null; };
const view = (x, L = []) => ({ ...(o => o ? { trail: o } : {})(trail(x)), ...(o => o ? { from: o } : {})(origin(x, L)), id: x.id, title: cut(x.title, 300), sub: cut(x.sub, 300), agent: cut(x.agent, 60), type: cut(x.type, 60), state: stuck(x) ? 'stuck' : fresh(x) ? 'finished' : 'open', after: cut(x.after, 6000), why: cut(x.why, 12000), facts: (Array.isArray(x.facts) ? x.facts : []).slice(0, 4).map(f => ({ k: cut(String(f?.k ?? ''), 60), v: cut(String(f?.v ?? ''), 200) })), draft: cut(x.draftEdited || x.draft, 12000), needsNote: cut(x.needsNote, 600), due: cut(x.due, 10), rank: +x.rank || 3, note: cut(x.note, 4000), result: cut(x.result, 12000), link: /^https:\/\//.test(x.link || '') ? cut(x.link, 500) : '', you: x.kind === 'you', private: !!x.private, sends: sends(x), mail: mailDraft(x), at: cut(x.at, 40), rev: +x.rev || 1 });
// A short list for each part of the page Numbers: its summary, or its first tiles. "meta/private" (numbers about single people) never goes to the phone.
const figures = n => (Array.isArray(n?.sections) ? n.sections : []).map(s => { const all = (Array.isArray(s.blocks) ? s.blocks : []).flatMap(b => b?.type === 'hero' ? [b] : b?.type === 'tiles' && Array.isArray(b.items) ? b.items.map(t => ({ at: b.at, ...t })) : []).filter(t => t?.k), short = Array.isArray(s.summary) && s.summary.length ? s.summary.filter(t => t?.k) : all;
  return { id: cut(String(s.id || s.title), 60), title: cut(s.title, 80), rows: short.slice(0, 8).map(t => { const f = { ...all.find(o => o.k === t.k), ...t }; return { k: cut(String(f.k), 100), v: cut(String(f.v ?? ''), 60), s: cut(f.s, 400), at: cut(f.at || n.date, 10) }; }) }; }).filter(s => s.rows.length).slice(0, 12);
const stepsOf = l => (Array.isArray(l) ? l : []).slice(0, 50).map(c => ({ t: cut(c?.t, 200).trim(), on: !!c?.on })).filter(c => c.t); // the subtasks
// The note of a task. A task that the person wrote in several lines has them in "after".
const noteOf = x => String(x.memo || (x.after && x.after !== x.title ? String(x.after).startsWith(x.title + '\n') ? String(x.after).slice(String(x.title).length + 1).trim() : x.after : ''));
const task = x => ({ id: x.id, title: cut(x.title, 300), memo: cut(noteOf(x), 4000), when: cut(x.when, 10), time: cut(x.time, 5), due: cut(x.due, 10), eve: !!x.eve, high: +x.rank === 1, check: stepsOf(x.check), repeats: !!x.rep, private: !!x.private, at: cut(x.at, 40), rev: +x.rev || 1 });

export function makePhone({ list, readDoc, writeDoc, vault, work, log = () => { } }) {
  let server = null, pair = null, error = '', tries = 0; const seen = new Map();
  const items = () => list('items').map(d => ({ ...d.data, id: d.id })).filter(x => !x.work);
  function state() {
    const now = new Date().toISOString(), L = items(), d = readDoc('meta', 'direction') || {}, H = readDoc('meta', 'krhist')?.hist || {}, M = readDoc('meta', 'metrics') || {}, N = readDoc('meta', 'numbers') || {};
    const tile = id => { for (const s of Array.isArray(N.sections) ? N.sections : []) for (const b of Array.isArray(s.blocks) ? s.blocks : []) for (const t of b?.type === 'hero' ? [b] : b?.type === 'tiles' && Array.isArray(b.items) ? b.items : []) if (t?.k && s.id + '|' + t.k === id) return t; return null; };
    const goals = (Array.isArray(d.goals) ? d.goals : []).map(g => {
      const hand = g.src === 'hand', own = Array.isArray(g.hand) ? g.hand : [], t = !hand && g.tile ? tile(g.tile) : null, n = hand ? own.at(-1) : g.tile ? t && { value: t.v, date: N.date, source: t.s } : M.now?.[g.id], v = /\d/.test(String(n?.value ?? '')) ? String(n.value) : '', A = Array.isArray(H[g.id]) ? H[g.id] : [], B = Array.isArray(M.hist?.[g.id]) ? M.hist[g.id] : [];
      const hist = (hand ? own : [...B.filter(h => !A.some(k => k.date === h?.date)), ...A].filter(h => (h?.date || '') >= (g.srcAt || ''))).filter(h => /^\d{4}-\d\d-\d\d/.test(h?.date || '') && gnum(h.value) != null).sort((x, y) => x.date.localeCompare(y.date)).slice(-60).map(h => ({ date: h.date.slice(0, 10), value: gnum(h.value) })), p = share(gnum(v), gnum(g.target), low(g));
      const tasks = L.filter(x => (x.goal || x.goalProposed) === g.id && x.status !== 'rejected').sort((x, y) => (x.status === 'done') - (y.status === 'done') || String(y.at).localeCompare(String(x.at))).slice(0, 8).map(x => ({ id: x.id, title: cut(x.title, 200), state: x.status === 'done' ? 'done' : /^(approved|running|context)$/.test(x.status) ? 'working' : x.status === 'failed' ? 'stuck' : 'open' }));
      return { id: String(g.id), obj: String(g.obj || ''), name: cut(g.name, 200), target: cut(String(g.target ?? ''), 60), by: cut(g.by, 10), value: cut(v, 60), date: cut(n?.date, 10), share: p == null ? null : Math.max(0, Math.round(p)), low: !!low(g), hand: hand || !g.src && !g.tile, source: cut(hand ? 'You enter this number.' : g.tile ? '"' + g.tile.split('|').slice(1).join('|') + '" on the page Numbers. ' + (n?.source || '') : [g.from && 'From ' + g.from + '.', n?.source || g.rule].filter(Boolean).join(' '), 600), hist, tasks };
    });
    return { vault: vault(), now, notes: true, cards: L.filter(x => open(x) && !(x.later > now)).map(x => view(x, L)), tasks: L.filter(todo).map(task), numbers: figures(readDoc('meta', 'numbers')), vision: cut(d.vision, 600), goals: [{ id: 'end', text: cut(d.end, 600) }, ...(Array.isArray(d.objectives) ? d.objectives : []).map(o => ({ id: String(o.id), text: cut(o.text, 400), detail: cut(o.detail, 1000), by: cut(o.by, 10) }))].filter(o => o.text).map(o => ({ ...o, results: goals.filter(g => g.obj === o.id) })).concat((l => l.length ? [{ id: 'other', text: 'Other key results', results: l }] : [])(goals.filter(g => g.obj !== 'end' && !(Array.isArray(d.objectives) ? d.objectives : []).some(o => String(o.id) === g.obj)))) };
  }
  // One change of the phone. "at" and "rev" are the version that the person saw. If the card is different now, nothing happens.
  // "mine" says that the version on the computer comes from this phone: then a second change without a new copy in between is fine.
  function apply(c, mine) {
    const D = v => /^\d{4}-\d\d-\d\d$/.test(v || '') ? v : '', W = v => v === 'someday' ? v : D(v), now = new Date().toISOString(), note = cut(c.note, 4000).trim();
    if (c.act === 'add') { if (c.gone) return {}; const text = cut(c.text, 4000).trim(); if (!text) throw bad('The task has no text.'); const n = Math.max(0, ...list('items').map(d => /^T-(\d+)$/.exec(d.id)).filter(Boolean).map(m => +m[1])) + 1, id = 'T-' + String(n).padStart(2, '0'), one = text.split('\n')[0], title = one.length > 120 ? one.slice(0, 117) + '...' : one, agent = c.who === 'agent';
      const g = c.goal && (readDoc('meta', 'direction')?.goals || []).find(v => v.id === c.goal), was = g && state().goals.flatMap(o => o.results).find(v => v.id === g.id); writeDoc('items', id, { n, title, sub: '', after: text, why: '', type: 'Task', draft: '', due: D(c.due), ...(W(c.when) ? { when: W(c.when) } : {}), ...(stepsOf(c.check).length ? { check: stepsOf(c.check) } : {}), ...(g ? { goal: g.id, ...(was?.value ? { base: { value: was.value, date: now.slice(0, 10) } } : {}) } : {}), needsNote: '', rank: c.high === true ? 1 : 3, note: '', result: '', link: '', rev: 1, sent: '', at: now, ...(agent ? { kind: 'agent', agent: 'your task', status: 'approved' } : { kind: 'you', agent: 'task', ...(c.done ? { status: 'done', result: 'You did this.', by: 'hand', filed: true } : { status: 'open' }) }) }); return { item: id, made: now + '|1', agent }; }
    if (c.act === 'measure') { const d = readDoc('meta', 'direction') || {}, g = (Array.isArray(d.goals) ? d.goals : []).find(v => v.id === c.item), day = D(c.when) && c.when <= now.slice(0, 10) ? c.when : now.slice(0, 10); if (!g) throw bad('This key result is not there any more.'); if (g.src !== 'hand' && (g.src || g.tile)) throw bad('This number comes from a tool now.'); if (gnum(c.text) == null) throw bad('Write a number, for example 4.');
      const hand = (Array.isArray(g.hand) ? g.hand : []).filter(h => h.date !== day).concat({ date: day, value: cut(c.text, 60).trim() }).sort((a, b) => String(a.date).localeCompare(String(b.date))); writeDoc('meta', 'direction', { ...d, at: now, goals: d.goals.map(v => v.id === g.id ? { ...v, src: 'hand', tile: '', hand } : v) }); return {}; }
    if (!/^[\w-]{1,80}$/.test(c.item || '')) throw bad('This card is not there.'); const x = readDoc('items', c.item) && { ...readDoc('items', c.item), id: c.item }; if (!x || x.work) throw bad('This card is not there any more.');
    if ((cut(x.at, 40) !== (c.at || '') || (+x.rev || 1) !== +c.rev) && !(/^(edit|finish|delete)$/.test(c.act) && mine(c, cut(x.at, 40) + '|' + (+x.rev || 1)))) throw bad('This card changed in the meantime. Look at it again.'); const put = p => { const { id, ...d } = x; writeDoc('items', id, { ...d, at: now, ...p }); };
    if (c.act === 'edit') { if (!todo(x)) throw bad('This task is not open any more.'); const title = cut(c.text, 300).trim(); if (!title) throw bad('The task has no text.'); const was = noteOf(x), memo = typeof c.memo === 'string' && c.memo.trim() !== cut(was, 4000).trim() ? (cut(c.memo, 4000).trim() + was.slice(4000)).trim() : null; // the phone has only the first part of a long note
      put({ title, ...(memo != null ? { memo, after: title } : x.after === x.title ? { after: title } : {}), when: W(c.when), due: D(c.due), ...(D(c.when) ? {} : { time: '' }), ...(W(c.when) === (x.when || '') ? {} : { eve: false }), ...(typeof c.high === 'boolean' && c.high !== (+x.rank === 1) ? { rank: c.high ? 1 : 3 } : {}), ...(Array.isArray(c.check) ? { check: stepsOf(c.check) } : {}) }); return { made: now + '|' + (+x.rev || 1) }; }
    if (c.act === 'finish') { if (!todo(x)) throw bad('This task is not open any more.'); if (x.rep) throw bad('This task repeats. Finish it on your computer.'); put({ status: 'done', result: 'You did this.', by: 'hand', filed: true }); return {}; }
    // A deleted task stays in the vault, and "Put it back" on the computer opens it again. "stopped" says that no agent learns from it.
    if (c.act === 'delete') { if (!todo(x)) throw bad('This task is not open any more.'); put({ status: 'rejected', stopped: true, learned: 'stopped', result: '', sent: '', filed: false }); return {}; }
    if (!open(x)) throw bad('This card is not open any more.');
    if (c.act === 'file') { if (!fresh(x)) throw bad('This card is not finished.'); put({ filed: true, seenAt: now }); return {}; }
    if (c.act === 'draft') { if (!mailDraft(x)) throw bad('The phone cannot make a draft of this card.'); put({ status: 'approved', act: 'draft', note, result: '', sent: '', learned: '' }); return { agent: true }; }
    if (c.act === 'approve') { if (fresh(x)) throw bad('This card is finished.'); if (sends(x)) throw bad('This card sends a message. Approve it on your computer.'); if (x.needsNote && !note && !stuck(x)) throw bad('Write your answer first. The agent needs it.');
      put({ status: 'approved', act: '', result: '', sent: '', learned: '', note: stuck(x) ? 'The person did the manual step. Continue from there. The step was: ' + (x.result || '') + (note ? ' The note: ' + note : '') : note }); return { agent: stuck(x) || x.kind !== 'you' }; }
    if (c.act === 'reject') { if (fresh(x)) throw bad('This card is finished.'); put({ status: 'rejected', act: '', note, result: '', sent: '', learned: '' }); return { agent: !!note }; }
    if (c.act === 'change') { if (!note) throw bad('Write what must change.'); put({ status: stuck(x) || x.kind === 'you' && !fresh(x) ? 'approved' : 'context', act: '', asked: (Array.isArray(x.asked) ? x.asked : []).concat({ at: now, note }).slice(-10), note, result: '', sent: '', learned: '', ...(x.kind === 'you' && !fresh(x) ? { kind: 'agent', needsNote: '' } : {}) }); return { agent: true }; }
    throw bad('The phone cannot do this.');
  }
  function sync(dev, body) {
    const d = read(), out = []; let agent = false; for (const c of (Array.isArray(body.changes) ? body.changes : []).slice(0, 200)) {
      const key = dev.id + ':' + String(c?.id || ''); if (!/^[\w-]{8,64}$/.test(c?.id || '')) { out.push({ id: '', ok: false, error: 'This change has no id.' }); continue; }
      const old = d.done.find(x => x.key === key); if (old) { out.push({ id: c.id, ok: old.ok, error: old.error, item: old.item, n: old.n }); continue; } // the answer did not arrive the first time
      if (c.vault !== vault().id) { out.push({ id: c.id, ok: false, later: true, error: 'Another vault is open on your computer.' }); continue; } // it waits on the phone until this vault is open
      let r = { ok: true, error: '', n: +c.n || 0 }; try { const a = apply(c, (c, made) => d.done.some(v => v.made === made && v.base === c.at + '|' + c.rev && v.item === c.item && v.key.startsWith(dev.id + ':'))); if (a.agent) agent = true; r.item = a.item || cut(c.item, 80); if (a.made) { r.made = a.made; r.base = c.act === 'add' ? '' : c.at + '|' + c.rev; } } catch (e) { r = { ok: false, error: e.status ? e.message : 'Your computer did not save this.' }; }
      d.done.push({ key, ...r }); out.push({ id: c.id, ok: r.ok, error: r.error, item: r.item, n: r.n }); log(dev.name + ': ' + String(c.act).replace(/\W/g, '').slice(0, 12) + (r.ok ? '' : ' refused'));
    }
    if (out.some(o => !o.later)) { d.done = d.done.slice(-1000); save(d); } if (agent) work(); return { results: out, state: state() };
  }

  // One look into the box: take the changes of the phone, then leave a new copy if something changed.
  let boxT = null, looking = false, turn = 0; const mem = new Map();
  async function look() {
    if (looking) return; looking = true; turn++;
    try {
      for (const v of read().devices.filter(v => CLOUD && cloudOk(v.cloud))) {
        if (!(await fs.promises.stat(CLOUD).catch(() => null))) continue; // no iCloud Drive on this computer
        const box = boxOf(v), m = mem.get(v.id) || {}; mem.set(v.id, m); let news = false; const st = await fs.promises.stat(path.join(box, 'phone.foki')).catch(() => null);
        if (st && m.was !== st.mtimeMs + '|' + st.size && st.size < 4e6) { const raw = await fs.promises.readFile(path.join(box, 'phone.foki')).catch(() => null); if (raw) { m.was = st.mtimeMs + '|' + st.size; try { const b = unseal(v.hash, 'phone', raw); if (!read().devices.some(x => x.id === v.id)) continue; if (Array.isArray(b.changes) && b.changes.length) { sync(v, { changes: b.changes }); news = true; } if (b.at) seen.set(v.id, String(b.at).slice(0, 40)); } catch { log(v.name + ': a file in iCloud is not from this phone'); } } }
        if (!news && m.sum && turn % 3) continue; const s = state(), results = read().done.filter(x => x.key.startsWith(v.id + ':')).slice(-200).map(({ key, ok, error, item, n }) => ({ id: key.slice(v.id.length + 1), ok, error, item, n })), sum = sha(JSON.stringify([{ ...s, now: '' }, results])); if (sum === m.sum && fs.existsSync(path.join(box, 'state.foki'))) continue;
        await fs.promises.mkdir(box, { recursive: true }); const tmp = path.join(HOME, 'box-' + v.id + '.tmp'), to = path.join(box, 'state.foki'); await fs.promises.writeFile(tmp, seal(v.hash, 'computer', { results, state: s }), { mode: 0o600 }); await fs.promises.rename(tmp, to).catch(async () => { await fs.promises.copyFile(tmp, to); await fs.promises.rm(tmp, { force: true }); }); m.sum = sum;
      }
    } catch (e) { log('iCloud: ' + e.message); } finally { looking = false; }
  }
  const answer = (res, code, data) => { const b = JSON.stringify(data); res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(b); };
  const body = req => new Promise((ok, no) => { const c = []; let n = 0; req.on('data', b => { n += b.length; if (n > 1048576) { no(bad('too large', 413)); req.destroy(); } else c.push(b); }); req.on('end', () => { try { const d = JSON.parse(Buffer.concat(c).toString('utf8') || '{}'); if (!d || typeof d !== 'object') throw 0; ok(d); } catch { no(bad('This is not JSON.')); } }); req.on('error', no); });
  async function handle(req, res) {
    try {
      if (!near(req.socket.remoteAddress)) return req.socket.destroy(); if (req.headers.origin || req.headers['sec-fetch-site']) return answer(res, 403, { error: 'not for web pages' }); if (req.method !== 'POST') return answer(res, 405, { error: 'use POST' });
      if (req.url === '/pair') {
        const b = await body(req); if (!pair || Date.now() > pair.until || !same(sha(String(b.code || '')), pair.code)) { if (pair && ++tries > 4) pair = null; return answer(res, 403, { error: 'This code is not valid any more. Make a new one on your computer.' }); }
        pair = null; const token = crypto.randomBytes(32).toString('base64url'), d = read(), dev = { id: crypto.randomBytes(6).toString('hex'), name: String(b.name || 'Phone').replace(/[^\p{L}\p{N} ._()'’-]/gu, '').slice(0, 40) || 'Phone', hash: sha(token), at: new Date().toISOString() }; d.devices.push(dev); save(d); log(dev.name + ': connected'); return answer(res, 200, { token, state: state() });
      }
      const t = sha(/^Bearer ([\w-]{20,100})$/.exec(req.headers.authorization || '')?.[1] || crypto.randomBytes(8).toString('hex')), dev = read().devices.find(d => same(d.hash, t)); if (!dev) return answer(res, 401, { error: 'This phone is not connected any more.' });
      if (req.url === '/sync') { const b = await body(req); if (!read().devices.some(d => d.id === dev.id)) return answer(res, 401, { error: 'This phone is not connected any more.' }); seen.set(dev.id, new Date().toISOString()); if (typeof b.cloud === 'string' && b.cloud !== (dev.cloud || '') && (!b.cloud || cloudOk(b.cloud))) { emptyBox(dev); const d = read(), v = d.devices.find(x => x.id === dev.id); v.cloud = b.cloud; save(d); mem.delete(dev.id); dev.cloud = b.cloud; } return answer(res, 200, { ...sync(dev, b), cloud: dev.cloud || '' }); }
      answer(res, 404, { error: 'not found' });
    } catch (e) { if (!res.headersSent) answer(res, e.status || 500, { error: e.status ? e.message : 'Your computer had an error.' }); }
  }
  function listen() {
    let d = read(); if (server || !d.on) return Promise.resolve(); if (!boxT) { boxT = setInterval(look, 5000); boxT.unref?.(); } if (!d.key || !d.cert) { d = { ...d, ...certificate() }; save(d); }
    return new Promise(ok => { const s = https.createServer({ key: d.key, cert: d.cert, minVersion: 'TLSv1.3', requestTimeout: 20000, headersTimeout: 10000 }, handle); s.maxConnections = 40; s.on('tlsClientError', () => { }); s.on('error', e => { error = e.code === 'EADDRINUSE' ? 'Another program uses the port ' + (d.port ?? 4775) + '.' : 'The door did not open: ' + e.message; server = null; ok(); }); s.listen(d.port ?? 4775, '0.0.0.0', () => { server = s; error = ''; ok(); }); });
  }
  const close = () => new Promise(ok => { pair = null; clearInterval(boxT); boxT = null; if (!server) return ok(); const s = server; server = null; s.close(() => ok()); s.closeAllConnections(); });
  const show = more => { const d = read(); return { on: !!d.on, open: !!server, port: server?.address().port || 0, error, devices: d.devices.map(({ hash, ...x }) => ({ ...x, seen: seen.get(x.id) || '' })), waiting: !!pair && Date.now() < pair.until, ...more }; };
  // The page of Settings asks these. The answer never holds the key of a phone or of the certificate.
  const routes = {
    'GET ': () => show(),
    'POST /on': async () => { save({ ...read(), on: true }); await listen(); return show(); },
    'POST /off': async () => { save({ ...read(), on: false }); await close(); error = ''; return show(); },
    'POST /pair': async () => { save({ ...read(), on: true }); await listen(); if (!server) throw bad(error || 'The door is not open.', 409); const h = hosts(); if (!h.length) throw bad('This computer is in no network. Connect it to the same Wi-Fi as your phone.', 409); const code = crypto.randomBytes(16).toString('base64url'); tries = 0; pair = { code: sha(code), until: Date.now() + 3e5 };
      const link = 'foki://pair?v=1&h=' + h.join(',') + '&p=' + server.address().port + '&f=' + read().print + '&c=' + code, m = qr(link); return show({ link, size: m.length + 8, path: qrPath(m), until: pair.until }); },
    'POST /cancel': async () => { pair = null; const d = read(); if (!d.devices.length && d.on) { save({ ...d, on: false }); await close(); } return show(); }, // no phone, so the door closes again
    'POST /remove': async b => { const d = read(); d.devices.filter(x => x.id === b.id).forEach(emptyBox); d.devices = d.devices.filter(x => x.id !== b.id); d.done = d.done.filter(x => !x.key.startsWith(b.id + ':')); if (!d.devices.length) d.on = false; save(d); if (!d.on) await close(); return show(); }
  };
  return { listen, close, look, handle: async (method, p, b) => { const f = Object.hasOwn(routes, method + ' ' + p) && routes[method + ' ' + p]; if (!f) throw bad('not found', 404); return f(b || {}); } };
}
