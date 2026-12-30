// The file functions of a chat: read a Word, Excel or PowerPoint file, and make a new file. Claude Code starts this file as an MCP server, agent.mjs uses filesFor() directly.
// It reads only below the folders of the chat, and it writes only into the folder "out" of this answer. chat.mjs then shows the files. Nothing goes into the vault.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { textOf, make, OFFICE, MADE } from './office.mjs';

const real = p => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } }, MAX = 30 * 1048576, SECRET = /(^|[\\/])(\.env[^\\/]*|id_(rsa|ed25519|ecdsa)|secrets\.json|[^\\/]+\.(pem|key|p12|pfx))$/i;
export function filesFor({ roots, out }) {
  const R = roots.map(real); let n = 0;
  const at = p => { const f = real(path.resolve(R[0], String(p || ''))), r = R.filter(r => f.startsWith(r + path.sep)).sort((a, b) => b.length - a.length)[0]; if (!r) throw new Error('This file is outside the folders of this chat.'); if (path.relative(r, f).split(path.sep).some(s => s.startsWith('.')) || SECRET.test(f)) throw new Error('This file is protected.'); return f; };
  return {
    read_document: {
      d: 'Reads the text of a Word, Excel or PowerPoint file (.docx, .xlsx, .pptx). Use this for these files, because other functions cannot read them. Returns at most 60000 characters from "offset".', s: { type: 'object', properties: { path: { type: 'string', description: 'Full path of the file' }, offset: { type: 'integer', description: 'First character, default 0' } }, required: ['path'] },
      f: a => { const f = at(a.path); if (!OFFICE.test(f)) throw new Error('This function reads .docx, .xlsx and .pptx.'); if (fs.statSync(f).size > MAX) throw new Error('The file is larger than 30 MB.'); const t = textOf(fs.readFileSync(f), path.basename(f)), o = Math.max(0, a.offset | 0); return t.slice(o, o + 60000) + (t.length > o + 60000 ? '\n[The file goes on. Next offset: ' + (o + 60000) + ' of ' + t.length + ']' : ''); }
    },
    make_file: {
      d: 'Makes a file for the user and shows it in the chat, to open and download. The ending of "name" gives the kind: ' + Object.keys(MADE).join(', ') + '. For docx, pdf and md, "content" is Markdown with headings, lists and tables. For pptx it is Markdown: "# Title" starts a slide, then short points or a table. For xlsx it is CSV: a line "## Name" starts a sheet, the first row has the titles, a cell that starts with "=" is a formula, and numbers have no thousands separator. To change a file, make it again with the same name and the whole new content.',
      s: { type: 'object', properties: { name: { type: 'string', description: 'File name with ending, for example "Launch plan.docx"' }, content: { type: 'string', description: 'The whole content' } }, required: ['name', 'content'] },
      f: a => { if (n >= 12) throw new Error('This answer has 12 files already.'); const m = make(a.name, a.content), b = path.join(out, String(++n).padStart(2, '0')); fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(b + '.data', m.data, { mode: 0o600 }); fs.writeFileSync(b + '.json', JSON.stringify({ name: m.name, ext: m.ext, type: m.type, src: String(a.content) }), { mode: 0o600 }); return 'The file "' + m.name + '" is in the chat. The user sees it below your answer. Do not repeat its content.'; }
    }
  };
}

if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  const { Server } = await import('@modelcontextprotocol/sdk/server/index.js'), { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js'), { ListToolsRequestSchema, CallToolRequestSchema } = await import('@modelcontextprotocol/sdk/types.js');
  const T = filesFor(JSON.parse(process.env.FOKI_CHAT)), s = new Server({ name: 'chatfiles', version: '1.0.0' }, { capabilities: { tools: {} } });
  s.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: Object.entries(T).map(([name, t]) => ({ name, description: t.d, inputSchema: t.s, annotations: { readOnlyHint: name === 'read_document' } })) }));
  s.setRequestHandler(CallToolRequestSchema, async q => { try { return { content: [{ type: 'text', text: T[q.params.name].f(q.params.arguments || {}) }] }; } catch (e) { return { isError: true, content: [{ type: 'text', text: e.message }] }; } });
  await s.connect(new StdioServerTransport());
}
