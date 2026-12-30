// Reads and fills an Excel file. No other program and no model is used. Formulas, colours and charts of the file stay as they are.
// recalc() computes the formulas again, so that a preview in an email also shows the right numbers. A function that it does not know keeps its old value.
import { unzip, zip } from './docx.mjs';

const un = t => String(t).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x[\da-f]+|\d+);/gi, (_, n) => String.fromCodePoint(n[0] === 'x' ? parseInt(n.slice(1), 16) : +n)).replace(/&amp;/g, '&'), esc = t => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const bad = m => Object.assign(new Error(m), { status: 400 }), TAG = '(?:[^">]|"[^"]*")*', at = (s, n) => { const m = new RegExp('(?:^|\\s)' + n + '="([^"]*)"').exec(s); return m ? un(m[1]) : undefined; };
export const colNo = c => [...c].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0), colOf = n => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
const cut = r => { const m = /^([A-Z]{1,3})(\d+)$/.exec(r); if (!m) throw bad('This is not a cell: ' + r); return [m[1], +m[2]]; };
const REF = /'(?:[^']|'')*'!|"(?:[^"]|"")*"|(?<![\w.])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\w(])/g;
/** The same formula in another cell: a reference moves, a reference with "$" stays. */
export const shift = (f, dc, dr) => f.replace(REF, (m, a, c, b, r) => c === undefined ? m : (a ? a + c : colOf(Math.max(1, colNo(c) + dc))) + (b ? b + r : Math.max(1, +r + dr)));

