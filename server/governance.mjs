// The Word templates of the tab "Governance": minutes, decisions and offers. The server fills a template and gives the file back. It stores nothing.
// "meta/governance" holds the board, the shares and the duties. It is private: Git, notes, the phone and other apps never get it (see OWN in sync.mjs).
import fs from 'node:fs'; import path from 'node:path';
import { fields, fill, nameOf } from './docx.mjs'; import { inVault } from './files.mjs';

const bad = (m, status = 400) => Object.assign(new Error(m), { status });
export function makeGovernance({ folder, read }) {
  const set = () => read('meta', 'governance') || {};
  const dir = () => { const f = folder(), rel = String(set().templates || '').replace(/^\/+|\/+$/g, ''); if (!f || !rel || rel.split(/[\\/]/).some(p => !p || p.startsWith('.'))) return null; try { const root = fs.realpathSync(f), at = fs.realpathSync(path.join(root, rel)); return at.startsWith(root + path.sep) && fs.statSync(at).isDirectory() ? { at, rel } : null; } catch { return null; } };
  const file = n => { const d = dir(); if (!d || typeof n !== 'string' || !/\.docx$/i.test(n) || /[\\/]/.test(n) || /^[.~]/.test(n)) return ''; return inVault(folder(), d.rel + '/' + n); };
  function list() {
    const d = dir(); if (!d) return []; const F = Array.isArray(set().forms) ? set().forms : [];
    return fs.readdirSync(d.at).filter(n => file(n)).map(n => {
      const f = F.find(x => x?.file === n) || {}, o = { file: n, name: String(f.name || n.replace(/\.docx$/i, '').replace(/[-_]+/g, ' ')), note: String(f.note || ''), lang: f.lang === 'de' ? 'de' : 'en', at: F.indexOf(F.find(x => x?.file === n)) };
      try { return { ...o, fields: fields(fs.readFileSync(file(n))).map(x => ({ ...x, label: x.label.replace(/_/g, ' ') })) }; } catch { return { ...o, fields: [], error: 'Foki cannot read this Word file.' }; }
    }).sort((a, b) => (a.at < 0) - (b.at < 0) || a.at - b.at || a.name.localeCompare(b.name)).map(({ at, ...o }) => o);
  }
  function make({ file: n, values, items }) {
    const p = file(n); if (!p) throw bad('This template is not in the vault any more.', 404); const V = {}, one = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).slice(0, 200).map(([k, v]) => [nameOf(k), String(v ?? '').slice(0, 20000)])); Object.assign(V, one(values));
    const r = fill(fs.readFileSync(p), V, (Array.isArray(items) ? items : []).slice(0, 200).map(one)); return { data: r.file.toString('base64'), missing: r.missing };
  }
  return { handle(method, p, b) { if (method === 'GET' && (p === '' || p === '/')) return { templates: list() }; if (method === 'POST' && p === '/fill') return make(b || {}); throw bad('Not found', 404); } };
}
