// Settings of the app: models (Claude Code or any API) and MCP servers. Keys never go back to the page.
import fs from 'node:fs'; import path from 'node:path';
import { launch, HOME, readSecrets, writeSecrets, readKeys, writeKeys, writePrivate } from './store.mjs';
import { connect, finishSignIn, listTools } from './mcp.mjs';
import crypto from 'node:crypto'; import os from 'node:os'; import { fileURLToPath } from 'node:url';

const bad = (m, status = 400) => Object.assign(new Error(m), { status });
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
export const BUILTIN = [{ id: 'opus', name: 'Claude Opus' }, { id: 'sonnet', name: 'Claude Sonnet' }, { id: 'haiku', name: 'Claude Haiku' }, { id: 'fable', name: 'Claude Fable' }];
const strip = u => String(u || '').trim().replace(/\/+$/, '');
const official = u => /^https:\/\/api\.anthropic\.com$/.test(strip(u));
const v1 = u => strip(u).replace(/\/v1$/, '') + '/v1';
function checkUrl(u) { let x; try { x = new URL(u); } catch { throw bad('Write a full address, for example https://api.example.com/v1.'); } const local = /^(localhost|127\.0\.0\.1|\[::1\]|10\..*|192\.168\..*|172\.(1[6-9]|2\d|3[01])\..*|.*\.local)$/.test(x.hostname); if (x.protocol !== 'https:' && !(x.protocol === 'http:' && local)) throw bad('Use an https address. Only a server in your own network can use http.'); if (x.username || x.password) throw bad('Do not write a password into the address.'); return strip(u); }

// The main rule: an agent never sends a message, never signs and never moves money. Tools with such a name stay off. Drafts are fine.
// A draft is only harmless if the function makes, changes or reads it. A name such as send_draft_email sends.
const READS = /^(get|list|search|read|find|fetch|retrieve|query|count|describe|view)$/, MOVES = /^(send|sends|resend|pay|payment|payments|payout|payouts|refund|refunds|transfer|transfers|sign|publish|purchase|approve|launch|activate|initiate|trigger|invite|schedule|submit|post|tweet|broadcast|finali[sz]e)$/;
const draftOnly = w => w.some(x => /^drafts?$/.test(x)) && (/_message_draft$/.test(w.join('_')) && !/^(execute|run|call|invoke|perform)_/.test(w.join('_')) || !w.some(x => MOVES.test(x)) && (!w.some(x => /^(reply|respond|forward)$/.test(x)) || w.some(x => /^(create|update|save|edit|delete|get|list)$/.test(x))));
export const locked = n => {
  const w = String(n).replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z]+/).filter(Boolean), j = w.join('_'), reads = w.some(x => READS.test(x));
  if (OPEN_WRITE.has(j) || [...OPEN_WRITE].some(x => x !== 'create_card' && j.endsWith('_' + x))) return true;
  if (/^(execute|run|call|invoke|perform)(_[a-z]+)*_(actions?|write|tools?|request)$/.test(j) && !w.includes('read')) return true;
  if (MERGES.test(j) && CODE.test(j) && !reads || j === 'merge') return true;
  if (draftOnly(w)) return false;
  return SENDS.test(j) || w.some(x => /^(send|resend|reply|respond|forward|pay|payment|payout|refund|transfer|sign|publish|purchase|approve|launch|activate|initiate|trigger|invite|schedule)$/.test(x))
    || !reads && (w.some(x => /^(payments|payouts|refunds|transfers|charge|charges|reinvite)$/.test(x)) || /(^|_)(complete|create|start|confirm|submit)(_[a-z]+)*_checkout(_|$)/.test(j) || /(^|_)(e?mail|message|sms|dm|notify|text)_(users?|contacts?|customers?|persons?|people|team|leads?|members?|clients?|everyone|all)$/.test(j));
};
// Names that say "post", "create" or "add" and still reach people or spend money.
const SENDS = new RegExp(['(^|_)(post|create|submit|broadcast)(_[a-z]+)*_(messages?|tweets?|posts?|sms|e?mails?|dms?|replies)$', '(^|_)add(_[a-z]+)*_(messages?|tweets?|sms|replies)$', '(^|_)post_(to|in|on)(_|$)', '^tweet(_|$)', '(^|_)(place|submit|create)(_[a-z]+)*_orders?$', '(^|_)(buy|finalize)(_|$)', '(^|_)(create_checkout|checkout_(session|cart|order))', '^checkout$'].join('|'));
// These tools can do each action of their service, also send or pay. Their name does not say so.
const OPEN_WRITE = new Set(['execute_write', 'execute_destructive', 'stripe_api_write', 'call_api', 'create_envelope', 'create_envelope_with_documents', 'set_campaign_state', 'sequences_force_next_step', 'meta_ads_write', 'cloudtalk_set_campaign_status',
  // these send, sign or spend money, with a harmless name. Calendar events are not here. The app warns that an event with guests sends an invite.
  'add_leads_to_campaign', 'import_leads_to_campaign', 'import_crm_leads_to_campaign', 'copy_campaign_leads', 'resume_campaign_lead', 'outlook_create_filter', 'outlook_set_vacation', 'confirm_organization', 'confirm_registration',
  'update_envelope', 'update_envelope_recipients', 'start_clm_workflow', 'resume_workflow', 'complete_clm_task', 'create_card', 'provision_mailboxes', 'gpu_rent',
  // these change a branch at once, and a branch can be a live website. The app opens a pull request itself, see code.mjs.
  'push_files', 'create_or_update_file', 'delete_file', 'update_ref', 'create_commit_on_branch',
  // one function for everything
  'exec', 'exec_command',
  // AskUI Desktop: a run can use the whole computer, and a test, a device or a tool decides what a run does. Agents only read the results.
  'start_run', 'save_document', 'move_document', 'remove_entry', 'save_plan', 'save_device', 'remove_device', 'start_device_setup', 'save_mcp_server', 'remove_mcp_server', 'set_store_tool', 'set_project_setting', 'start_forge', 'answer_forge', 'save_forge_result', 'start_dreaming_pass', 'decide_dreaming_proposal', 'start_management_report', 'start_run_report_export', 'update_skills']);
