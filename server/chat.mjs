// The chat: {owner} asks, and the model answers directly. Each chat is a document in "chats/". It stays on this computer: not in Git, not on the phone, not for other apps.
// A chat only reads files. The connected tools follow the same rules as in a run: policy(), locked() and the deny list. Work becomes a task that the person adds.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import crypto from 'node:crypto';
import { launch, writePrivate } from './store.mjs'; import { given } from './files.mjs';

const bad = (m, status = 400) => Object.assign(new Error(m), { status }), ID = /^C-[a-z0-9]{6,20}$/, MAX = 60000, LIMIT = 15 * 60000;
const what = (name, a = {}) => { const f = String(a.file_path || a.path || '').split(/[\\/]/).filter(Boolean).pop(); return /^(Read|read_file)$/.test(name) ? 'Reads ' + (f || 'a file') : /^(Glob|Grep|LS|list_files|search_files)$/.test(name) ? 'Looks in your files' : /^mcp__/.test(name) ? 'Asks ' + name.split('__')[1].replace(/^claude_ai_/, '').replace(/_/g, ' ') : /__/.test(name) ? 'Asks ' + name.split('__')[0] : 'Works'; };
/** The conversation as one text. The newest messages stay if it is too long. */
export function talk(L, owner) { const T = []; let n = 0; for (const m of [...L].reverse()) { const t = (m.who === 'me' ? owner : 'You') + ':\n' + (m.text || (m.error ? '(no answer)' : '')); if (n && n + t.length > MAX) { T.push('(Earlier messages are left out.)'); break; } n += t.length; T.push(t); } return T.reverse().join('\n\n'); }

/** Reads the output of Claude Code (stream-json) or of agent.mjs, line by line */
export function reader(on) {
  let buf = '', part = '', last = '', error = '', steps = 0; const step = t => { steps++; part = ''; on({ text: '', step: t }); };
  const line = l => {
    let m; try { m = JSON.parse(l); } catch { return; } if (!m || typeof m !== 'object') return;
    if (m.foki === 'text') { last = part = m.text; on({ text: part, step: '' }); } else if (m.foki === 'step') step(what(m.name, m.input)); else if (m.foki === 'error') error = m.text; // agent.mjs
    else if (m.type === 'stream_event' && m.event?.delta?.type === 'text_delta') { part += m.event.delta.text; on({ text: part, step: '' }); }
    else if (m.type === 'assistant') for (const b of m.message?.content || []) { if (b.type === 'tool_use') step(what(b.name, b.input)); else if (b.type === 'text' && b.text) last = b.text; }
    else if (m.type === 'result') { if (m.is_error || m.subtype && m.subtype !== 'success') error = String(m.result || (m.errors || []).join(' ') || 'The model stopped early.').slice(0, 400); else last = m.result || last; }
  };
  return { push(t) { buf += t; const L = buf.split('\n'); buf = L.pop(); L.forEach(line); }, end() { if (buf) line(buf); return { text: last || part, part, error, steps }; } };
}

