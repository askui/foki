// A QR code without a dependency: bytes only, error correction L, versions 1 to 12. That is enough for the code that connects a phone.
const EC = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24], BLOCKS = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4], TOTAL = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346, 404, 466];
const ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58]];
const EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } const mul = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
function check(data, n) { let g = [1]; for (let i = 0; i < n; i++) { const h = [...g, 0]; for (let j = 0; j < g.length; j++) h[j + 1] ^= mul(g[j], EXP[i]); g = h; } const r = [...data, ...Array(n).fill(0)]; for (let i = 0; i < data.length; i++) { const c = r[i]; if (c) for (let j = 0; j < g.length; j++) r[i + j] ^= mul(g[j], c); } return r.slice(data.length); }
const bch = (v, poly, len) => { const top = p => 31 - Math.clz32(p); let r = v << len; while (r && top(r) >= top(poly)) r ^= poly << (top(r) - top(poly)); return v << len | r; };

export function qr(text) {
  const bytes = [...Buffer.from(text, 'utf8')]; let v = 1; const room = k => TOTAL[k] - EC[k] * BLOCKS[k]; while (v < 13 && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > room(v) * 8) v++; if (v > 12) throw new Error('The text is too long for this QR code.');
  const bits = [], put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >> i & 1); }; put(4, 4); put(bytes.length, v < 10 ? 8 : 16); for (const b of bytes) put(b, 8); const cap = room(v) * 8; put(0, Math.min(4, cap - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let p = 0xec; data.length < room(v); p ^= 0xfd) data.push(p);
  const nb = BLOCKS[v], small = Math.floor(data.length / nb), long = data.length % nb, D = []; for (let i = 0, at = 0; i < nb; i++) { const l = small + (i >= nb - long ? 1 : 0); D.push(data.slice(at, at += l)); } const E = D.map(d => check(d, EC[v])), out = [];
  for (let i = 0; i <= small; i++) for (const d of D) if (i < d.length) out.push(d[i]); for (let i = 0; i < EC[v]; i++) for (const e of E) out.push(e[i]);
  const n = 17 + 4 * v, M = Array.from({ length: n }, () => Array(n).fill(null)), set = (r, c, x) => { if (r >= 0 && c >= 0 && r < n && c < n) M[r][c] = x ? 1 : 0; };
  for (const [R, C] of [[0, 0], [0, n - 7], [n - 7, 0]]) for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) set(R + r, C + c, r >= 0 && r < 7 && c >= 0 && c < 7 && (r % 6 === 0 || c % 6 === 0 || (r > 1 && r < 5 && c > 1 && c < 5)));
  for (const r of ALIGN[v]) for (const c of ALIGN[v]) if (M[r][c] === null) for (let i = -2; i < 3; i++) for (let k = -2; k < 3; k++) set(r + i, c + k, Math.max(Math.abs(i), Math.abs(k)) !== 1);
  for (let i = 8; i < n - 8; i++) { if (M[6][i] === null) set(6, i, i % 2 === 0); if (M[i][6] === null) set(i, 6, i % 2 === 0); }
  const F = (m, mask) => { const f = bch(1 << 3 | mask, 0x537, 10) ^ 0x5412, b = i => f >> i & 1; for (let i = 0; i < 6; i++) { m[i][8] = b(i); m[8][n - 1 - i] = b(i); } m[7][8] = b(6); m[8][8] = b(7); m[8][7] = b(8); m[8][n - 7] = b(6); m[8][n - 8] = b(7); for (let i = 9; i < 15; i++) m[8][14 - i] = b(i); for (let i = 8; i < 15; i++) m[n - 15 + i][8] = b(i); m[n - 8][8] = 1; };
  F(M, 0); if (v > 6) { const w = bch(v, 0x1f25, 12); for (let i = 0; i < 18; i++) { const a = Math.floor(i / 3), b = n - 11 + i % 3; M[a][b] = M[b][a] = w >> i & 1; } }
  const free = M.map(r => r.map(x => x === null)); let k = 0; const all = out.flatMap(b => [7, 6, 5, 4, 3, 2, 1, 0].map(i => b >> i & 1));
  for (let c = n - 1, up = true; c > 0; c -= 2, up = !up) { if (c === 6) c--; for (let i = 0; i < n; i++) { const r = up ? n - 1 - i : i; for (const q of [c, c - 1]) if (free[r][q]) M[r][q] = all[k++] || 0; } }
  const mask = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2, (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];
  let best = null, low = Infinity; mask.forEach((f, i) => { const m = M.map((r, y) => r.map((x, z) => free[y][z] && !f(y, z) ? x ^ 1 : x)); F(m, i); const s = score(m); if (s < low) { low = s; best = m; } }); return best;
}
function score(m) {
  const n = m.length; let s = 0, dark = 0; const T = m[0].map((_, c) => m.map(r => r[c])); for (const g of [m, T]) for (const r of g) { let run = 1; for (let i = 1; i <= n; i++) if (i < n && r[i] === r[i - 1]) run++; else { if (run > 4) s += run - 2; run = 1; } const t = r.join(''); for (const p of ['10111010000', '00001011101']) for (let i = t.indexOf(p); i >= 0; i = t.indexOf(p, i + 1)) s += 40; }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { dark += m[r][c]; if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) s += 3; } return s + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
}
// One path for an SVG picture of size n + 8, with the white border that a camera needs.
export const qrPath = m => m.flatMap((r, y) => r.map((x, c) => x ? `M${c + 4} ${y + 4}h1v1h-1z` : '')).join('');
