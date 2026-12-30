// The search of the app. The search window and the MCP server both use it. It reads all documents and understands days, for example "yesterday" or "done last week".
const STATE = { open: 'Waits for you', approved: 'Waits for an agent', context: 'Waits for the changes', running: 'Agent works on it', done: 'Done', failed: 'Needs you', rejected: 'Rejected', new: 'Waits for an agent', waiting: 'Waits for an opinion', delegated: 'Given to a person' };
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], MON = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const dayOf = v => { const s = String(v || ''); if (!/^\d{4}-\d\d-\d\d/.test(s)) return ''; if (s.length <= 10) return s; const d = new Date(s); return isNaN(d) ? s.slice(0, 10) : iso(d); }; // the day on this computer
export const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const STOP = new Set('a an the of in on at to for from my me i is was are were did do show find all what which with and by last'.split(' '));

// Takes the day out of a question. Returns { from, to, label, rest }. from and to are days, both included.
export function whenOf(q, now = new Date()) {
  const t0 = new Date(now); t0.setHours(12, 0, 0, 0); let s = ' ' + norm(q).replace(/\s+/g, ' ').trim() + ' ', hit = null;
  const take = (re, f) => { if (hit) return; const m = s.match(re); if (!m) return; const r = f(m); if (!r) return; hit = { from: iso(r[0]), to: iso(r[1] || r[0]) }; s = s.replace(m[0], ' '); };
  const mon = (t0.getDay() + 6) % 7, W = add(t0, -mon), M = (k, y = t0.getFullYear()) => [new Date(y, k, 1, 12), new Date(y, k + 1, 0, 12)], year = (k, y) => y ? (+y < 100 ? 2000 + +y : +y) : new Date(t0.getFullYear(), k, 1) > add(t0, 183) ? t0.getFullYear() - 1 : t0.getFullYear();
  const real = (y, k, d) => { const x = new Date(y, k, d, 12); return x.getMonth() === k && x.getDate() === +d ? [x] : null; }, mk = m => MON.findIndex(x => x.startsWith(m.slice(0, 3))), MN = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  take(/ (?:the )?(?:day before yesterday|vorgestern) /, () => [add(t0, -2)]); take(/ (?:yesterday|gestern)(?:'s)? /, () => [add(t0, -1)]); take(/ (?:today|heute)(?:'s)? /, () => [t0]); take(/ (?:tomorrow|morgen) /, () => [add(t0, 1)]);
  take(/ (?:the )?(?:last|past) (\d{1,3}) (day|week|month)s? /, m => [add(t0, -(+m[1]) * { day: 1, week: 7, month: 30 }[m[2]]), t0]); take(/ (\d{1,3}) (day|week)s? ago /, m => [add(t0, -(+m[1]) * { day: 1, week: 7 }[m[2]])]);
  take(/ (this|last|next) week /, m => { const a = add(W, { this: 0, last: -7, next: 7 }[m[1]]); return [a, add(a, 6)]; }); take(/ (this|last|next) month /, m => M(t0.getMonth() + { this: 0, last: -1, next: 1 }[m[1]]));
  take(/ (\d{4})-(\d\d)-(\d\d) /, m => real(+m[1], m[2] - 1, m[3])); take(/ (\d{1,2})\.(\d{1,2})\.(\d{4}|\d\d)? /, m => real(year(m[2] - 1, m[3]), m[2] - 1, m[1]));
  take(new RegExp(' (?:on )?(\\d{1,2})(?:st|nd|rd|th|\\.)? ' + MN + '\\.?(?: (\\d{4}))? '), m => real(year(mk(m[2]), m[3]), mk(m[2]), m[1])); take(new RegExp(' (?:on )?' + MN + '\\.? (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))? '), m => real(year(mk(m[1]), m[3]), mk(m[1]), m[2]));
  take(new RegExp(' (?:in )' + MN + '(?: (\\d{4}))? '), m => M(mk(m[1]), year(mk(m[1]), m[2]))); take(new RegExp(' (' + MON.filter(m => !/^(march|may)$/.test(m)).join('|') + ')(?: (\\d{4}))? '), m => M(mk(m[1]), year(mk(m[1]), m[2])));
  take(new RegExp(' (?:on )?(last |next )?(' + DAYS.join('|') + ') '), m => { const k = DAYS.indexOf(m[2]), back = (t0.getDay() - k + 7) % 7; return [add(t0, m[1] === 'next ' ? 7 - back : m[1] === 'last ' ? -(back || 7) : -back)]; });
  return { ...(hit || { from: '', to: '' }), rest: s.replace(/\s+/g, ' ').trim() };
}

