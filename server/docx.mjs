// Fills a Word template. A field is {{name}}. No other program and no model is used, so the text of the template stays as it is.
// {{?name}} in a paragraph or in a row of a table: it goes away if the field is empty. A row with {{item}} repeats for each product.
import zlib from 'node:zlib';

const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const BAD = () => Object.assign(new Error('This is not a Word file that Foki can read.'), { status: 400 }), MOST = 60 * 1048576;

export function unzip(b) {
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw BAD(); const n = b.readUInt16LE(e + 10), out = new Map(); let p = b.readUInt32LE(e + 16), sum = 0;
  for (let i = 0; i < n; i++) {
    if (p + 46 > b.length || b.readUInt32LE(p) !== 0x02014b50) throw BAD(); const how = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), a = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), name = b.toString('utf8', p + 46, p + 46 + a); p += 46 + a + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
    const s = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(s, s + size); let d; try { d = how === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: MOST }) : how === 0 ? Buffer.from(raw) : null; } catch { } if (!d || (sum += d.length) > MOST) throw BAD(); out.set(name, d);
  } return out;
}
export function zip(files) {
  const parts = [], dir = []; let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), z = zlib.deflateRawSync(data), h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc(data), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 28); c.writeUInt32LE(at, 42); parts.push(h, n, z); dir.push(c, n); at += 30 + n.length + z.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.size, 8); e.writeUInt16LE(files.size, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...parts, d, e]);
}

const PARTS = /^word\/(document|header\d*|footer\d*)\.xml$/, FIELD = /\{\{(\??)\s*([^{}]+?)\s*\}\}/g, PARA = /<w:p(?=[ >])(?:(?!<w:p[ >])[\s\S])*?<\/w:p>/g, RUN = /(<w:t(?: [^>]*)?>)([^<]*)(<\/w:t>)/g;
const un = t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'), esc = t => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const nameOf = t => un(t).trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 60);
// Word can cut a field into several pieces of text. Then the first piece gets the whole field.
const join = x => x.replace(PARA, p => {
  const runs = [...p.matchAll(RUN)].map(m => m[2]), all = runs.join(''); if (!all.includes('{{')) return p; const cut = []; let at = 0; for (const r of runs) { cut.push([at, at + r.length]); at += r.length; } let hit = false;
  for (const m of all.matchAll(FIELD)) { const a = m.index, z = a + m[0].length, i = cut.findIndex(c => a >= c[0] && a < c[1]); if (i < 0 || z <= cut[i][1]) continue; hit = true; cut[i] = [cut[i][0], z]; for (let k = i + 1; k < cut.length; k++) cut[k] = [Math.max(cut[k][0], Math.min(z, cut[k][1])), Math.max(cut[k][1], Math.min(z, cut[k][1]))]; }
  if (!hit) return p; let i = 0; return p.replace(RUN, (_, a, _t, z) => { const c = cut[i++]; return '<w:t xml:space="preserve">' + all.slice(c[0], c[1]) + z; });
});

/** The names of all fields of a template, in the order of the text. "optional": the line goes away if the field is empty. */
export function fields(buf) {
  const out = new Map(); for (const [n, d] of unzip(buf)) if (PARTS.test(n)) for (const p of join(d.toString('utf8')).matchAll(RUN)) for (const m of p[2].matchAll(FIELD)) { const k = nameOf(m[2]), o = out.get(k) || { name: k, label: un(m[2]), optional: false }; if (m[1]) o.optional = true; out.set(k, o); }
  return [...out.values()];
}
/** Gives the filled file and the names of the fields that are still empty. An empty field stays in the text, so nobody sends it by accident. */
export function fill(buf, values, items = []) {
  const F = unzip(buf), missing = new Set(), has = (v, k) => v[k] != null && String(v[k]).trim() !== '';
  const put = (x, v) => x.replace(RUN, (m, a, t, z) => !t.includes('{{') ? m : '<w:t xml:space="preserve">' + t.replace(FIELD, (f, q, k0) => { const k = nameOf(k0); if (q) return ''; if (!has(v, k)) { missing.add(k); return f; } return esc(v[k]).replace(/\r?\n/g, '</w:t><w:br/><w:t xml:space="preserve">'); }) + z);
  const gone = (x, v) => [...x.matchAll(FIELD)].some(m => m[1] && !has(v, nameOf(m[2])));
  for (const [n, d] of F) {
    if (!PARTS.test(n)) continue; let x = d.toString('utf8'); if (!x.includes('{')) continue; x = join(x);
    x = x.replace(/<w:tr(?=[ >])(?:(?!<w:tr[ >])[\s\S])*?<\/w:tr>/g, r => /\{\{\s*item\s*\}\}/i.test(r) ? items.map(i => gone(r, { ...values, ...i }) ? '' : put(r, { ...values, ...i })).join('') : gone(r, values) ? '' : r);
    x = x.replace(PARA, p => gone(p, values) ? '' : p); x = put(x, values);
    x = x.replace(/<w:tbl>(?:(?!<w:tbl>)[\s\S])*?<\/w:tbl>/g, t => /<w:tr[ >]/.test(t) ? t : '').replace(/(<w:tc>(?:<w:tcPr>(?:(?!<\/w:tcPr>)[\s\S])*<\/w:tcPr>)?)(<\/w:tc>)/g, '$1<w:p/>$2'); F.set(n, Buffer.from(x));
  }
  return { file: zip(F), missing: [...missing] };
}
