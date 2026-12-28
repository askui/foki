// The door for a phone. It is a second server, only for the phones that the person connected, and it is off at the start.
// The main server still answers only this computer. This door does not pass a request on to it: it has two addresses, /pair and /sync, and a short list of actions.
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

// ---------- only the same network ----------
export const near = a => { const p = String(a || '').replace(/^::ffff:/, ''), [x, y] = p.split('.').map(Number); return /^\d+\.\d+\.\d+\.\d+$/.test(p) && (x === 10 || x === 127 || x === 172 && y > 15 && y < 32 || x === 192 && y === 168 || x === 169 && y === 254); };
const hosts = () => { const l = os.hostname().replace(/\.local$/i, ''), ip = Object.entries(os.networkInterfaces()).filter(([n]) => !/^(utun|awdl|llw|bridge|docker|veth|vmnet|vboxnet)/.test(n)).flatMap(([, v]) => v).filter(i => i.family === 'IPv4' && !i.internal && near(i.address)).map(i => i.address); return [...new Set([...ip, ...(/^[\w-]+$/.test(l) ? [l + '.local'] : [])])].slice(0, 4); };

// ---------- what the phone sees, and what it can do ----------
const T = x => /^T-\d+$/.test(x.id), stuck = x => x.status === 'failed' && !x.filed, fresh = x => x.status === 'done' && !x.filed && x.by !== 'hand', todo = x => (T(x) || x.taken) && x.kind === 'you' && x.status === 'open' && !x.ask, open = x => x.status === 'open' && !todo(x) || stuck(x) || fresh(x), cut = (s, n) => typeof s === 'string' ? s.slice(0, n) : '';
// The approval of these cards sends something, so it needs the button on the computer.
const sends = x => !stuck(x) && !fresh(x) && !!(x.slack?.id || x.invite || x.flow || x.mail || /gmail draft|email/i.test(x.type || ''));
const mailDraft = x => /gmail draft|email/i.test(x.type || '') && x.kind !== 'you' && !!x.draft && !(x.slack?.id || x.invite || x.flow || x.mail) && !stuck(x) && !fresh(x); // the phone can ask for a draft, which goes to nobody
const view = x => ({ id: x.id, title: cut(x.title, 300), sub: cut(x.sub, 300), agent: cut(x.agent, 60), type: cut(x.type, 60), state: stuck(x) ? 'stuck' : fresh(x) ? 'finished' : 'open', after: cut(x.after, 6000), why: cut(x.why, 12000), facts: (Array.isArray(x.facts) ? x.facts : []).slice(0, 4).map(f => ({ k: cut(String(f?.k ?? ''), 60), v: cut(String(f?.v ?? ''), 200) })), draft: cut(x.draftEdited || x.draft, 12000), needsNote: cut(x.needsNote, 600), due: cut(x.due, 10), rank: +x.rank || 3, note: cut(x.note, 4000), result: cut(x.result, 12000), link: /^https:\/\//.test(x.link || '') ? cut(x.link, 500) : '', you: x.kind === 'you', private: !!x.private, sends: sends(x), mail: mailDraft(x), at: cut(x.at, 40), rev: +x.rev || 1 });
// A short list for each part of the page Numbers: its summary, or its first tiles. "meta/private" (numbers about single people) never goes to the phone.
const figures = n => (Array.isArray(n?.sections) ? n.sections : []).map(s => { const all = (Array.isArray(s.blocks) ? s.blocks : []).flatMap(b => b?.type === 'hero' ? [b] : b?.type === 'tiles' && Array.isArray(b.items) ? b.items.map(t => ({ at: b.at, ...t })) : []).filter(t => t?.k), short = Array.isArray(s.summary) && s.summary.length ? s.summary.filter(t => t?.k) : all;
  return { id: cut(String(s.id || s.title), 60), title: cut(s.title, 80), rows: short.slice(0, 8).map(t => { const f = { ...all.find(o => o.k === t.k), ...t }; return { k: cut(String(f.k), 100), v: cut(String(f.v ?? ''), 60), s: cut(f.s, 400), at: cut(f.at || n.date, 10) }; }) }; }).filter(s => s.rows.length).slice(0, 12);
const task = x => ({ id: x.id, title: cut(x.title, 300), memo: cut(x.memo || (x.after !== x.title ? x.after : ''), 4000), when: cut(x.when, 10), time: cut(x.time, 5), due: cut(x.due, 10), repeats: !!x.rep, private: !!x.private, at: cut(x.at, 40), rev: +x.rev || 1 });

export function makePhone({ list, readDoc, writeDoc, vault, work, log = () => { } }) {
  let server = null, pair = null, error = '', tries = 0; const seen = new Map();
  const items = () => list('items').map(d => ({ ...d.data, id: d.id })).filter(x => !x.work);
  function state() {
    const now = new Date().toISOString(), L = items(), d = readDoc('meta', 'direction') || {}, H = readDoc('meta', 'krhist')?.hist || {}, val = g => { const h = (g.src === 'hand' ? g.hand : H[g.id]) || [], l = Array.isArray(h) ? h[h.length - 1] : null; return cut(String(l?.value ?? ''), 60); }, goals = (Array.isArray(d.goals) ? d.goals : []).map(g => ({ id: String(g.id), obj: String(g.obj || ''), name: cut(g.name, 200), target: cut(String(g.target ?? ''), 60), by: cut(g.by, 10), value: val(g) }));
    return { vault: vault(), now, cards: L.filter(x => open(x) && !(x.later > now)).map(view), tasks: L.filter(todo).map(task), numbers: figures(readDoc('meta', 'numbers')), vision: cut(d.vision, 600), goals: [{ id: 'end', text: cut(d.end, 600) }, ...(Array.isArray(d.objectives) ? d.objectives : []).map(o => ({ id: String(o.id), text: cut(o.text, 400) }))].filter(o => o.text).map(o => ({ ...o, results: goals.filter(g => g.obj === o.id) })) };
  }
  // One change of the phone. "at" and "rev" are the version that the person saw. If the card is different now, nothing happens.
  function apply(c) {
    const now = new Date().toISOString(), note = cut(c.note, 4000).trim();
    if (c.act === 'add') { const text = cut(c.text, 4000).trim(); if (!text) throw bad('The task has no text.'); const n = Math.max(0, ...list('items').map(d => /^T-(\d+)$/.exec(d.id)).filter(Boolean).map(m => +m[1])) + 1, id = 'T-' + String(n).padStart(2, '0'), one = text.split('\n')[0], title = one.length > 120 ? one.slice(0, 117) + '...' : one, agent = c.who === 'agent';
      writeDoc('items', id, { n, title, sub: '', after: text, why: '', type: 'Task', draft: '', due: /^\d{4}-\d\d-\d\d$/.test(c.due || '') ? c.due : '', needsNote: '', rank: 3, note: '', result: '', link: '', rev: 1, sent: '', at: now, ...(agent ? { kind: 'agent', agent: 'your task', status: 'approved' } : { kind: 'you', agent: 'task', status: 'open' }) }); return { id, agent }; }
    if (!/^[\w-]{1,80}$/.test(c.item || '')) throw bad('This card is not there.'); const x = readDoc('items', c.item) && { ...readDoc('items', c.item), id: c.item }; if (!x || x.work) throw bad('This card is not there any more.');
    if (cut(x.at, 40) !== (c.at || '') || (+x.rev || 1) !== +c.rev) throw bad('This card changed in the meantime. Look at it again.'); const put = p => { const { id, ...d } = x; writeDoc('items', id, { ...d, at: now, ...p }); };
    if (c.act === 'finish') { if (!todo(x)) throw bad('This task is not open any more.'); if (x.rep) throw bad('This task repeats. Finish it on your computer.'); put({ status: 'done', result: 'You did this.', by: 'hand', filed: true }); return {}; }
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
      const old = d.done.find(x => x.key === key); if (old) { out.push({ id: c.id, ok: old.ok, error: old.error }); continue; } // the answer did not arrive the first time
      let r = { ok: true, error: '' }; try { if (c.vault !== vault().id) throw bad('Another vault is open on your computer.'); const a = apply(c); if (a.agent) agent = true; } catch (e) { r = { ok: false, error: e.status ? e.message : 'Your computer did not save this.' }; }
      d.done.push({ key, ...r }); out.push({ id: c.id, ...r }); log(dev.name + ': ' + String(c.act).replace(/\W/g, '').slice(0, 12) + (r.ok ? '' : ' refused'));
    }
    if (out.length) { d.done = d.done.slice(-1000); save(d); } if (agent) work(); return { results: out, state: state() };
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
      if (req.url === '/sync') { const b = await body(req); if (!read().devices.some(d => d.id === dev.id)) return answer(res, 401, { error: 'This phone is not connected any more.' }); seen.set(dev.id, new Date().toISOString()); return answer(res, 200, sync(dev, b)); }
      answer(res, 404, { error: 'not found' });
    } catch (e) { if (!res.headersSent) answer(res, e.status || 500, { error: e.status ? e.message : 'Your computer had an error.' }); }
  }
  function listen() {
    let d = read(); if (server || !d.on) return Promise.resolve(); if (!d.key || !d.cert) { d = { ...d, ...certificate() }; save(d); }
    return new Promise(ok => { const s = https.createServer({ key: d.key, cert: d.cert, minVersion: 'TLSv1.3', requestTimeout: 20000, headersTimeout: 10000 }, handle); s.maxConnections = 40; s.on('tlsClientError', () => { }); s.on('error', e => { error = e.code === 'EADDRINUSE' ? 'Another program uses the port ' + (d.port ?? 4775) + '.' : 'The door did not open: ' + e.message; server = null; ok(); }); s.listen(d.port ?? 4775, '0.0.0.0', () => { server = s; error = ''; ok(); }); });
  }
  const close = () => new Promise(ok => { pair = null; if (!server) return ok(); const s = server; server = null; s.close(() => ok()); s.closeAllConnections(); });
  const show = more => { const d = read(); return { on: !!d.on, open: !!server, port: server?.address().port || 0, error, devices: d.devices.map(({ hash, ...x }) => ({ ...x, seen: seen.get(x.id) || '' })), waiting: !!pair && Date.now() < pair.until, ...more }; };
  // The page of Settings asks these. The answer never holds the key of a phone or of the certificate.
  const routes = {
    'GET ': () => show(),
    'POST /on': async () => { save({ ...read(), on: true }); await listen(); return show(); },
    'POST /off': async () => { save({ ...read(), on: false }); await close(); error = ''; return show(); },
    'POST /pair': async () => { save({ ...read(), on: true }); await listen(); if (!server) throw bad(error || 'The door is not open.', 409); const h = hosts(); if (!h.length) throw bad('This computer is in no network. Connect it to the same Wi-Fi as your phone.', 409); const code = crypto.randomBytes(16).toString('base64url'); tries = 0; pair = { code: sha(code), until: Date.now() + 3e5 };
      const link = 'foki://pair?v=1&h=' + h.join(',') + '&p=' + server.address().port + '&f=' + read().print + '&c=' + code, m = qr(link); return show({ link, size: m.length + 8, path: qrPath(m), until: pair.until }); },
    'POST /cancel': async () => { pair = null; const d = read(); if (!d.devices.length && d.on) { save({ ...d, on: false }); await close(); } return show(); }, // no phone, so the door closes again
    'POST /remove': async b => { const d = read(); d.devices = d.devices.filter(x => x.id !== b.id); d.done = d.done.filter(x => !x.key.startsWith(b.id + ':')); if (!d.devices.length) d.on = false; save(d); if (!d.on) await close(); return show(); }
  };
  return { listen, close, handle: async (method, p, b) => { const f = Object.hasOwn(routes, method + ' ' + p) && routes[method + ' ' + p]; if (!f) throw bad('not found', 404); return f(b || {}); } };
}