// All text of a value, without files and addresses of files
function words(v, d = 0) { if (v == null || d > 6) return ''; if (typeof v === 'object') return (Array.isArray(v) ? v : Object.entries(v).filter(([k]) => !/^(b64|url|link|fileId|file|session|id)$/.test(k)).map(e => e[1])).map(x => words(x, d + 1)).filter(Boolean).join(' '); return typeof v === 'boolean' ? '' : String(v); }

export function makeFinder({ list, runName = id => id }) {
  let made = null, stale = true;
  function build() {
    const out = [], M = Object.fromEntries(list('meta').map(x => [x.id, x.data])), push0 = d => out.push({ dates: [], state: '', open: false, private: false, ...d, ref: d.type + ':' + d.id, hay: norm([d.type, d.more, d.state, d.title, d.text].filter(Boolean).join(' \n ')) }), push = push0;
    for (const { id, data: x } of list('items')) {
      if (x.work) continue; const task = /^T-/.test(id), state = x.stopped ? 'Stopped' : x.status === 'open' && task ? 'On your list' : STATE[x.status] || x.status || '';
      push({ type: task ? 'task' : 'card', id, title: x.title || id, state, open: x.status === 'open', private: !!x.private, more: id + ' ' + (x.type || '') + (x.filed ? ' filed' : '') + (x.status === 'done' ? ' result finished' : '') + (x.status === 'open' && !task ? ' decision' : ''), dates: [[state, x.at], ['Sent', x.sentAt], ['Seen', x.seenAt], ['Due', x.due], ['Planned', /^\d/.test(x.when || '') ? x.when : ''], ['Later', x.laterAt]], text: words([x.sub, x.memo, x.proj, x.tags, x.check, x.why, x.after, x.draft, x.result, x.note, x.facts, x.reasons, x.agent, x.ask, x.docs]) });
    }
    for (const { id, data: x } of list('ideas')) if (!x.role || x.role === 'ceo') push({ type: 'idea', id, title: x.text || 'Ideas from agents', state: STATE[x.status] || '', dates: [['Written', x.at]], text: words(x.result) });
    for (const { id, data: x } of list('runs')) { const state = { started: 'Started', done: 'Done', failed: 'Failed', stopped: 'Stopped' }[x.status] || ''; push({ type: 'run', id, title: runName(x.task), state, more: x.report ? 'report' : '', dates: [[state || 'Started', x.at]], text: words([x.result, x.why, x.step, x.context, x.report]) }); }
    const ed = M.dealedits?.deals || M.dealedits?.edits || M.dealedits || {}, full = Object.fromEntries(list('deals').map(x => [x.id, x.data]));
    for (const d of M.deals?.deals || []) { const e = ed[d.slug] || {}; if (e.removed != null ? e.removed : d.removed) continue; push({ type: 'deal', id: d.slug, title: d.name, state: e.stage || d.stage || '', more: d.company, dates: [['Next step', e.nextDate || d.nextDate], ['Close', e.close || d.close], ['Last activity', d.last], ['Stage since', d.since]], text: words([d, e, full[d.slug]]) }); }
    for (const { id, data: x } of list('documents')) push({ type: 'document', id, title: (x.title || 'Document') + ' for ' + (x.client || ''), state: { draft: 'Draft', sent: 'Sent', signed: 'Signed', dropped: 'Dropped', ready: 'Ready', making: 'In work', failed: 'Failed' }[x.status] || '', open: x.status === 'draft', more: 'offer contract order form ' + (x.ref || ''), dates: [['Sent', x.sentAt], ['Signed', x.signedAt], ['Changed', x.at]], text: words([x.client, x.ref, x.values]) });
    for (const { id, data: x } of list('chats')) push({ type: 'chat', id, title: x.title || 'Chat', state: 'Chat', private: true, dates: [['Last message', x.at]], text: (x.messages || []).map(m => m.text).join('\n') });
    const D = M.direction || {}; for (const g of D.goals || []) push({ type: 'goal', id: g.id, title: g.name, state: 'Key result', more: 'okr key result number', dates: [['Until', g.by]], text: words([g.target, g.rule]) });
    for (const o of D.objectives || []) push({ type: 'objective', id: o.id, title: o.text, state: 'Objective', more: 'okr goal', dates: [['Until', o.by]], text: words(o.detail) });
    if (words(M.company?.what)) push({ type: 'direction', id: 'company', title: M.company.name || 'Company', state: 'Company', more: 'company', text: words([M.company.what, M.company.customers]) });
    for (const [k, n] of [['vision', 'Vision'], ['y10', 'Goal for 10 years'], ['y5', 'Goal for 5 years'], ['end', 'Goal for 1 year'], ['avoid', 'Do not propose']]) if (words(D[k])) push({ type: 'direction', id: k, title: n, state: 'Direction', text: words(D[k]) });
    const off = M.waitoff?.off || {}; for (const w of M.waiting?.list || []) { const id = String(w.id || w.what); if (off[id] != null && off[id] === String(w.since || '')) continue; push({ type: 'waiting', id, title: w.what, state: 'Waiting for ' + words(w.who), private: !!w.private, dates: [['Waiting since', w.since]], text: words([w.src, w.done]) }); }
    for (const x of M.impact?.experiments || []) push({ type: 'experiment', id: x.id, title: x.title, state: x.status || 'Experiment', more: x.id, dates: [['Start', x.start], ['End', x.end]], text: words(x) });
    for (const [doc, hid] of [[M.numbers, false], [M.private, true]]) for (const s of doc?.sections || []) for (const b of s.blocks || []) { const push = d => push0({ ...d, private: hid });
      if (b.type === 'tiles') for (const t of b.items || []) push({ type: 'number', id: s.id + '|' + t.k, title: t.k + ': ' + t.v, state: s.title, tab: s.id, text: words(t.s) });
      else if (b.type === 'pnl') for (const r of b.rows || []) push({ type: 'number', id: s.id + '|' + r.k, title: r.k, state: s.title, tab: s.id, text: (b.x || []).map((m, i) => m + ' ' + (r.v?.[i] ?? '')).join(', ') });
      else if (b.type === 'people') for (const p of b.people || []) push({ type: 'person', id: String(p.id || p.n), title: p.n, state: p.r || s.title, tab: s.id, text: words([p.stats, p.blocks]) });
      else if (b.type === 'accounts') for (const a of b.accounts || []) push({ type: 'number', id: s.id + '|' + a.n, title: a.n + (a.amount ? ': ' + a.amount : ''), state: s.title, tab: s.id, text: words([a.state, a.plan, a.ends, a.paid, a.flag, a.stats]) });
      else if (/^(table|bars|chart|hero)$/.test(b.type)) push({ type: 'number', id: s.id + '|' + (b.title || b.k || b.type), title: b.title || b.k || s.title, state: s.title, tab: s.id, text: words([b.rows, b.cols, b.series, b.x, b.v, b.s, b.note]) });
    }
    const known = new Set(out.filter(d => d.type === 'person' && !d.private).map(d => norm(d.title))); for (const p of M.people?.list || []) if (!known.has(norm(p.name))) push({ type: 'person', id: String(p.id), title: p.name, state: p.area || 'Person', tab: '', text: '' });
    { // the page Governance: only for the window
      const G = M.governance || {}, A = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [], add = (id, title, state, tab, text) => title && push({ type: 'governance', id: String(id), title: String(title), state, tab, text: words(text), private: true });
      for (const d of A(G.decisions)) add('d-' + d.id, d.title, 'Decision ' + (d.date || ''), 'dec', [d.items, d.note]); for (const m of A(G.meetings)) add('m-' + m.date, (m.title || 'Board meeting') + ' ' + m.date, 'Board meeting', 'meet', [m.points, m.note]);
      for (const h of A(G.holders)) add('h-' + h.id, h.n, 'Virtual shares', 'vsop', [h.note]); for (const m of A(G.members)) add('b-' + m.n, m.n, 'Board', 'board', [m.org, m.role]); for (const g of A(G.docs)) for (const d of A(g.list)) add('f-' + g.t + d.t, d.t, g.t, 'docs', [d.note, d.date]);
    }
    for (const t of M.tools?.list || []) push({ type: 'tool', id: t.name, title: t.name, state: 'Tool', more: t.group, text: words(t.use) });
    return out;
  }
  const docs = () => { if (stale || !made) { made = build(); stale = false; } return made; };
  // The words around the first hit, if the title does not show why this entry is here
  const cut = (d, w) => { if (!w.length || w.every(x => norm(d.title + ' ' + d.state).includes(x))) return ''; const t = String(d.text || '').replace(/\s+/g, ' '), i = norm(t).indexOf(w.find(x => norm(t).includes(x)) ?? '\n'); if (i < 0) return ''; const a = Math.max(0, i - 24); return (a ? '... ' : '') + t.slice(a, i + 80).trim() + (i + 80 < t.length ? ' ...' : ''); };
  function find(q, { limit = 40, open = false, type = '', shared = false } = {}) {
    const all = docs().filter(d => (!type || d.type === type) && (!open || d.open) && !(shared && d.private)), run = (when, text) => {
      const w = norm(text).split(/[^\p{L}\p{N}€$%@.-]+/u).map(x => x.replace(/^[.-]+|[.-]+$/g, '')).filter(x => x && !STOP.has(x)), out = [];
      if (!w.length && !when.from) return [];
      for (const d of all) {
        let at = null; if (when.from) { at = d.dates.map(([k, v]) => [k, dayOf(v), v]).find(x => x[1] && x[1] >= when.from && x[1] <= when.to); if (!at) continue; }
        const has = x => d.hay.includes(x) || x.length > 3 && x.endsWith('s') && d.hay.includes(x.slice(0, -1)); if (!w.every(has)) continue;
        const t = norm(d.title), p = w.join(' '); let s = 0; if (w.length) { if (norm(d.id) === p) s += 60; if (t === p) s += 40; if (t.startsWith(p)) s += 20; if (t.includes(p)) s += 15; s += 12 * w.filter(x => t.includes(x)).length / w.length; } if (d.open) s += 4; if (/^(deal|goal|card|task)$/.test(d.type)) s += 2; if (d.type === 'run' && !when.from) s -= 4;
        const last = at || d.dates.map(([k, v]) => [k, dayOf(v), v]).find(x => x[1]); out.push({ d, s, last, w });
      }
      return out.sort((a, b) => when.from ? String(b.last[2]).localeCompare(String(a.last[2])) || b.s - a.s : b.s - a.s || String(b.last?.[2] || '').localeCompare(String(a.last?.[2] || '')));
    };
    const when = whenOf(q); let r = run(when, when.rest), used = when; if (!r.length && when.from) { r = run({ from: '', to: '' }, q); used = { from: '', to: '' }; } // the day can also be a word in a title
    return { from: used.from, to: used.to, total: r.length, hits: r.slice(0, limit).map(({ d, last, w }) => ({ ref: d.ref, type: d.type, id: d.id, title: d.title, state: d.state, ...(d.tab !== undefined ? { tab: d.tab } : {}), dateOf: last?.[0] || '', date: last?.[1] || '', at: last?.[2] || '', text: cut(d, w) })) };
  }
  return { find, changed: () => { stale = true; }, get: (ref, shared) => docs().find(d => d.ref === ref && !(shared && d.private)) };
}
