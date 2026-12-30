// The files of a card, for the page and for the phone. A card names its files: a path in the vault ("link", "files") or a stored file ("docs").
// An agent writes these fields, so a path never leaves the vault, never points to a hidden folder, and only documents and pictures open.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import os from 'node:os'; import { execFile } from 'node:child_process';

export const MAX = 20 * 1048576; const EXT = /\.(pdf|png|jpe?g|gif|webp|heic|md|txt|csv|docx?|xlsx?|pptx?)$/i, inside = (root, p) => p.startsWith(root + path.sep) && !p.slice(root.length + 1).split(path.sep).some(s => s.startsWith('.'));
const TYPES = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/heic': 'heic', 'text/plain': 'txt', 'text/markdown': 'md', 'text/csv': 'csv', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx' };
const clean = t => String(t || '').replace(/[^\p{L}\p{N} ._()-]/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 120);

/** The full path of a file in the vault, or "" */
export function inVault(folder, rel) {
  if (!folder || typeof rel !== 'string' || !rel || rel.length > 1000 || /[\0\r\n]/.test(rel) || /^[a-z][\w+.-]+:/i.test(rel) || !EXT.test(rel)) return '';
  try { const root = fs.realpathSync(folder), p = path.resolve(root, path.isAbsolute(rel) && rel.startsWith(folder + '/') ? rel.slice(folder.length + 1) : rel); if (!inside(root, p)) return ''; const r = fs.realpathSync(p); return inside(root, r) && EXT.test(r) && fs.statSync(r).isFile() ? r : ''; } catch { return ''; }
}
export const paths = x => [...new Set([x?.link, ...(Array.isArray(x?.files) ? x.files : []), ...(Array.isArray(x?.attach) ? x.attach : [])].filter(p => typeof p === 'string' && p && !/^[a-z][\w+.-]+:/i.test(p)))].slice(0, 12);

/** All files of a card that open. "v" names one version of a file: the phone asks for it and never sends a path. */
export function filesOf(x, { folder, blobs, stored }) {
  const L = [], add = (at, name, ext) => { try { const s = fs.statSync(at); if (s.isFile() && s.size && s.size <= MAX) L.push({ at, name: clean(name) || 'File', ext, size: s.size, v: crypto.createHash('sha256').update(at + '|' + s.mtimeMs + '|' + s.size).digest('hex').slice(0, 24) }); } catch { } };
  for (const p of paths(x)) { const at = inVault(folder, p); if (at) add(at, path.basename(at).replace(EXT, ''), path.extname(at).slice(1).toLowerCase()); }
  const blob = (u, name) => { const id = /^\/_blob\/([\w-]+)$/.exec(u || '')?.[1]; if (!id || !blobs) return false; let t = ''; try { t = fs.readFileSync(path.join(blobs, id + '.type'), 'utf8').split(';')[0].trim().toLowerCase(); } catch { } const n = L.length; if (TYPES[t]) add(path.join(blobs, id), name, TYPES[t]); return L.length > n; };
  for (const d of (Array.isArray(x?.docs) ? x.docs : []).slice(0, 12)) { const n = L.length; try { if (!d || blob(d.pdf, d.name) || blob(d.file, d.name)) continue; const s = /^files\/[\w-]+$/.test(d.pdfFile || '') && stored?.(d.pdfFile.slice(6)); if (s) { add(s, d.name, 'pdf'); if (L.at(-1)?.at === s) L.at(-1).b64 = true; continue; } (Array.isArray(d.pages) ? d.pages : []).slice(0, 10).forEach((p, i) => blob(p, (d.name || 'Page') + ' ' + (i + 1))); } finally { if (d?.mine) for (const f of L.slice(n)) f.mine = true; } } // "mine": the person added it
  return L.slice(0, 20);
}
/** The stored files of a card with their real names. An agent gets copies of them, because a stored file has no ending. */
export function given(x, blobs) {
  const L = [], used = new Set();
  for (const d of (Array.isArray(x?.docs) ? x.docs : []).slice(0, 120)) for (const u of new Set([d?.pdf, d?.file, ...(Array.isArray(d?.pages) ? d.pages : [])])) {
    const id = /^\/_blob\/([\w-]+)$/.exec(u || '')?.[1]; if (!id || L.length >= 200) continue; const at = path.join(blobs, id); let t = ''; try { if (!fs.statSync(at).isFile()) continue; t = fs.readFileSync(at + '.type', 'utf8').split(';')[0].trim().toLowerCase(); } catch { if (!fs.existsSync(at)) continue; }
    const seg = String(d.orig || d.name || 'File').split('/').map(clean).filter(Boolean).slice(-6); if (!seg.length) seg.push('File'); let n = seg.pop(); if (!/\.\w{1,8}$/.test(n) && TYPES[t]) n += '.' + TYPES[t];
    let rel = [...seg, n].join('/'); for (let i = 2; used.has(rel.toLowerCase()); i++) rel = [...seg, i + '-' + n].join('/'); used.add(rel.toLowerCase()); L.push({ at, rel, mine: !!d.mine });
  }
  return L;
}
/** A HEIC photo as JPEG, because a browser and an agent cannot read HEIC. macOS converts it. Another system, or a file that is no HEIC, gives null. */
export const isHeic = b => b.length > 12 && b.toString('latin1', 4, 8) === 'ftyp' && /^(hei[cxms]|hev[cxms]|mif1|msf1)$/.test(b.toString('latin1', 8, 12)) && !/avi[fs]/.test(b.toString('latin1', 8, 64));
export async function jpeg(b) {
  if (process.platform !== 'darwin' || !isHeic(b)) return null; let d = '';
  try { d = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'foki-heic-')); const a = path.join(d, 'a.heic'), z = path.join(d, 'z.jpg'); await fs.promises.writeFile(a, b, { mode: 0o600 }); await new Promise((yes, no) => execFile('/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '90', a, '--out', z], { timeout: 30000 }, e => e ? no(e) : yes())); return await fs.promises.readFile(z); } catch (e) { console.error('[heic]', e.message); return null; } finally { if (d) await fs.promises.rm(d, { recursive: true, force: true }).catch(() => { }); }
}
export async function bytes(f) { const b = await fs.promises.readFile(f.at); return f.b64 ? Buffer.from(JSON.parse(b.toString('utf8')).b64 || '', 'base64') : b; }