// Only a person merges code.
const MERGES = /(^|_)(merge|automerge|auto_merge)(_|$)/, CODE = /(^|_)(pull|pulls|pr|prs|mr|branch|branches|automerge|auto_merge|upstream)(_|$)/;
// What a function can do, for the list in the app. people: it can reach other people or give access. delete: it removes data. credits: it can cost credits.
export function risk(key, name, readOnly) {
  const w = String(name).replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z]+/).filter(Boolean), n = w.join('_'), has = re => w.some(x => re.test(x));
  if (!readOnly && (has(/^(share|shared|sharing|comment|comments|webhook|webhooks|membership|license|deploy|connect|disconnect|reconnect|support|feedback|install|chat|leads|sandbox|exec)$/) || /_events?$|resume_campaign|campaign_senders|sender_channels|request_access|invoice_status|as_paid|card_status|decline_request|arena|contest|grafana_api_request|gcx_command|account.*atlas|atlas_company|live_calls|confirm_(organization|registration|project_publication)|limit_increase|auto_renewal|trial_cancel|dns|set_vacation|create_filter|update_envelope|alerting_.*write|run_script|create_organization|draft_organization|(create|update)_client_invoice|credit_note|update_card|sequence_step|ab_variant|skip_step|update_settings|cloudtalk_.*(campaign|voice_agent)|campaign_for_watch|watch_list_to|sequences_prepare_activation|spawn_session|embed|datasource|mailbox|to_crm|in_crm/.test(n))) return 'people';
  if (!readOnly && has(/^(delete|remove|trash|archive|cancel|clear|spam|merge|revert|restore|stop|uncertify|unsubscribe|reset)$/)) return 'delete';
  if (/enrich|lead_search|verify_contact|contact_(phones|emails)|agent_run$|inbox_placement/.test(n) && !/get_|status|list|results/.test(n) || !readOnly && /higgsfield|lusha/i.test(key)) return 'credits';
  return '';
}

// The tools that the person connected in the Claude account. Claude Code gives the list with their state. This starts no model.
export const claudeKey = n => 'claude_ai_' + n.replace(/^claude\.ai /, '').replace(/[^\w-]/g, '_').replace(/_+/g, '_');
export function claudeTools(command, cwd, ms = 45000) {
  return new Promise((yes, no) => {
    const c = launch(command, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'], { cwd, stdio: ['pipe', 'pipe', 'ignore'] }), t0 = Date.now(); let buf = '', last = [], timer, over = false;
    const end = (f, v) => { if (over) return; over = true; clearTimeout(timer); clearTimeout(stop); c.kill(); f(v); }, ask = q => c.stdin.write(JSON.stringify({ type: 'control_request', request_id: String(Math.random()), request: { subtype: q } }) + '\n'), stop = setTimeout(() => last.length ? end(yes, last) : end(no, new Error('Claude did not answer in time.')), ms);
    c.stdin.on('error', () => { }); c.on('error', () => end(no, new Error('Claude Code was not found on this computer.'))); c.on('exit', () => end(no, new Error('Claude Code stopped. Sign in to Claude Code in a terminal first.')));
    c.stdout.setEncoding('utf8'); c.stdout.on('data', d => {
      buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) {
        let m; try { m = JSON.parse(buf.slice(0, i)); } catch { } buf = buf.slice(i + 1); if (m?.type !== 'control_response') continue; const r = m.response || {}; if (r.subtype === 'error') return end(no, new Error('This version of Claude Code does not list its tools. Update it.'));
        if (Array.isArray(r.response?.mcpServers)) { last = r.response.mcpServers.filter(x => /^claude\.ai /.test(x.name)); if (last.length ? !last.some(x => x.status === 'pending') : Date.now() - t0 > 15000) return end(yes, last); }
        timer = setTimeout(() => ask('mcp_status'), 1000);
      }
    });
    ask('initialize');
  });
}

