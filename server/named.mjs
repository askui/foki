// The files that a text names: a report of a run says "I wrote `folder/card.pdf`". The page then shows the file to open and to download.
import path from 'node:path'; import { inVault } from './files.mjs';
const EXT = '(?:pdf|png|jpe?g|gif|webp|heic|md|txt|csv|docx?|xlsx?|pptx?)', TOKEN = new RegExp('`([^`\\n]{1,300}\\.' + EXT + ')`|\\[\\[([^\\]|\\n]{1,300}\\.' + EXT + ')(?:\\|[^\\]]*)?\\]\\]|((?:[\\p{L}\\p{N}_.@+~-]+\\/)+[\\p{L}\\p{N}_.@+~-]+\\.' + EXT + ')(?![\\p{L}\\p{N}])', 'giu');
/** Path in the vault and the words of the text, for each file that exists. A name without a folder counts if the same text names its folder. */
export function named(text, folder) {
  const T = [...String(text || '').slice(0, 200000).matchAll(TOKEN)].map(m => ({ t: (m[1] || m[2] || m[3]).trim(), i: m.index })).filter(x => !/^[a-z][\w+.-]+:\/\//i.test(x.t) && !/:\/\/\S*$/.test(String(text).slice(Math.max(0, x.i - 200), x.i))), dirs = [...new Set(T.filter(x => x.t.includes('/')).map(x => path.posix.dirname(x.t)))], out = new Map();
  for (const { t } of T) for (const p of t.includes('/') ? [t] : [...dirs.map(d => d + '/' + t), t]) { const at = inVault(folder, p); if (!at) continue; const rel = path.isAbsolute(p) ? p.slice(folder.length + 1) : p; const o = out.get(rel) || { path: rel, name: path.posix.basename(rel), as: [] }; if (!o.as.includes(t)) o.as.push(t); out.set(rel, o); break; }
  return [...out.values()].slice(0, 30);
}
