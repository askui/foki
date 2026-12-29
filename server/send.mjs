// Sends what the person approved on a card: an email, an invite or a Slack message. The person's press on the button starts it.
// The call goes through the connections of the Claude account with "mcp_call" of Claude Code. No model takes part, so nobody can change the text.
// Agents do not get these functions. locked() in settings.mjs keeps them off.
import { launch } from './store.mjs';
import fs from 'node:fs'; import crypto from 'node:crypto'; 
const err = (m, code) => Object.assign(new Error(m), { code });
export const SLACK = new Set(['slack_send_message', 'slack_read_channel', 'slack_read_thread', 'slack_search_users']);
const mail = s => /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i.test(s);

export function makeSender({ claude, logFile: file, idle = 120000, wait = 60000 }) {
  let live = null; const active = new Set();
  function open() {
    if (live) return live; const c = claude(); if (!c) throw err('Claude Code was not found on this computer.', 'not_connected');
    const p = launch(c.command, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence'], { cwd: c.cwd, stdio: ['pipe', 'pipe', 'ignore'] }), w = new Map(); let n = 0, buf = '', timer, dead = false;
    const end = () => { dead = true; if (live === me) live = null; clearTimeout(timer); for (const f of w.values()) f(null); w.clear(); };
    const me = { close: () => { end(); p.kill(); }, ask(request, ms = wait) { clearTimeout(timer); if (dead) return Promise.resolve(null); return new Promise(done => { const id = 'r' + (++n), t = setTimeout(() => { w.delete(id); done(null); }, ms); w.set(id, r => { clearTimeout(t); w.delete(id); if (!w.size) { clearTimeout(timer); timer = setTimeout(me.close, idle); timer.unref?.(); } done(r); }); p.stdin.write(JSON.stringify({ type: 'control_request', request_id: id, request }) + '\n'); }); } };
    p.stdin.on('error', () => { }); p.on('error', end); p.on('exit', end);
    p.stdout.setEncoding('utf8'); p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { let m; try { m = JSON.parse(buf.slice(0, i)); } catch { } buf = buf.slice(i + 1); if (m?.type === 'control_response') w.get(m.response?.request_id)?.(m.response); } });
    me.ready = me.ask({ subtype: 'initialize' }); return live = me;
  }
  // "not_connected" and "refused": nothing happened. "timeout": nobody knows, so the app must not send again.
  async function call(server, tool, args) {
    const s = open(); await s.ready; let x; const t0 = Date.now();
    for (;;) { const r = await s.ask({ subtype: 'mcp_status' }, 15000); x = r?.response?.mcpServers?.find(m => m.name === 'claude.ai ' + server); if (!r || (x && x.status !== 'pending') || Date.now() - t0 > 20000) break; await new Promise(r => setTimeout(r, 500)); }
    if (x?.status !== 'connected') throw err(server + ' is not connected in your Claude account.', 'not_connected');
    const r = await s.ask({ subtype: 'mcp_call', tool: 'mcp__claude_ai_' + server.replace(/[^\w-]/g, '_') + '__' + tool, arguments: args });
    if (!r) throw err(server + ' did not answer in time.', 'timeout');
    const text = v => typeof v === 'string' ? v : (v || []).map(c => c.text || '').join(' '), bad = r.subtype === 'error' ? r.error : r.response?.isError ? text(r.response.content) : '';
    if (bad) throw err(String(bad).slice(0, 300), /time.?out|timed|abort|network|socket|econn|closed|50[0234]/i.test(bad) ? 'timeout' : 'refused');
    const c = r.response?.content; return { payload: r.response?.structuredContent ?? null, content: typeof c === 'string' ? [{ type: 'text', text: c }] : c || [] };
  }
  // Each email and invite goes out one time. The log keeps no text.
  async function once(item, what, server, tool, args) {
    if (!/^[\w.-]{1,120}$/.test(item || '')) throw err('The card is missing.', 'refused');
    const key = item + ':' + crypto.createHash('sha256').update(JSON.stringify([tool, args])).digest('hex').slice(0, 24);
    const logFile = file(); let log = {}; if (fs.existsSync(logFile)) try { log = JSON.parse(fs.readFileSync(logFile, 'utf8')); } catch { throw err('The list of sent messages is damaged: ' + logFile, 'refused'); }
    if (active.has(key) || log[key]) throw err('This was sent already, or the app could not confirm it. Look in ' + server + '.', 'already_sent');
    const put = v => { let l = {}; try { l = JSON.parse(fs.readFileSync(logFile, 'utf8')); } catch { } if (v) l[key] = v; else delete l[key]; fs.writeFileSync(logFile, JSON.stringify(l, null, 1), { mode: 0o600 }); };
    active.add(key); put({ what, at: new Date().toISOString(), state: 'unknown' });
    try { const r = await call(server, tool, args); put({ what, at: new Date().toISOString(), state: 'sent' }); return r; }
    catch (e) { if (e.code !== 'timeout') put(null); throw e; } finally { active.delete(key); }
  }
  const list = (l, name) => { const a = (l || []).map(s => String(s).trim()).filter(Boolean), no = a.find(s => !mail(s)); if (no) throw err('This address is not correct: ' + no, 'refused'); if (a.length > 30) throw err('Too many addresses in ' + name + '.', 'refused'); return a; };
  return {
    close: () => live?.close(),
    use: (server, tool, args) => call(server, tool, args), // for serve.mjs, which checks first that the person allowed this function
    slack(tool, args) { if (!SLACK.has(tool)) throw err('The app does not use this function of Slack.', 'refused'); return call('Slack', tool, args).then(r => { const t = r.content.map(c => c.text || '').join('\n'); let p = r.payload; if (p == null) try { p = JSON.parse(t); } catch { p = t; } return { ...r, payload: p }; }); },
    // Where are the drafts that the app made? It only reads. Gmail keeps the id of the draft in the address of the message, so there is no guess.
    async drafts(l) {
      const want = (l || []).filter(d => /^r-?\d+$/.test(d?.draftId || '')).slice(0, 50), out = {}; if (!want.length) return out;
      const find = async query => { const r = await call('Gmail', 'search_threads', { query, pageSize: 50, view: 'THREAD_VIEW_METADATA_ONLY' }); let d = r.payload; if (!d) try { d = JSON.parse(r.content.map(c => c.text || '').join('')); } catch { throw err('Gmail gave no list.', 'refused'); } return { all: !d.nextPageToken, l: (d.threads || []).flatMap(t => t.messages || []) }; };
      const of = (l, d) => l.find(m => String(m.viewUrl || '').endsWith('msg-a:' + d.draftId)), later = await find('in:scheduled');
      for (const d of want) { const m = of(later.l, d); if (m && !(m.labelIds || []).includes('SENT')) out[d.item] = { state: 'scheduled', date: m.date }; }
      const rest = want.filter(d => !out[d.item]); if (!rest.length) return out;
      const gone = await find('in:sent newer_than:60d'); for (const d of rest) { const m = of(gone.l, d); if (m && (m.labelIds || []).includes('SENT')) out[d.item] = { state: 'sent', date: m.date }; else if (later.all && gone.all) out[d.item] = { state: 'draft' }; }
      return out;
    },
    async send(tool, a) {
      if (tool === 'email' || tool === 'draft') {
        const to = list(a.to, 'To'), cc = list(a.cc, 'Cc'), subject = String(a.subject || '').trim(), body = String(a.body || '').trim(); if (!to.length) throw err('The email has no recipient.', 'refused'); if (!subject || !body) throw err('The email needs a subject and a text.', 'refused');
        const files = (a.files || []).map(f => ({ filename: String(f.filename), mimeType: String(f.mimeType || 'application/pdf'), content: String(f.content) })); if (files.some(f => !f.content)) throw err('A file is empty.', 'refused');
        // A draft goes to nobody, so it needs no log. Gmail wants the last message of the thread, not the thread.
        if (tool === 'draft') {
          const data = r => { if (r.payload) return r.payload; try { return JSON.parse(r.content.map(c => c.text || '').join('')); } catch { return {}; } }; let last = '';
          if (a.threadId) { last = data(await call('Gmail', 'get_thread', { threadId: String(a.threadId), messageFormat: 'METADATA_ONLY' })).messages?.at(-1)?.id || ''; if (!last) throw err('The email thread was not found in Gmail.', 'refused'); }
          const r = await call('Gmail', 'create_draft', { to, ...(cc.length ? { cc } : {}), subject, body, ...(last ? { replyToMessageId: last } : {}), ...(files.length ? { attachments: files } : {}) }); return { ...r, payload: data(r) };
        }
        return once(a.item, 'email', 'Gmail', 'send_message', { to, ...(cc.length ? { cc } : {}), subject, body, ...(a.threadId ? { replyThreadId: String(a.threadId) } : {}), ...(files.length ? { attachments: files } : {}) });
      }
      if (tool === 'invite') {
        const who = list(a.attendees, 'the invite'), day = t => /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(t || ''); if (!who.length) throw err('The invite has no guest.', 'refused'); if (!String(a.title || '').trim() || !day(a.start) || !day(a.end) || a.end <= a.start) throw err('The invite needs a title, a start and an end.', 'refused');
        return once(a.item, 'invite', 'Google Calendar', 'create_event', { summary: String(a.title).trim(), startTime: a.start.length === 16 ? a.start + ':00' : a.start, endTime: a.end.length === 16 ? a.end + ':00' : a.end, timeZone: String(a.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone), attendees: who.map(email => ({ email })), notificationLevel: 'ALL', ...(a.description ? { description: String(a.description) } : {}), ...(a.location ? { location: String(a.location) } : {}), ...(a.meet ? { addGoogleMeetUrl: true } : {}) });
      }
      throw err('The app cannot send this.', 'refused');
    }
  };
}
