// Reads deals directly from the notes of the vault: each note with "type: deal" in its properties. No agent and no copy is necessary.
import fs from 'node:fs'; import path from 'node:path';
const un = v => { v = v.trim(); const q = v[0]; if ((q === '"' || q === "'") && v.at(-1) === q && v.length > 1) { if (q === "'") return v.slice(1, -1).replace(/''/g, "'"); try { return JSON.parse(v); } catch { return v.slice(1, -1); } } return v.replace(/\s+#.*$/, ''); };
const flow = v => { const out = []; for (const m of v.slice(1, -1).matchAll(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|\[\[[^\]]*\]\]|[^,]+/g)) { const x = un(m[0]); if (x.trim()) out.push(x.trim()); } return out; };
// The properties at the top of a note. It understands the forms that Obsidian writes: text, numbers and lists.
export function front(text) {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text); if (!m) return null; const props = Object.create(null); let key = '';
  for (const l of m[1].split(/\r?\n/)) { const i = /^\s*-\s+(.*)$/.exec(l), k = /^([\w][\w .-]*?):(?:\s+(.*)|\s*)$/.exec(l); if (i && key && !k) { if (!Array.isArray(props[key])) props[key] = []; props[key].push(un(i[1])); } else if (k) { key = k[1].trim().toLowerCase().replace(/[ -]/g, '_'); const v = (k[2] || '').trim(); props[key] = /^\[(?!\[).*\]$/.test(v) ? flow(v) : un(v); } }
  return { props, body: text.slice(m[0].length) };
}
const plain = v => String(Array.isArray(v) ? v[0] ?? '' : v ?? '').replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, (_, _a, b) => b.split('/').pop()).trim(), date = v => (/\d{4}-\d\d-\d\d/.exec(plain(v)) || [''])[0], norm = s => String(s || '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
function money(v) { let t = plain(v).replace(/[^\d.,-]/g, ''); if (!/\d/.test(t)) return null; const c = t.lastIndexOf(','), d = t.lastIndexOf('.'); if (c >= 0 && d >= 0) t = c > d ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, ''); else if (c >= 0) t = /,\d{3}(,|$)/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.'); else if ((t.match(/\./g) || []).length > 1 || /^-?[1-9]\d{0,2}\.\d{3}$/.test(t)) t = t.replace(/\./g, ''); const n = Number(t); return isFinite(n) ? n : null; }
const section = (body, re) => { const L = body.split(/\r?\n/), i = L.findIndex(l => /^##\s/.test(l) && re.test(l.replace(/^#+\s*/, '').trim())); if (i < 0) return ''; let e = i + 1; while (e < L.length && !/^#{1,2}\s/.test(L[e])) e++; return L.slice(i + 1, e).join('\n').trim(); };

export function dealOf(rel, text) {
  const f = front(text); if (!f || plain(f.props.type).toLowerCase() !== 'deal' || /^(true|yes)$/i.test(plain(f.props.example))) return null; const p = f.props, get = (...k) => { for (const x of k) if (p[x] !== undefined && plain(p[x]) !== '') return p[x]; };
  const base = path.basename(rel, '.md'), today = new Date().toLocaleDateString('sv-SE'), log = section(f.body, /^(timeline|history|log|verlauf)$/i), days = [...log.matchAll(/\d{4}-\d\d-\d\d/g)].map(m => m[0]).filter(d => d <= today).sort();
  const d = { slug: base.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').replace(/^[.-]+|-+$/g, '').slice(0, 110) || 'deal', name: plain(get('name', 'title')) || base, company: plain(get('company', 'customer', 'account')), stage: plain(get('stage', 'status')) || 'New', value: money(get('value_eur', 'value', 'amount', 'arr')), close: date(get('close_date', 'close')), owner: plain(get('owner')), since: date(get('in_stage_since', 'since')), next: plain(get('next_step', 'next')), nextDate: date(get('next_step_date', 'next_date')), last: date(get('last_contact', 'last_activity', 'last')) || days.at(-1) || '', forecast: plain(get('forecast')), flags: [].concat(get('flags') ?? []).map(plain).filter(Boolean), champion: plain(get('champion')), sponsor: plain(get('sponsor')), sponsorMet: plain(get('sponsor_met')), trigger: plain(get('trigger')), removed: get('removed') && !/^(false|no)$/i.test(plain(get('removed'))) ? date(get('removed')) || true : '', crm: plain(get('zero_id', 'crm_id', 'hubspot_id')), note: rel };
  const top = f.body.split(/^##\s/m)[0].replace(/^#\s.*$/m, '').trim(), sum = [section(f.body, /^(summary|status|current status|overview)$/i) || top, section(f.body, /^notes$/i)].filter(Boolean).join('\n\n').slice(0, 6000);
  const timeline = log.split(/\r?\n/).map(l => /^\s*[-*]\s+(.*)$/.exec(l)?.[1]).filter(Boolean).map(t => t.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2').replace(/^\**(\d{4}-\d\d-\d\d)\**\s*[:,.]?\s*/, '$1: ')).map((t, i) => [t, i]).sort((a, b) => a[0].slice(0, 10).localeCompare(b[0].slice(0, 10)) || a[1] - b[1]).map(x => x[0]).slice(-200); // the oldest entry first
  return { deal: d, full: { ...(sum ? { summary: sum } : {}), ...(timeline.length ? { timeline } : {}) } };
}

export function makeNotes({ dir, on, changed }) {
  let files = null, root = ''; // path in the vault -> { deal, full }
  const skip = (n, top) => n.startsWith('.') || n === 'node_modules' || top && /^(foki|templates|examples)$/.test(n), ok = rel => rel.endsWith('.md') && !rel.split('/').some((n, i, a) => i < a.length - 1 && skip(n, !i) || n.startsWith('.'));
  function read(rel) { const f = path.join(root, rel); let h; try { h = fs.openSync(f, 'r'); const b = Buffer.alloc(1500), n = fs.readSync(h, b, 0, 1500, 0), t = b.toString('utf8', 0, n); if (!/^\uFEFF?---/.test(t) || !/^type:\s*(["']?)deal\1\s*$/mi.test(t) || fs.fstatSync(h).size > 2e6) return null; return dealOf(rel, fs.readFileSync(f, 'utf8')); } catch { return null; } finally { if (h !== undefined) fs.closeSync(h); } }
  function scan() { files = new Map(); root = dir(); if (!root) return; const go = (d, rel, depth) => { let l = []; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { } for (const e of l) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) { if (!skip(e.name, !rel) && depth < 12) go(path.join(d, e.name), r, depth + 1); } else if (e.isFile() && ok(r)) { const x = read(r); if (x) files.set(r, x); } } }; go(root, '', 0); }
  const all = () => { if (!on()) return []; if (!files) scan(); const seen = new Set(); return [...files.values()].map(x => { let s = x.deal.slug, n = 2; while (seen.has(s.toLowerCase())) s = x.deal.slug + '-' + n++; seen.add(s.toLowerCase()); return s === x.deal.slug ? x : { ...x, deal: { ...x.deal, slug: s } }; }); };
  return {
    reset() { files = null; },
    touch(rel) { if (!files) return; if (!rel || !rel.endsWith('.md')) { if (!rel || !path.extname(rel) && !rel.split('/').some((n, i) => skip(n, !i))) { const was = JSON.stringify([...files]); scan(); if (JSON.stringify([...files]) !== was) changed(); } return; } if (!ok(rel)) return; const was = files.get(rel), x = read(rel); if (!was && !x || JSON.stringify(was) === JSON.stringify(x)) return; if (x) files.set(rel, x); else files.delete(rel); changed(); },
    // The index of the page "Deals": the notes, and the deals that only the index has. A field that a note does not have comes from the index.
    index(doc) {
      const L = all(); if (!L.length) return doc; const left = [...(Array.isArray(doc?.deals) ? doc.deals : [])], same = (a, b) => a.note && a.note === b.note || String(a.slug).toLowerCase() === b.slug.toLowerCase() || norm(a.name) && norm(a.name) === norm(b.name);
      const out = L.map(({ deal }) => { const i = left.findIndex(d => d && same(d, deal)), o = i < 0 ? {} : left.splice(i, 1)[0]; return { ...o, ...Object.fromEntries(Object.entries(deal).filter(([k, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length) || o[k] === undefined)), slug: deal.slug }; }); return { ...(doc || {}), date: doc?.date || new Date().toLocaleDateString('sv-SE'), deals: [...out, ...left] };
    },
    full(slug, doc) { const x = all().find(x => x.deal.slug === slug); return x ? { ...x.full, ...(doc || {}), note: x.deal.note } : doc; }, slugs: () => all().map(x => x.deal.slug)
  };
}
