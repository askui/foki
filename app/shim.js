// Connects the page to the local server: database, live updates, tool calls, files and settings.
(() => {
  try { const x = new XMLHttpRequest(); x.open('GET', '/api/config', false); x.send(); window.STEER = JSON.parse(x.responseText); } catch { window.STEER = { me: {}, runs: [] }; }
  const VAULT = window.STEER.vaultId || ''; // a change from this window belongs to this vault. The server refuses it if another vault is open.
  const j = async (url, opt) => { if (opt?.method) opt.headers = { ...opt.headers, 'x-vault': VAULT }; const r = await fetch(url, opt); if (!r.ok) { const e = new Error((await r.json().catch(() => ({}))).error || 'request failed'); e.code = r.status === 404 ? 'not-found' : 'unavailable'; throw e; } return r.json(); };
  const snap = (id, data) => ({ id, exists: data != null, data: () => (data == null ? undefined : structuredClone(data)) });
  const listeners = new Map(); // collection -> Set of {cb, order, dir, n}
  const cache = new Map();
  async function refresh(col) {
    const subs = listeners.get(col); if (!subs?.size) return;
    let docs; try { docs = (await j('/api/db/' + col)).docs; } catch (e) { for (const s of subs) s.err?.(e); return; }
    const sig = JSON.stringify(docs); if (cache.get(col) === sig) return; cache.set(col, sig);
    for (const s of subs) emit(s, docs);
  }
  function emit(s, docs) {
    let l = docs.slice(); if (s.order) l.sort((a, b) => String(a.data[s.order] ?? '').localeCompare(String(b.data[s.order] ?? '')) * (s.dir === 'desc' ? -1 : 1)); if (s.n) l = l.slice(0, s.n);
    try { s.cb({ docs: l.map(d => snap(d.id, d.data)), metadata: { fromCache: false } }); } catch (e) { console.error(e); }
  }
  const query = (col, q = {}) => ({
    orderBy: (f, dir) => query(col, { ...q, order: f, dir }), limit: n => query(col, { ...q, n }),
    get: async () => { const s = { ...q, cb: x => (s.out = x) }; emit(s, (await j('/api/db/' + col)).docs); return s.out; },
    onSnapshot(cb, err) { const s = { ...q, cb, err }; if (!listeners.has(col)) listeners.set(col, new Set()); listeners.get(col).add(s); j('/api/db/' + col).then(r => { cache.set(col, JSON.stringify(r.docs)); emit(s, r.docs); }, e => err?.(e)); return () => listeners.get(col).delete(s); },
    doc: id => doc(col + '/' + id)
  });
  const doc = p => { const [col, id] = p.split('/'), url = '/api/db/' + col + '/' + encodeURIComponent(id), send = (m, d) => j(url, { method: m, headers: { 'content-type': 'application/json' }, body: d === undefined ? undefined : JSON.stringify(d) }).then(() => { refresh(col); });
    return { id, path: p, get: async () => { const r = await j(url); return snap(id, r.exists ? r.data : null); }, set: d => send('PUT', d), update: d => send('PATCH', d), delete: () => send('DELETE') }; };
  const db = { doc, collection: c => query(c) };
  const es = new EventSource('/api/events'); let ver = ''; es.onmessage = e => { try { const m = JSON.parse(e.data); for (const c of m.cols || []) refresh(c); if (m.vault !== undefined && m.vault !== VAULT) location.reload(); if (m.chat) dispatchEvent(new CustomEvent('foki-chat', { detail: m.chat })); if (m.sync) dispatchEvent(new CustomEvent('foki-sync', { detail: m.sync })); if (m.v) { if (ver && ver !== m.v) dispatchEvent(new Event('app-update')); ver = m.v; } } catch { } };
  es.onopen = () => { for (const c of listeners.keys()) refresh(c); };
  const mcp = {
    listTools: () => j('/api/tools'),
    async callTool(server, tool, args) { const r = await j('/api/tool', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ server, tool, args }) }); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; throw e; } return r; }
  };
  const assets = { async upload(f) { return j('/api/blob', { method: 'POST', headers: { 'content-type': f.type || 'application/octet-stream' }, body: f }); } };
  const settings = { get: () => j('/api/settings'), post: (p, d) => j('/api/settings' + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d || {}) }) };
  const find = { ask: q => j('/api/find?q=' + encodeURIComponent(q)) }; // the search of the server
  const caps = { db, mcp, assets, settings, find, downloads: null, embed: null };
  window.claude = { standalone: true, use: async name => caps[name] ?? null };
})();