export function makeChat({ root, dir, vault, folder, blobs, box, config, settings, guarded, find, tell, changed, now = () => new Date() }) {
  const live = new Map(), file = id => { if (!ID.test(id || '')) throw bad('This chat does not exist.', 404); return path.join(dir(), 'chats', id + '.json'); };
  const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }, write = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const t = f + '.' + process.pid + '.tmp'; fs.writeFileSync(t, JSON.stringify(d, null, 1), { mode: 0o600 }); fs.renameSync(t, f); changed(); };
  const title = t => { const a = t.replace(/\s+/g, ' ').trim(), s = /^.{8,60}?[.?!](?= )/.exec(a)?.[0] || a; return s.length > 60 ? s.slice(0, 56).replace(/\s+\S*$/, '') + ' ...' : s; };

  async function send({ id, text, docs }) {
    text = String(text || '').trim().slice(0, 40000); docs = (Array.isArray(docs) ? docs : []).slice(0, 40); if (!text && !docs.length) throw bad('Write a message first.');
    id ||= 'C-' + now().getTime().toString(36) + crypto.randomBytes(2).toString('hex'); if (live.has(id)) throw bad('Foki still answers. Wait, or press Stop.', 409);
    const f = file(id), at = now().toISOString(), old = read(f), d = { title: title(text || docs[0].name || 'Chat'), created: at, ...old, at, messages: [...(old?.messages || []), { who: 'me', text, at, ...(docs.length ? { docs } : {}) }] }; const h = { text: '', step: '', child: null, stopped: false, f, v: vault() }; live.set(id, h); try { write(f, d); } catch (e) { live.delete(id); throw e; } tell({ id, text: '', step: '' });
    run(id, h, d).catch(e => ({ text: h.text, error: e.message, steps: 0 })).then(r => {
      live.delete(id); const c = read(f); if (c && fs.existsSync(path.dirname(f))) { const m = { who: 'foki', text: (h.stopped ? h.text : r.text) || '', at: now().toISOString(), ...(r.steps ? { steps: r.steps } : {}), ...(h.stopped ? { stopped: true } : r.error ? { error: r.error } : !r.text ? { error: 'The model gave no answer.' } : {}) }; try { write(f, { ...c, at: m.at, messages: [...c.messages, m] }); } catch (e) { console.error('[chat]', e.message); } } tell({ id, end: true });
    }); return { id };
  }
  async function run(id, h, d) {
    const cfg = config(), owner = cfg.me?.name || 'the owner', m = settings.resolve(cfg.chat?.model || cfg.agent.model), api = m.format !== 'claude', cmd = find(cfg.agent.command); if (!api && !/^claude(\.\w+)?$/.test(path.basename(cmd))) throw bad('The chat needs Claude Code, or a model with an API key. Choose one in Settings, Models.');
    const mcp = await settings.forRun(), base = path.join(os.tmpdir(), 'foki-local-' + crypto.randomBytes(6).toString('hex')), mf = base + '.json', df = base + '.rules.json', mine = box('files-chat-' + crypto.randomBytes(4).toString('hex')); const clean = () => { for (const x of [mf, df]) try { fs.unlinkSync(x); } catch { } try { fs.rmSync(mine, { recursive: true, force: true }); } catch { } };
    try {
      const vars = { owner, workspace: folder(), db: dir(), today: now().toLocaleDateString('sv-SE'), now: now().toTimeString().slice(0, 5) }, system = fs.readFileSync(path.join(root, 'prompts', 'chat.md'), 'utf8').replace(/\{(owner|workspace|db|today|now)\}/g, (x, k) => vars[k]); const files = [];
      for (const [i, x] of d.messages.entries()) for (const g of given(x, blobs())) { const to = path.join(mine, String(i + 1), g.rel); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(g.at, to, fs.constants.COPYFILE_FICLONE); files.push('- ' + to); }
      const prompt = 'This is the chat. Answer the last message.\n\n' + talk(d.messages, owner) + (files.length ? '\n\nFiles that ' + owner + ' added to this chat:\n' + files.join('\n') : ''); if (h.stopped) return { text: '', steps: 0 };
      let command = cmd, args, env = { ...process.env, ...(cfg.agent.env || {}) }; const input = api ? JSON.stringify({ chat: true, system, format: m.format, model: m.model, baseUrl: m.baseUrl, key: m.key, prompt, workspace: vars.workspace, db: vars.db, data: path.dirname(vars.db), project: root, servers: mcp.servers, allowed: mcp.allowed }) : prompt;
      if (api) { command = process.execPath; args = [path.join(root, 'server', 'agent.mjs')]; env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' }; }
      else {
        const ok = Object.entries(mcp.allowed).flatMap(([k, l]) => l.map(t => 'mcp__' + k.replace(/[^\w-]/g, '_') + '__' + t)); writePrivate(mf, JSON.stringify({ mcpServers: mcp.servers }));
        writePrivate(df, JSON.stringify({ permissions: { allow: ok, deny: [...await settings.denied(), ...guarded(), 'Bash', 'PowerShell', 'Edit', 'Write', 'NotebookEdit', 'WebFetch', 'Task', 'Agent'] } }));
        args = ['-p', '--model', m.model, '--mcp-config', mf, '--settings', df, '--tools', 'Read,Glob,Grep,ToolSearch', '--append-system-prompt', system, '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--no-session-persistence'];
      }
      if (h.stopped) return { text: '', steps: 0 }; let sent = 0, wait = null; const show = () => { wait = null; sent = Date.now(); tell({ id, text: h.text, step: h.step }); }, R = reader(x => { h.text = x.text; h.step = x.step; if (!wait) wait = setTimeout(show, Math.max(0, 90 - (Date.now() - sent))); });
      return await new Promise((yes, no) => {
        const c = h.child = launch(command, args, { cwd: vars.workspace, env, stdio: ['pipe', 'pipe', 'pipe'] }); let err = ''; const t = setTimeout(() => { h.late = true; c.kill(); }, LIMIT); c.stdin.on('error', () => { }); c.stdin.end(input); c.stdout.setEncoding('utf8'); c.stdout.on('data', x => R.push(x)); c.stderr.setEncoding('utf8'); c.stderr.on('data', x => { err = (err + x).slice(-2000); });
        c.on('error', e => { clearTimeout(t); no(new Error('The model did not start: ' + e.message)); }); c.on('close', code => { clearTimeout(t); clearTimeout(wait); const r = R.end(); if (h.late) r.error = 'The answer took too long.'; else if (code && !r.error && !h.stopped) r.error = err.trim().split('\n').pop()?.slice(0, 300) || 'The model stopped with error ' + code + '.'; yes(r); });
      });
    } finally { clean(); }
  }
  function stop(id) { const h = live.get(id); if (!h) return { stopped: false }; h.stopped = true; h.child?.kill('SIGTERM'); const c = h.child; if (c) setTimeout(() => { if (c.exitCode === null) c.kill('SIGKILL'); }, 4000).unref?.(); return { stopped: true }; }
  return {
    close() { for (const h of live.values()) h.child?.kill?.(); },
    async handle(method, p, b) {
      if (method === 'GET' && (p === '' || p === '/')) return { live: Object.fromEntries([...live].filter(([, h]) => h.v === vault()).map(([k, h]) => [k, { text: h.text, step: h.step }])) }; if (method !== 'POST') throw bad('Not found', 404);
      if (p === '/send') return send(b || {}); if (p === '/stop') return stop(b?.id); const f = file(b?.id);
      if (p === '/delete') { stop(b.id); try { fs.unlinkSync(f); } catch { } changed(); return { ok: true }; } const d = read(f); if (!d) throw bad('This chat does not exist any more.', 404);
      if (p === '/name') { const t = String(b.title || '').replace(/\s+/g, ' ').trim().slice(0, 100); if (!t) throw bad('Write a name.'); write(f, { ...d, title: t }); return { ok: true }; }
      if (p === '/made') { const m = d.messages[+b.at]; if (!m) throw bad('This message does not exist.'); m.made = { ...m.made, [+b.n]: String(b.task || '').slice(0, 40) }; write(f, d); return { ok: true }; } // the task of a proposal exists now throw bad('Not found', 404);
    }
  };
}