export function makeSettings({ vaults, getConfig, reload, mcpFile, runs, callback, claude = () => null, startSample, openVault, nextRun = () => true, code = () => null }) {
  const save = fn => { vaults.save(fn); reload(); }, folder = vaults.folder, promptOf = vaults.promptFile;
  const servers = () => readJson(mcpFile(), {}).mcpServers || {};
  const saveServers = fn => { const f = mcpFile(); let d = {}; if (fs.existsSync(f)) try { d = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { throw bad('mcp.json is not valid JSON. Correct the file first.'); } d.mcpServers ??= {}; fn(d.mcpServers); writePrivate(f, JSON.stringify(d, null, 2) + '\n'); };
  const status = new Map(), schemas = new Map(), clients = new Map(), before = new Map(); // server key -> { state, tools, error } and open connection
  const drop = async key => { const c = clients.get(key); clients.delete(key); await c?.close?.().catch(() => { }); };
  const models = () => getConfig().models || [];
  const keyOf = id => readSecrets().models?.[id] || '';
  const isOff = key => (getConfig().toolsOff || []).includes(key), setOff = (key, off) => { if (isOff(key) !== off) save(c => { c.toolsOff = (c.toolsOff || []).filter(k => k !== key).concat(off ? [key] : []); }); }; // a disconnected tool keeps its settings
  const policy = key => isOff(key) ? [] : (getConfig().allowedTools?.[key] || []).filter(n => !locked(n));

  // ---------- tools of the Claude account ----------
  // Is a CRM connected in this vault? The page "Deals" shows only then. A tool of the Claude account counts if agents can use it here.
  const crm = () => [...Object.entries(servers()), ...Object.keys(getConfig().allowedTools || {}).filter(k => isClaude(k)).map(k => [k, null])].some(([k, d]) => !isOff(k) && (/^(zero|hubspot|salesforce|pipedrive|attio|close)([ _-]|$)|crm/i.test(k.replace(/^claude_ai_/, '')) || /(^|\.)(zero\.inc|hubspot\.com|salesforce\.com|pipedrive\.com|attio\.com|close\.com)$/i.test((() => { try { return new URL(d.url).hostname; } catch { return ''; } })())));
  // AskUI Desktop has its MCP server in the app itself. askuiApp: its program on this computer. askui: the key of the connection.
  const askuiApp = () => ['/Applications', path.join(os.homedir(), 'Applications')].map(d => path.join(d, 'AskUI Desktop.app/Contents/MacOS/askui')).find(f => process.platform === 'darwin' && fs.existsSync(f)) || '';
  const askui = () => Object.entries(servers()).find(([k, d]) => !isOff(k) && /(^|[\\/])askui(\.exe)?$/i.test(d.command || '') && (d.args || []).includes('mcp'))?.[0] || '';
  const isClaude = k => /^claude_ai_/.test(k); let account = { state: 'idle', servers: [] }, asking = null;
  const checkClaude = () => asking ??= (async () => {
    const c = claude(); if (!c) { account = { state: 'none', servers: [] }; return; } account = { ...account, state: 'loading' };
    try { const l = await claudeTools(c.command, c.cwd); account = { state: 'on', servers: l.map(x => ({ key: claudeKey(x.name), name: x.name.replace(/^claude\.ai /, ''), state: x.status === 'connected' ? 'on' : x.status === 'needs-auth' ? 'signin' : 'error', tools: (x.tools || []).map(t => ({ name: t.name, title: '', description: '', readOnly: t.annotations?.readOnly === true, locked: locked(t.name), risk: risk(claudeKey(x.name), t.name, t.annotations?.readOnly === true) })) })) }; const lk = Object.fromEntries(account.servers.map(x => [x.key, x.tools.filter(t => t.locked).map(t => t.name)])); if (JSON.stringify(lk) !== JSON.stringify(getConfig().claudeLocked)) save(c => { c.claudeLocked = lk; }); }
    catch (e) { account = { ...account, state: 'error', error: e.message }; }
  })().finally(() => { asking = null; });

  // ---------- models ----------
  const headers = (format, key) => format === 'anthropic' ? { 'anthropic-version': '2023-06-01', ...(key ? { 'x-api-key': key, authorization: 'Bearer ' + key } : {}) } : key ? { authorization: 'Bearer ' + key } : {};
  async function api(m, key, p, body) {
    const base = m.format === 'anthropic' ? v1(m.baseUrl) : strip(m.baseUrl), h = headers(m.format, key); if (official(m.baseUrl)) delete h.authorization; let r;
    try { r = await fetch(base + p, { method: body ? 'POST' : 'GET', redirect: 'error', headers: { ...h, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(body ? 90000 : 15000) }); }
    catch (e) { throw bad(e.name === 'TimeoutError' ? 'The model did not answer in time.' : 'The address did not answer: ' + new URL(base).host + '.'); }
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { }
    if (!r.ok) { const e = j?.error?.message || (typeof j?.error === 'string' ? j.error : '') || j?.message || ''; throw bad((r.status === 401 || r.status === 403 ? 'The key was refused.' : r.status === 404 ? 'The address or the model was not found.' : r.status === 429 ? 'The provider limits your requests now.' : 'The provider answered with error ' + r.status + '.') + (e ? ' ' + String(e).slice(0, 240) : '')); }
    if (!j) throw bad('The answer is not from a model API. Check the address.'); return j;
  }
  function draft(b) { const old = models().find(m => m.id === b.id), m = { format: b.format === 'anthropic' ? 'anthropic' : 'openai', baseUrl: checkUrl(b.baseUrl), model: String(b.model || '').trim() }; return { m, old, key: String(b.key || '').trim() || (old && old.baseUrl === m.baseUrl ? keyOf(old.id) : '') }; }
  async function test(b) {
    const { m, key } = draft(b); if (!m.model) throw bad('Choose a model first.'); const t0 = Date.now(), ask = 'Call the tool "ready" now.', schema = { type: 'object', properties: {} }; let tools;
    if (m.format === 'anthropic') { const r = await api(m, key, '/messages', { model: m.model, max_tokens: 4096, messages: [{ role: 'user', content: ask }], tools: [{ name: 'ready', description: 'Reports that you are ready.', input_schema: schema }] }); tools = (r.content || []).some(c => c.type === 'tool_use'); }
    else { const r = await api(m, key, '/chat/completions', { model: m.model, messages: [{ role: 'user', content: ask }], tools: [{ type: 'function', function: { name: 'ready', description: 'Reports that you are ready.', parameters: schema } }] }); if (!r.choices) throw bad('The answer is not from a chat API. Check the address.'); tools = !!r.choices[0]?.message?.tool_calls?.length; }
    return { ok: true, tools, ms: Date.now() - t0 };
  }

  // ---------- MCP servers ----------
  async function open(key, interactive) {
    const def = servers()[key]; if (!def) throw bad('There is no server "' + key + '".', 404); if (isOff(key)) throw Object.assign(bad('This tool is disconnected. Connect it in Tools.'), { code: 'not_connected' }); await drop(key);
    status.set(key, { state: 'connecting', tools: status.get(key)?.tools || [] });
    try {
      const r = await connect(key, def, { redirect: callback(), interactive });
      if (r.signIn) { status.set(key, { state: 'signin', tools: [] }); return { signIn: r.signIn }; }
      if (!servers()[key]) { await r.client.close().catch(() => { }); throw bad('The server was removed.'); }
      clients.set(key, r.client); r.client.onclose = () => { if (clients.get(key) === r.client) clients.delete(key); };
      const raw = await listTools(r.client); schemas.set(key, Object.fromEntries(raw.map(t => [t.name, t.inputSchema])));
      const tools = raw.map(t => ({ name: t.name, title: t.title || t.annotations?.title || '', description: String(t.description || '').slice(0, 400), readOnly: t.annotations?.readOnlyHint === true, locked: locked(t.name), risk: risk(key, t.name, t.annotations?.readOnlyHint === true) }));
      status.set(key, { state: 'on', tools }); return { ok: true };
    } catch (e) { status.set(key, { state: e.code === 'needs_reauth' ? 'signin' : 'error', tools: [], error: e.message }); throw e; }
  }
  const allow = (key, names) => save(c => { c.allowedTools = { ...(c.allowedTools || {}), [key]: names.filter(n => !locked(n)) }; });
  // A new server starts with the tools that only read. Every other tool stays off until the person allows it.
  async function openNew(key) { setOff(key, false); const r = await open(key, true); if (r.ok && getConfig().allowedTools?.[key] === undefined) allow(key, status.get(key).tools.filter(t => t.readOnly).map(t => t.name)); actAll(); return r; }
  const allTools = () => ({ ...Object.fromEntries(Object.keys(servers()).map(k => [k, status.get(k)?.tools || []])), ...Object.fromEntries(account.servers.map(s => [s.key, s.tools])) });
  // With "Let agents act", each tool gets all its functions one time. After that, the person can turn off single functions. A tool that is also connected directly does not count two times.
  function actAll() {
    if (!getConfig().agentsAct) return; const nk = x => x.toLowerCase().replace(/^claude_ai_/, '').replace(/[^a-z0-9]/g, ''), own = Object.keys(servers()).map(nk), done = getConfig().actDone || [];
    const add = Object.entries(allTools()).filter(([k, l]) => l.length && !isOff(k) && !done.includes(k) && !(isClaude(k) && own.includes(nk(k)))); if (!add.length) return;
    save(c => { c.allowedTools = { ...(c.allowedTools || {}), ...Object.fromEntries(add.map(([k, l]) => [k, l.filter(t => !t.locked).map(t => t.name)])) }; c.actDone = [...done, ...add.map(([k]) => k)]; });
  }
  // An address or a command can hold a key. The page gets only the parts that name the server.
  const shown = d => { if (d.url) try { const u = new URL(d.url); return u.origin + u.pathname.split('/').map(x => x.length > 15 && /\d/.test(x) ? '***' : x).join('/').replace(/\/$/, ''); } catch { return ''; } const a = d.args || [], i = a.findIndex(x => !/^-/.test(x)), n = i >= 0 && a.slice(0, i).every(x => /^(-y|--yes|-m|run|exec)$/.test(x)) && !/=/.test(a[i]) ? a[i] : ''; return [path.basename(String(d.command)), /^(npx|bunx|uvx|uv|pnpm|pipx|node|deno|bun|python[\d.]*|docker|podman)(\.\w+)?$/.test(path.basename(String(d.command))) ? n : ''].filter(Boolean).join(' '); };
  const mask = (k, d) => ({ key: k, kind: d.url ? 'url' : 'command', target: shown(d), secrets: Object.keys(d.url ? d.headers || {} : d.env || {}), ...(status.get(k) || { state: 'idle', tools: [] }), ...(isOff(k) ? { state: 'off', error: undefined } : {}), allowed: policy(k) });

  // ---------- the person, the runs and the sample data ----------
  const cronOk = c => { if (c && !/^[\d*\/,-]+( [\d*\/,-]+){4}$/.test(c)) throw bad('This is not a correct time.'); if (c && !nextRun(c)) throw bad('This time never comes. Check the day and the month.'); return c || ''; };
  const changeRun = (id, fn) => { const all = runs(); if (!all.some(r => r.id === id)) throw bad('This run is not known.'); save(c => { const l = c.runs || all; c.runs = (l.some(r => r.id === id) ? l : [...l, all.find(r => r.id === id)]).map(r => r.id === id ? fn({ ...r }) : r); }); vaults.started(id); reload(); return { ok: true }; };
  const ownRun = id => { if (!/^own-[a-z0-9]+$/.test(id || '')) throw bad('This run belongs to the app.'); return promptOf({ id }); };

  // ---------- Foki in other apps (serve.mjs). They start bridge.mjs, which reads the key from the private file. ----------
  const HOW = () => ({ command: process.execPath, args: [path.join(path.dirname(fileURLToPath(import.meta.url)), 'bridge.mjs')], env: { ELECTRON_RUN_AS_NODE: '1', ...Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(FOKI|NAUCRATES|STEERING)_(HOME|SECRETS)$/.test(k))) } });
  const deskDir = process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support', 'Claude') : process.platform === 'win32' ? path.join(process.env.APPDATA || os.homedir(), 'Claude') : path.join(os.homedir(), '.config', 'Claude'), deskFile = path.join(deskDir, 'claude_desktop_config.json');
  const desk = fn => { let d = {}; if (fs.existsSync(deskFile)) try { d = JSON.parse(fs.readFileSync(deskFile, 'utf8')); } catch { throw bad('The settings file of the Claude app is not valid JSON. Nothing changed.'); } d.mcpServers ??= {}; fn(d.mcpServers); writePrivate(deskFile, JSON.stringify(d, null, 2) + '\n'); };
  const cli = args => new Promise((yes, no) => { const c = claude(); if (!c) return no(bad('Claude Code was not found on this computer.')); let o = ''; const p = launch(c.command, args, { cwd: os.homedir(), stdio: ['ignore', 'pipe', 'pipe'] }), t = setTimeout(() => p.kill(), 30000); for (const s of [p.stdout, p.stderr]) s.on('data', d => { o += d; }); p.on('error', () => no(bad('Claude Code did not start.'))); p.on('close', code => { clearTimeout(t); code ? no(bad('Claude Code answered: ' + o.trim().slice(0, 200))) : yes(); }); });
  const serving = () => { const s = getConfig().serve || {}; return { on: !!readSecrets().serve?.token, code: !!s.code, desktop: !!s.desktop, other: !!s.other, canCode: !!claude(), canDesktop: fs.existsSync(deskDir) }; };
  const newKey = () => { if (!readSecrets().serve?.token) writeSecrets(s => { s.serve = { token: crypto.randomBytes(32).toString('hex'), port: +new URL(callback()).port }; }); };

  const routes = {
    // The shortcut of the quick entry. electron/main.cjs runs in the same process and sets globalThis.fokiQuick.
    'POST /quick': b => { const key = String(b.key || ''); if (key && !/^((Command|Control|Alt|Shift)\+){1,3}(Space|[A-Z0-9]|F\d{1,2})$/.test(key)) throw bad('This is not a shortcut.'); if (globalThis.fokiQuick && !globalThis.fokiQuick.set(key)) throw bad('Another program uses this shortcut. Choose another one.'); save(c => { c.quickKey = key; }); return { ok: true }; },
    // Shortcuts inside the app. An empty text turns one off. A missing one has its default.
    'POST /keys': b => { const k = {}; for (const [id, v] of Object.entries(b.keys || {})) { if (!/^[a-z-]{1,20}$/.test(id) || !/^$|^((Command|Control|Alt|Shift)\+){0,4}(Space|[A-Z0-9]|F\d{1,2}|Arrow(Left|Right|Up|Down))$/.test(v)) throw bad('This is not a shortcut.'); k[id] = v; } save(c => { c.keys = k; }); return { ok: true }; },
    // The window to choose a folder. Only the Foki app has it: electron/main.cjs sets globalThis.fokiPick.
    'POST /pick': async b => { if (!globalThis.fokiPick) throw bad('Only the Foki app can open this window.'); return { path: await globalThis.fokiPick(b.path ? path.resolve(String(b.path).replace(/^~(?=$|[\\/])/, () => os.homedir())) : b.home ? os.homedir() : folder() || os.homedir()) }; },
    // Vaults: one folder for each company. The app opens one at a time.
    'GET /vaults': () => ({ vaults: vaults.all(), found: vaults.found() }),
    'POST /vault/open': async b => { const id = vaults.add(b.path); await openVault(id); return { ok: true, id }; },
    'POST /vault/create': async b => { const id = vaults.create(b.name, b.parent); await openVault(id); return { ok: true, id }; },
    'POST /vault/use': async b => { const v = vaults.list().find(v => v.id === b.id); if (!v) throw bad('This vault is not known.'); if (!vaults.there(v)) throw bad('The folder of this vault is not there: ' + v.path); await openVault(v.id); return { ok: true }; },
    'POST /vault/move': async b => { vaults.move(b.id, b.path); if (vaults.cur()?.id === b.id) await openVault(b.id); return { ok: true }; },
    'POST /vault/forget': b => { vaults.forget(b.id); reload(); return { ok: true }; },
    'POST /vault/name': b => { const n = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 60); if (!n) throw bad('Write a name.'); save(c => { c.name = n; }); return { ok: true }; },
    'POST /vault/show': () => { const d = folder(); if (!d || !fs.existsSync(d)) throw bad('This folder does not exist: ' + d); launch(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open', [d], { stdio: 'ignore' }).on('error', () => { }); return { ok: true }; },
    'POST /serve/on': async b => {
      if (!['code', 'desktop', 'other'].includes(b.app)) throw bad('This app is not known.'); if (process.env.APPIMAGE) throw bad('The Linux app file cannot do this yet. Start Foki from the source code.'); newKey(); const how = HOW();
      if (b.app === 'code') { await cli(['mcp', 'remove', '--scope', 'user', 'foki']).catch(() => { }); await cli(['mcp', 'add-json', '--scope', 'user', 'foki', JSON.stringify({ type: 'stdio', ...how })]); } if (b.app === 'desktop') { if (!fs.existsSync(deskDir)) throw bad('The Claude app was not found on this computer.'); desk(m => { m.foki = how; }); }
      save(c => { c.serve = { ...(c.serve || {}), [b.app]: true }; }); return { ok: true, ...(b.app === 'other' ? { text: JSON.stringify({ mcpServers: { foki: how } }, null, 2) } : {}) };
    },
    // The key goes first, so each app loses the access at once, also if its settings cannot change now.
    'POST /serve/off': async () => { const s = getConfig().serve || {}; writeSecrets(x => { delete x.serve; }); const left = []; if (s.code) await cli(['mcp', 'remove', '--scope', 'user', 'foki']).catch(() => left.push('Claude Code')); if (s.desktop && fs.existsSync(deskFile)) try { desk(m => { delete m.foki; }); } catch { left.push('Claude app'); } save(c => { delete c.serve; }); return { ok: true, left }; },
    'POST /profile': b => { const p = {}; if (b.currency !== undefined) { if (!/^[A-Z]{3}$/.test(b.currency)) throw bad('Write the currency with three letters, for example EUR.'); p.currency = b.currency; } if (b.ready) { if (!vaults.cur()) throw bad('Choose a vault first.'); p.ready = true; } if (b.vaultAuto !== undefined) p.vaultAuto = !!b.vaultAuto; if (b.vaultSync !== undefined) p.vaultSync = !!b.vaultSync; save(c => { Object.assign(c, p); if (b.name !== undefined) c.me = { ...(c.me || {}), name: String(b.name).trim().slice(0, 40) }; }); return { ok: true }; },
    // Repositories: only the name, the branch and the check. The sign-in is the one of "gh" on this computer. The check runs a command, so it stays in the settings of this computer and never comes from a vault.
    'POST /repos/save': async b => {
      const l = getConfig().repos || [], old = l.find(r => r.name === b.old), x = await code().look(b.name), base = String(b.base || '').trim(), check = String(b.check || '').trim(); if (base && !/^[\w][\w./-]{0,100}$/.test(base)) throw bad('Write the name of a branch, for example main.'); if (/[\r\n]/.test(check) || check.length > 300) throw bad('Write the check in one line.');
      if (l.some(r => r !== old && r.name.toLowerCase() === x.name.toLowerCase())) throw bad('This repository is in the list already.'); const n = { name: x.name, base: base || x.base, check }; save(c => { c.repos = old ? (c.repos || []).map(r => r.name === old.name ? n : r) : [...(c.repos || []), n]; }); return { ok: true, repo: n };
    },
    'POST /repos/remove': b => { save(c => { c.repos = (c.repos || []).filter(r => r.name !== b.name); }); return { ok: true }; },
    'POST /sample': b => { if (b.on) startSample(); save(c => { if (b.on) c.sample = true; else delete c.sample; }); return { ok: true }; },
    'POST /runs/schedule': b => { const cron = cronOk(b.cron); return changeRun(b.id, r => ({ ...r, cron, enabled: !!cron })); },
    'GET /runs/text': () => ({ texts: Object.fromEntries(runs().filter(r => /^own-/.test(r.id)).map(r => { try { return [r.id, fs.readFileSync(promptOf(r), 'utf8').replace(/^## Your task: .*\n+/, '').trim()]; } catch { return [r.id, '']; } })) }),
    'POST /runs/save': b => {
      const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 60), text = String(b.text || '').trim(); if (!name || !text) throw bad('Write a name and the task.'); const id = b.id || 'own-' + crypto.randomUUID().slice(0, 8), f = ownRun(id), all = runs(), old = all.find(r => r.id === id); if (b.id && !old) throw bad('This run is not known.');
      writePrivate(f, '## Your task: ' + name + '\n\n' + text + '\n'); const e = { ...(old || { cron: '', enabled: false }), id, name, what: text.split('\n')[0].slice(0, 140), ...(b.cron !== undefined ? { cron: cronOk(b.cron), enabled: !!b.cron } : {}) };
      save(c => { const l = c.runs || all; c.runs = old ? l.map(r => r.id === id ? e : r) : [...l, e]; }); vaults.started(id); reload(); return { id };
    },
    'POST /runs/remove': b => { const f = ownRun(b.id), all = runs(); save(c => { c.runs = (c.runs || all).filter(r => r.id !== b.id); }); try { fs.unlinkSync(f); } catch { } return { ok: true }; },
    'GET /': () => { const c = getConfig(); return { models: models().map(m => ({ ...m, hasKey: !!keyOf(m.id) })), builtin: BUILTIN, defaultModel: c.agent.model, act: !!c.agentsAct, crm: crm(), tests: !!askui(), askui: askuiApp(), serve: serving(), quick: { key: c.quickKey ?? 'Control+Alt+Space', on: globalThis.fokiQuick ? globalThis.fokiQuick.on : null }, runs: runs().map(r => ({ id: r.id, name: r.name, model: r.model || '' })), servers: Object.entries(servers()).map(([k, d]) => mask(k, d)), slack: c.tools?.Slack?.server || '', claude: { ...account, servers: account.servers.map(x => ({ ...x, allowed: policy(x.key), used: !isOff(x.key) && c.allowedTools?.[x.key] !== undefined })) } }; },
    'POST /claude/check': async () => { await checkClaude(); actAll(); return { ok: account.state !== 'error', error: account.error }; },
    'POST /model/list': async b => { const { m, key } = draft(b), r = await api(m, key, '/models' + (m.format === 'anthropic' ? '?limit=100' : '')); return { models: (r.data || r.models || []).map(x => ({ id: String(x.id || x.name || ''), name: x.display_name || '' })).filter(x => x.id) }; },
    'POST /model/test': test,
    'POST /model/save': b => {
      const { m, old, key } = draft(b), id = old?.id || 'm-' + crypto.randomUUID().slice(0, 8); if (!m.model) throw bad('Choose a model first.');
      const e = { id, name: String(b.name || '').trim().slice(0, 60) || m.model, provider: String(b.provider || '').slice(0, 40), ...m };
      writeSecrets(s => { s.models ??= {}; if (key) s.models[id] = key; else delete s.models[id]; }); save(c => { c.models = old ? (c.models || []).map(x => x.id === id ? e : x) : [...(c.models || []), e]; }); return { id };
    },
    'POST /model/remove': b => { save(c => { c.models = (c.models || []).filter(m => m.id !== b.id); if (c.agent?.model === b.id) c.agent.model = 'sonnet'; for (const r of c.runs || []) if (r.model === b.id) delete r.model; }); writeSecrets(s => { if (s.models) delete s.models[b.id]; }); return { ok: true }; },
    'POST /model/default': b => { known(b.model); save(c => { c.agent = { ...(c.agent || {}), model: b.model }; }); return { ok: true }; },
    'POST /model/run': b => { if (b.model) known(b.model); if (!runs().some(r => r.id === b.id)) throw bad('This run is not known.'); const all = runs(); save(c => { c.runs = (c.runs || all).map(r => { if (r.id !== b.id) return r; const n = { ...r }; if (b.model) n.model = b.model; else delete n.model; return n; }); }); return { ok: true }; },
    // A new token did not work: the connection from before comes back.
    'POST /mcp/restore': async b => { const o = before.get(b.key); if (!o) throw bad('There is no earlier connection.'); before.delete(b.key); await drop(b.key); status.delete(b.key); saveServers(s => { s[b.key] = o.d; }); writeKeys(s => { s.oauth ??= {}; if (o.oauth) s.oauth[b.key] = o.oauth; else delete s.oauth[b.key]; }); return { ok: true }; },
    'POST /mcp/save': async b => {
      const add = {}; for (const [k0, d] of Object.entries(b.servers || {})) {
        const k = k0.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); if (!k || k === '__proto__') throw bad('Give the server a name.'); if (isClaude(k)) throw bad('Choose another name. This one belongs to the Claude account.'); if (servers()[k]) { if (!b.replace) throw bad('A server with the name "' + k + '" exists already.'); before.set(k, { d: servers()[k], oauth: readKeys().oauth?.[k] }); await drop(k); status.delete(k); }
        const map = o => Object.fromEntries(Object.entries(o || {}).map(([a, v]) => [a, String(v)]));
        if (d?.url) add[k] = { type: d.type === 'sse' || d.type === 'http' ? d.type : 'http', url: checkUrl(d.url), ...(Object.keys(d.headers || {}).length ? { headers: map(d.headers) } : {}) };
        else if (d?.command) add[k] = { command: String(d.command), args: (d.args || []).map(String), ...(Object.keys(d.env || {}).length ? { env: map(d.env) } : {}) };
        else throw bad('The server "' + k + '" needs an address or a command.');
      }
      const keys = Object.keys(add); if (!keys.length) throw bad('Write an address, a command or a configuration.'); saveServers(s => Object.assign(s, add));
      for (const [k0, d] of Object.entries(b.servers)) if (d?.client?.id) { const k = keys.length === 1 ? keys[0] : k0; writeKeys(s => { s.oauth ??= {}; s.oauth[k] = { url: add[k].url, redirect: callback(), ownClient: true, client: { client_id: String(d.client.id).trim(), ...(d.client.secret ? { client_secret: String(d.client.secret).trim() } : {}) } }; }); } // access data that the person made at the service
      return { keys };
    },
    'POST /mcp/connect': async b => { try { return await openNew(b.key); } catch (e) { return { error: e.message }; } },
    // Disconnect: agents and the app do not use the tool any more. A direct connection also loses its sign-in. The choice of functions stays.
    'POST /mcp/off': async b => { if (!servers()[b.key] && !isClaude(b.key)) throw bad('This tool is not known.'); setOff(b.key, true); if (!isClaude(b.key)) { await drop(b.key); status.delete(b.key); writeKeys(s => { if (s.oauth?.[b.key]) delete s.oauth[b.key].tokens; }); } return { ok: true }; },
    // A tool that the Claude account has already: one press and agents can read with it.
    'POST /mcp/on': b => { const x = account.servers.find(x => x.key === b.key); if (!x) throw bad('This tool is not known. Check the Claude account again.'); setOff(b.key, false); if (getConfig().allowedTools?.[b.key] === undefined) allow(b.key, x.tools.filter(t => t.readOnly).map(t => t.name)); actAll(); return { ok: true }; },
    'POST /mcp/remove': async b => { await drop(b.key); status.delete(b.key); saveServers(s => { delete s[b.key]; }); save(c => { for (const o of [c.allowedTools, c.allowedBefore]) if (o) delete o[b.key]; if (c.actDone) c.actDone = c.actDone.filter(k => k !== b.key); if (c.toolsOff) c.toolsOff = c.toolsOff.filter(k => k !== b.key); }); writeKeys(s => { if (s.oauth) delete s.oauth[b.key]; }); return { ok: true }; },
    // The switch "Let agents act". On: all functions that are not locked, for each connected tool and for each tool that comes later. Off: the choice from before comes back.
    'POST /act': b => {
      if (b.on) { if (!getConfig().agentsAct) save(c => { c.agentsAct = true; c.actDone = []; c.allowedBefore = c.allowedTools || {}; }); actAll(); }
      else if (getConfig().agentsAct) save(c => { const all = allTools(), was = c.allowedBefore || {}; for (const k of c.actDone || []) if (!was[k]) was[k] = (all[k] || []).filter(t => t.readOnly && !t.locked).map(t => t.name); c.allowedTools = was; delete c.agentsAct; delete c.actDone; delete c.allowedBefore; });
      return { ok: true };
    },
    'POST /mcp/allowall': b => { const l = allTools()[b.key]; if (!l?.length) throw bad('This tool is not connected.'); allow(b.key, l.map(t => t.name)); return { ok: true }; },
    'POST /mcp/allow': b => {
      let names = [...new Set((b.tools || []).map(String))]; if (isClaude(b.key)) { const x = account.servers.find(x => x.key === b.key); if (!x) throw bad('This tool is not known. Check the Claude account again.'); names = names.filter(n => x.tools.some(t => t.name === n)); } else if (!servers()[b.key]) throw bad('This server is not known.');
      allow(b.key, names); return { ok: true };
    },
    'POST /slack': b => { if (!servers()[b.server]) throw bad('This server is not known.'); save(c => { c.tools = { ...(c.tools || {}), Slack: { ...(c.tools?.Slack || {}), server: b.server } }; }); return { ok: true }; }
  };
  const known = id => { if (!BUILTIN.some(m => m.id === id) && !models().some(m => m.id === id)) throw bad('This model is not known.'); };

  return {
    has: key => !!servers()[key], isOff,
    async close() { for (const k of [...clients.keys()]) await drop(k); status.clear(); schemas.clear(); before.clear(); }, // another vault has other tools
    // The tools that agents can read now, without a question to a server: only names, never an address or a key
    connected: () => [...Object.keys(servers()), ...Object.keys(getConfig().allowedTools || {}).filter(isClaude)].filter(k => policy(k).length).map(k => ({ key: k, name: isClaude(k) ? account.servers.find(s => s.key === k)?.name?.replace(/^claude\.ai /, '') || k.slice(10).replace(/_/g, ' ') : k })),
    // For serve.mjs: only functions that the person allowed and that locked() does not hold
    mayUse: (key, tool) => (isClaude(key) || !!servers()[key]) && policy(key).includes(tool) && !locked(tool),
    async accountName(key) { if (account.state !== 'on') await checkClaude(); const x = account.servers.find(s => s.key === key); if (!x) throw bad('This tool is not in the Claude account.'); return x.name; },
    async usable() {
      const wait = [], c = getConfig(); if (/^(idle|loading|error)$/.test(account.state) && Object.keys(c.allowedTools || {}).some(isClaude)) wait.push(checkClaude());
      for (const k of Object.keys(servers())) if (!isOff(k) && !schemas.has(k) && policy(k).length) wait.push(Promise.race([open(k, false), new Promise(r => setTimeout(r, 8000).unref?.())]).catch(() => { }));
      await Promise.all(wait); const pick = (key, name, l) => { const ok = policy(key); return { key, name, tools: l.filter(t => ok.includes(t.name)).map(t => ({ name: t.name, description: t.description, readOnly: t.readOnly, inputSchema: schemas.get(key)?.[t.name] })) }; };
      return [...Object.keys(servers()).filter(k => !isOff(k)).map(k => pick(k, k, status.get(k)?.tools || [])), ...account.servers.filter(s => s.state === 'on' && !isOff(s.key)).map(s => pick(s.key, s.name, s.tools))].filter(s => s.tools.length);
    },
    crm, askui,
    handle(method, p, body) { const f = Object.hasOwn(routes, method + ' ' + p) && routes[method + ' ' + p]; if (!f) throw bad('not found', 404); return f(body || {}); },
    async signedIn(q) { // the browser comes back from the sign-in page of a server
      const st = q.get('state'), hit = st && Object.entries(readKeys().oauth || {}).find(([, o]) => o.state === st), def = hit && servers()[hit[0]];
      if (!def || def.url !== hit[1].url) throw bad('This sign-in is not known. Start it again in Tools.'); if (q.get('error') || !q.get('code')) throw bad('The sign-in was stopped.');
      writeKeys(s => { delete s.oauth[hit[0]].state; }); await finishSignIn(hit[0], def, q.get('code'), callback()); await openNew(hit[0]); return hit[0];
    },
    // One call with its own process and with other values of the environment. Nothing of it stays open.
    async callWith(key, tool, args, env) { const def = servers()[key]; if (!def || isOff(key)) throw Object.assign(new Error('This tool is not connected.'), { code: 'not_connected' }); const { client: c } = await connect(key, { ...def, env: { ...(def.env || {}), ...env } }); try { return await c.callTool({ name: tool, arguments: args || {} }); } finally { await c.close().catch(() => { }); } },
    async call(key, tool, args) { // a tool call of the app itself
      if (!servers()[key]) throw Object.assign(new Error('No tool server "' + key + '" is connected. Add it in Tools.'), { code: 'not_connected' });
      if (!clients.get(key)) await open(key, false); const c = clients.get(key);
      try { return await c.callTool({ name: tool, arguments: args || {} }); } catch (e) { await drop(key); throw Object.assign(new Error(e.message), { code: 'upstream' }); }
    },
    resolve(ref) { const m = models().find(x => x.id === ref); return m ? { ...m, key: keyOf(m.id) } : { id: ref, name: BUILTIN.find(b => b.id === ref)?.name || ref, model: ref, format: 'claude' }; },
    // mcp.json for one run: with fresh sign-ins, and the list of allowed tools
    // What a Claude run can never use, also if the person allowed it in Claude Code itself: locked functions and disconnected tools.
    async denied() {
      if (claude() && !getConfig().claudeLocked) await checkClaude(); const n = k => 'mcp__' + k.replace(/[^\w-]/g, '_'), c = getConfig(), l = { ...(c.claudeLocked || {}) }, mine = Object.keys(servers()).filter(k => !isOff(k));
      // After a start, the app does not know the functions of the own servers yet. It asks them, and it keeps the locked names for the next time.
      await Promise.all(mine.filter(k => !status.get(k)?.tools?.length).map(k => Promise.race([open(k, false), new Promise(r => setTimeout(r, 12000).unref?.())]).catch(() => { })));
      const own = {}, unknown = []; for (const k of mine) { const t = status.get(k)?.tools || []; if (t.length) own[k] = t.map(x => x.name).filter(locked); else if (c.serverLocked?.[k]) own[k] = c.serverLocked[k]; else unknown.push(k); }
      if (JSON.stringify(own) !== JSON.stringify(c.serverLocked || {})) save(x => { x.serverLocked = own; }); Object.assign(l, own);
      for (const [k, t] of Object.entries(allTools())) l[k] = [...new Set([...(l[k] || []), ...t.map(x => x.name).filter(locked)])];
      return ['mcp__foki', ...(c.toolsOff || []).concat(unknown).map(n), ...Object.entries(l).filter(([k]) => !isOff(k)).flatMap(([k, t]) => t.map(x => n(k) + '__' + x))];
    },
    // Connected tools of the Claude account without one function that an agent can use, for example a tool with one function for everything
    closed: async () => { if (claude() && account.state === 'idle') await checkClaude().catch(() => { }); return claude() ? account.servers.filter(x => x.state === 'on' && x.tools.length && !isOff(x.key) && x.tools.every(t => t.locked) && !Object.keys(servers()).some(k => !isOff(k) && k.toLowerCase().replace(/[^a-z0-9]/g, '') === x.name.toLowerCase().replace(/[^a-z0-9]/g, ''))).map(x => x.name) : []; },
    async forRun() {
      const s = structuredClone(servers()); for (const k of Object.keys(s)) if (isOff(k)) delete s[k];
      await Promise.all(Object.entries(s).map(async ([k, d]) => { if (d.url && !d.type) d.type = 'http'; if (!d.url || !readKeys().oauth?.[k]?.tokens) return; const c = clients.get(k); await Promise.race([c ? listTools(c) : open(k, false), /* this renews the sign-in */ new Promise(r => setTimeout(r, 15000))]).catch(() => { }); const t = readKeys().oauth?.[k]; if (t?.url === d.url && t.tokens?.access_token) d.headers = { ...(d.headers || {}), Authorization: 'Bearer ' + t.tokens.access_token }; }));
      return { servers: s, allowed: Object.fromEntries([...Object.keys(s), ...Object.keys(getConfig().allowedTools || {}).filter(isClaude)].map(k => [k, policy(k)])) };
    }
  };
}