export function openXlsx(buf) {
  const F = unzip(buf), txt = n => F.get(n)?.toString('utf8') || ''; if (!F.has('xl/workbook.xml')) throw bad('This is not an Excel file that Foki can read.');
  const SS = [...txt('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map(m => [...(m[1] || '').replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?: [^>]*)?>([^<]*)<\/t>/g)].map(x => un(x[1])).join(''));
  const rel = Object.fromEntries([...txt('xl/_rels/workbook.xml.rels').matchAll(new RegExp('<Relationship ' + TAG + '>', 'g'))].map(m => [at(m[0], 'Id'), at(m[0], 'Target').replace(/^\/?(xl\/)?/, 'xl/')])), S = new Map();
  for (const m of txt('xl/workbook.xml').matchAll(new RegExp('<sheet ' + TAG + '>', 'g'))) S.set(at(m[0], 'name'), { file: rel[at(m[0], 'r:id')] });
  // One sheet as rows and cells. A shared formula becomes a normal one, so that nothing breaks if its first cell changes.
  function sheet(name) {
    const s = S.get(name); if (!s) throw bad('The Excel file has no sheet "' + name + '".'); if (s.rows) return s; const x = txt(s.file), i = x.search(/<sheetData[ >/]/), e = x.indexOf('</sheetData>'); s.rows = new Map(); s.touched = false;
    if (i < 0) throw bad('Foki cannot read the sheet "' + name + '".'); s.head = x.slice(0, i); s.tail = e < 0 ? x.slice(i).replace(/^<sheetData\s*\/>/, '') : x.slice(e + 12); const share = new Map(), later = [];
    for (const r of (e < 0 ? '' : x.slice(i, e)).matchAll(/<row((?: [^>]*?)?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const n = +at(r[1], 'r'), R = { a: r[1], c: new Map() }; s.rows.set(n, R);
      for (const c of (r[2] || '').matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = at(c[1], 'r'), t = at(c[1], 't'), b = c[2] || '', f = /<f([^>]*?)(?:\/>|>([^<]*)<\/f>)/.exec(b), v = /<v[^>]*>([^<]*)<\/v>/.exec(b)?.[1], [col] = cut(ref), k = { s: at(c[1], 's') };
        k.v = t === 's' ? SS[+v] ?? '' : t === 'inlineStr' ? [...b.matchAll(/<t(?: [^>]*)?>([^<]*)<\/t>/g)].map(q => un(q[1])).join('') : v === undefined ? null : t === 'str' ? un(v) : t === 'e' ? new Err(un(v)) : t === 'b' ? v === '1' : +v;
        if (f) { const si = at(f[1], 'si'); if (at(f[1], 't') === 'shared') { if (f[2]) { k.f = un(f[2]); share.set(si, [ref, k.f]); } else later.push([k, si, ref]); } else if (f[2]) { k.f = un(f[2]); if (at(f[1], 't') === 'array') k.fa = f[1]; } }
        R.c.set(col, k);
      }
    }
    for (const [k, si, ref] of later) { const m = share.get(si); if (!m) continue; const [a, b] = cut(m[0]), [c, d] = cut(ref); k.f = shift(m[1], colNo(c) - colNo(a), d - b); } return s;
  }
  const cell = (name, ref) => { const [c, r] = cut(ref); return sheet(name).rows.get(r)?.c.get(c); };
  const X = {
    names: [...S.keys()], get: (name, ref) => { const v = cell(name, ref)?.v; return v instanceof Err ? null : v ?? null; }, formula: (name, ref) => cell(name, ref)?.f || '',
    rows: name => [...sheet(name).rows].sort((a, b) => a[0] - b[0]).map(([n, r]) => ({ n, ...Object.fromEntries([...r.c].filter(c => c[1].v != null && !(c[1].v instanceof Err)).map(([c, k]) => [c, k.v])) })),
    /** A value, or a formula as { f }. "like" is the cell that gives the look. */
    set(name, ref, v, like) { const s = sheet(name), [c, r] = cut(ref); let R = s.rows.get(r); if (!R) s.rows.set(r, R = { a: ' r="' + r + '"', c: new Map() }); const was = R.c.get(c), k = { s: (like && cell(name, like)?.s) ?? was?.s }; if (v && typeof v === 'object') { k.f = v.f; k.v = null; } else k.v = v ?? null; R.c.set(c, k); s.touched = true; F.delete('xl/calcChain.xml'); },
    /** Puts other rows into a sheet, for example the raw data of the month. rows: [{ n, A, B, … }] */
    fill(name, rows) { const s = sheet(name), old = s.rows; s.rows = new Map(rows.map(({ n, ...c }) => [n, { a: ' r="' + n + '"', c: new Map(Object.entries(c).map(([k, v]) => [k, { v, s: old.get(n)?.c.get(k)?.s }])) }])); s.touched = true; s.head = s.head.replace(/<dimension[^>]*\/>/, ''); s.tail = s.tail.replace(/<autoFilter[\s\S]*?(?:\/>|<\/autoFilter>)|<mergeCells[\s\S]*?<\/mergeCells>/g, ''); F.delete('xl/calcChain.xml'); },
    /** All formulas again. Gives the cells that it cannot compute. */
    recalc() {
      const seen = new Map(), no = [], val = (n, ref) => { const key = n + '!' + ref; if (seen.has(key)) { const v = seen.get(key); if (v === BUSY) throw new Unknown('circle'); return v; } const k = cell(n, ref); if (!k) return null; if (!k.f || k.fa) return k.v; seen.set(key, BUSY); let v; try { v = compute(k.f, n, val, X); if (v === null) v = 0; } catch (e) { if (!(e instanceof Unknown)) throw e; no.push(key + ': ' + e.message); v = k.v; } seen.set(key, v); return v; };
      for (const n of S.keys()) { let s; try { s = sheet(n); } catch { continue; } for (const [r, R] of s.rows) for (const [c, k] of R.c) if (k.f && !k.fa) { const v = val(n, c + r); if (!same(v, k.v)) { k.v = v; s.touched = true; } } } return no;
    },
    save() {
      for (const s of S.values()) if (s.rows && s.touched) {
        const out = [...s.rows].sort((a, b) => a[0] - b[0]).map(([n, R]) => '<row' + R.a.replace(/ spans="[^"]*"/, '') + '>' + [...R.c].sort((a, b) => colNo(a[0]) - colNo(b[0])).map(([c, k]) => {
          const v = k.v, t = v instanceof Err ? 'e' : typeof v === 'boolean' ? 'b' : typeof v === 'string' ? k.f ? 'str' : 'inlineStr' : ''; return '<c r="' + c + n + '"' + (k.s !== undefined ? ' s="' + k.s + '"' : '') + (t ? ' t="' + t + '"' : '') + '>' + (k.f ? '<f' + (k.fa || '') + '>' + esc(k.f) + '</f>' : '') + (v == null ? '' : t === 'inlineStr' ? '<is><t xml:space="preserve">' + esc(v) + '</t></is>' : '<v>' + (t === 'b' ? +v : esc(v instanceof Err ? v.code : v)) + '</v>') + '</c>';
        }).join('') + '</row>').join(''); F.set(s.file, Buffer.from(s.head + '<sheetData>' + out + '</sheetData>' + s.tail));
      }
      if (!F.has('xl/calcChain.xml')) for (const [n, re] of [['[Content_Types].xml', /<Override [^>]*calcChain[^>]*\/>/g], ['xl/_rels/workbook.xml.rels', /<Relationship [^>]*calcChain[^>]*\/>/g]]) if (F.has(n)) F.set(n, Buffer.from(txt(n).replace(re, '')));
      // A chart keeps a copy of its numbers for a preview
      for (const n of F.keys()) if (/^xl\/charts\/chart\d+\.xml$/.test(n)) F.set(n, Buffer.from(txt(n).replace(/(<c:numRef><c:f>)([^<]*)(<\/c:f><c:numCache>)([\s\S]*?)(<\/c:numCache>)/g, (m, a, f, b, c, z) => { const q = /^(?:'((?:[^']|'')+)'|([\w.]+))!\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/.exec(un(f)); if (!q || !S.has((q[1] || q[2]).replace(/''/g, "'"))) return m; const nm = (q[1] || q[2]).replace(/''/g, "'"), L = []; for (let r = +q[4]; r <= +(q[6] || q[4]); r++) for (let k = colNo(q[3]); k <= colNo(q[5] || q[3]); k++) L.push(X.get(nm, colOf(k) + r)); return a + f + b + (/<c:formatCode>[\s\S]*?<\/c:formatCode>/.exec(c)?.[0] || '') + '<c:ptCount val="' + L.length + '"/>' + L.map((v, i) => typeof v === 'number' ? '<c:pt idx="' + i + '"><c:v>' + v + '</c:v></c:pt>' : '').join('') + z; })));
      return zip(F);
    }
  };
  return X;
}

// ---------- formulas ----------
class Err { constructor(c) { this.code = c; } } class Unknown extends Error { } const BUSY = Symbol('busy'), DIV = new Err('#DIV/0!'), VAL = new Err('#VALUE!'); class Fail extends Error { constructor(e) { super(e.code); this.e = e; } }
const same = (a, b) => a === b || (a instanceof Err && b instanceof Err && a.code === b.code) || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)));
const num = v => { if (v instanceof Err) throw new Fail(v); if (v == null) return 0; if (typeof v === 'number') return v; if (typeof v === 'boolean') return +v; if (Array.isArray(v)) throw new Unknown('range'); const n = v.trim() === '' ? NaN : Number(v); if (isNaN(n)) throw new Fail(VAL); return n; };
const DAY = 864e5, BASE = Date.UTC(1899, 11, 30), flat = L => L.flatMap(v => Array.isArray(v) ? v : [v]), nums = L => L.flatMap(v => Array.isArray(v) ? v.filter(x => typeof x === 'number' || x instanceof Err).map(num) : v == null ? [] : [num(v)]);
const rank = v => typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2, cmp = (a, b) => { if (a instanceof Err) throw new Fail(a); if (b instanceof Err) throw new Fail(b); if (a == null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0; if (b == null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0; if (rank(a) !== rank(b)) return rank(a) - rank(b); if (typeof a === 'string') { a = a.toLowerCase(); b = b.toLowerCase(); } return a < b ? -1 : a > b ? 1 : 0; };
const OPS = { '=': c => c === 0, '<>': c => c !== 0, '<': c => c < 0, '>': c => c > 0, '<=': c => c <= 0, '>=': c => c >= 0 };
const fits = q => { if (typeof q !== 'string') return v => v != null && rank(v) === rank(q ?? 0) && cmp(v, q ?? 0) === 0; const m = /^(<>|<=|>=|=|<|>)?([\s\S]*)$/.exec(q), o = m[1] || '=', w = m[2]; if (/[*?~]/.test(w)) throw new Unknown('wildcard'); const n = w.trim() !== '' && !isNaN(+w) ? +w : w; return v => { if (v instanceof Err) return false; if (n === '') return o === '<>' ? v != null && v !== '' : v == null || v === ''; if (v == null || rank(v) !== rank(n)) return o === '<>'; return OPS[o](cmp(v, n)); }; };
const FN = {
  SUM: L => nums(L).reduce((a, b) => a + b, 0), AVERAGE: L => { const n = nums(L); if (!n.length) throw new Fail(DIV); return n.reduce((a, b) => a + b, 0) / n.length; }, MIN: L => { const n = nums(L); return n.length ? Math.min(...n) : 0; }, MAX: L => { const n = nums(L); return n.length ? Math.max(...n) : 0; }, COUNT: L => flat(L).filter(v => typeof v === 'number').length, COUNTA: L => flat(L).filter(v => v != null).length,
  ABS: ([a]) => Math.abs(num(a)), ROUND: ([a, d]) => { const p = 10 ** num(d ?? 0), n = num(a); return Math.sign(n) * Math.round(Math.abs(n) * p + 1e-9) / p; }, AND: L => flat(L).filter(v => v != null).every(v => !!num(v)), OR: L => flat(L).some(v => v != null && !!num(v)), NOT: ([a]) => !num(a),
  SUMIF: ([r, q, s]) => { const f = fits(q), T = s || r; if (!Array.isArray(r) || !Array.isArray(T)) throw new Unknown('SUMIF'); return r.reduce((a, v, i) => a + (f(v) && typeof T[i] === 'number' ? T[i] : 0), 0); }, COUNTIF: ([r, q]) => flat([r]).filter(fits(q)).length,
  EOMONTH: ([d, m]) => { const t = new Date(BASE + Math.floor(num(d)) * DAY); return Math.round((Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + Math.trunc(num(m)) + 1, 0) - BASE) / DAY); }, MONTH: ([d]) => new Date(BASE + Math.floor(num(d)) * DAY).getUTCMonth() + 1, YEAR: ([d]) => new Date(BASE + Math.floor(num(d)) * DAY).getUTCFullYear()
};
const TOK = /\s+|("(?:[^"]|"")*")|((?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?)|((?:'(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?(\$?[A-Z]{1,3}\$?\d+)(?![\w(])|([A-Z][A-Z0-9.]*)(?=\()|(TRUE|FALSE)\b|(<>|<=|>=|[-+*/^&=<>(),:%;])/yu;
function compute(f, sheet, val, X) {
  const T = []; TOK.lastIndex = 0; while (TOK.lastIndex < f.length) { const m = TOK.exec(f); if (!m) throw new Unknown(f.slice(0, 40)); if (m[1] !== undefined) T.push({ v: m[1].slice(1, -1).replace(/""/g, '"') }); else if (m[2] !== undefined) T.push({ v: +m[2] }); else if (m[4]) T.push({ r: m[4].replace(/\$/g, ''), s: m[3] ? m[3].slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'") : sheet }); else if (m[5]) T.push({ f: m[5] }); else if (m[6]) T.push({ v: m[6] === 'TRUE' }); else if (m[7]) T.push({ o: m[7] }); }
  let i = 0; const is = o => T[i]?.o === o, eat = o => { if (!is(o)) throw new Unknown('"' + o + '" is missing'); i++; }, one = v => { if (Array.isArray(v)) throw new Unknown('range'); return v; }, safe = g => { try { return g(); } catch (e) { if (e instanceof Fail) return e.e; throw e; } };
  // An error in one argument must not stop the others: IF does not need both.
  const arg = () => { const from = i; try { return expr(); } catch (e) { if (!(e instanceof Fail)) throw e; i = from; for (let d = 0; i < T.length; i++) { const o = T[i].o; if (o === '(') d++; else if (o === ')' && !d--) break; else if ((o === ',' || o === ';') && !d) break; } return e.e; } };
  const range = (s, a, b) => { if (!X.names.includes(s)) throw new Unknown('sheet ' + s); const [c, r] = cut(a), [d, q] = cut(b), L = []; if ((q - r + 1) * (colNo(d) - colNo(c) + 1) > 2e5) throw new Unknown('large range'); for (let n = r; n <= q; n++) for (let k = colNo(c); k <= colNo(d); k++) L.push(val(s, colOf(k) + n)); return L; };
  function atom() {
    const t = T[i]; if (!t) throw new Unknown('end'); if (t.o === '(') { i++; const v = expr(); eat(')'); return v; } i++; if ('v' in t) return t.v;
    if (t.r) { if (is(':')) { i++; const b = T[i++]; if (!b?.r) throw new Unknown('range'); return range(t.s, t.r, b.r); } if (!X.names.includes(t.s)) throw new Unknown('sheet ' + t.s); return val(t.s, t.r); }
    if (t.f) { eat('('); const A = []; if (!is(')')) for (;;) { A.push(is(',') || is(';') || is(')') ? null : arg()); if (is(',') || is(';')) { i++; continue; } break; } eat(')'); if (t.f === 'IF') { const c = one(A[0]); if (c instanceof Err) return c; return num(c) ? A[1] ?? 0 : A.length > 2 ? A[2] ?? 0 : false; } if (t.f === 'IFERROR') return A[0] instanceof Err ? A[1] ?? '' : A[0]; if (!FN[t.f]) throw new Unknown(t.f); return FN[t.f](A); }
    throw new Unknown('"' + t.o + '"');
  }
  const post = () => { let v = atom(); while (is('%')) { i++; v = num(one(v)) / 100; } return v; }, sign = () => { if (is('-')) { i++; return -num(one(sign())); } if (is('+')) { i++; return sign(); } return post(); };
  const pow = () => { let a = sign(); while (is('^')) { i++; a = num(one(a)) ** num(one(sign())); } return a; }, mul = () => { let a = pow(); while (is('*') || is('/')) { const o = T[i++].o, x = num(one(a)), y = num(one(pow())); if (o === '/' && y === 0) throw new Fail(DIV); a = o === '*' ? x * y : x / y; } return a; }, add = () => { let a = mul(); while (is('+') || is('-')) { const o = T[i++].o, x = num(one(a)), y = num(one(mul())); a = o === '+' ? x + y : x - y; } return a; };
  const str = v => { v = one(v); if (v instanceof Err) throw new Fail(v); return v == null ? '' : v === true ? 'TRUE' : v === false ? 'FALSE' : String(v); }, join = () => { let a = add(); while (is('&')) { i++; a = str(a) + str(add()); } return a; }, expr = () => { let a = join(); while (OPS[T[i]?.o]) { const o = T[i++].o; a = OPS[o](cmp(one(a), one(join()))); } return a; };
  return safe(() => { const v = one(expr()); if (i < T.length) throw new Unknown('rest of the formula'); return v; });
}
