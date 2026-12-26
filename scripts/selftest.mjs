// Self test without a browser: database, live update, run with a test command.
import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'naucrates-'));
process.env.NAUCRATES_DATA = tmp; process.env.PORT = '0';
Object.assign(process.env, { NAUCRATES_HOME: path.join(tmp, 'home'), NAUCRATES_CONFIG: path.join(tmp, 'config.json'), NAUCRATES_SECRETS: path.join(tmp, 'secrets.json') });
fs.mkdirSync(path.join(tmp, 'ws')); fs.writeFileSync(path.join(tmp, 'ws', 'note.md'), 'The word is BLUEBIRD.');
fs.writeFileSync(process.env.NAUCRATES_CONFIG, JSON.stringify({ workspace: path.join(tmp, 'ws'), agent: { command: process.execPath, model: 'test', mcpConfig: path.join(tmp, 'mcp.json'), args: ['-e', "require('fs').writeFileSync(process.env.NAUCRATES_DATA+'/ran.txt',process.argv[1].slice(-40))", '{prompt}'] } })); const slow = "setInterval(()=>{},1000)";
let fail = 0; const ok = (name, v) => { console.log((v ? 'ok   ' : 'FAIL ') + name); if (!v) fail++; };
try {
  const { start } = await import('../server/server.mjs'); const s = await start(0), U = 'http://localhost:' + s.address().port;
  const j = (p, o) => fetch(U + p, o).then(r => r.json()), put = (p, m, d) => j(p, { method: m, headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) });
  await put('/api/db/items/A-1', 'PUT', { title: 'Test', status: 'open' }); await put('/api/db/items/A-1', 'PATCH', { status: 'approved' });
  const d = await j('/api/db/items/A-1'); ok('write and update a document', d.exists && d.data.status === 'approved' && d.data.title === 'Test');
  ok('the document is a file', JSON.parse(fs.readFileSync(path.join(tmp, 'db/items/A-1.json'), 'utf8')).status === 'approved');
  ok('update of a missing document fails', (await fetch(U + '/api/db/items/none', { method: 'PATCH', body: '{}' })).status === 404);
  ok('a bad path is refused', (await fetch(U + '/api/db/items/..%2F..%2Fx')).status >= 400);
  const ev = await fetch(U + '/api/events'), rd = ev.body.getReader(); let got = ''; const read = (async () => { for (let i = 0; i < 6 && !got.includes('"items"'); i++) got += new TextDecoder().decode((await rd.read()).value); })();
  fs.writeFileSync(path.join(tmp, 'db/items/A-2.json'), '{"title":"by an agent","status":"open"}'); await Promise.race([read, new Promise(r => setTimeout(r, 3000))]); ok('a file change reaches the app', got.includes('"items"')); rd.cancel().catch(() => { });
  const l = await put('/api/tool', 'POST', { server: 'Runs', tool: 'list_triggers', args: {} }); ok('the runs are listed', l.payload.data.length >= 2);
  const f = await put('/api/tool', 'POST', { server: 'Runs', tool: 'fire_trigger', args: { trigger_id: l.payload.data[0].id, text: 'TEST MESSAGE' } }); ok('a run starts', f.payload?.status === 'RUNNING');
  await new Promise(r => setTimeout(r, 1500)); ok('the agent got the prompt and the message', fs.existsSync(path.join(tmp, 'ran.txt')) && fs.readFileSync(path.join(tmp, 'ran.txt'), 'utf8').endsWith('TEST MESSAGE'));
  const c = await j('/api/config'); ok('the app says who it is and that the setup is open', c.app === 'naucrates' && c.ready === false && !c.sample); ok('the run ended as done', c.runs[0].last_run?.status === 'SUCCEEDED');
  const cf = JSON.parse(fs.readFileSync(process.env.NAUCRATES_CONFIG, 'utf8')); fs.writeFileSync(process.env.NAUCRATES_CONFIG, JSON.stringify({ ...cf, agent: { ...cf.agent, args: ['-e', slow] } })); await j('/api/config');
  const crc = (tool, args) => put('/api/tool', 'POST', { server: 'Runs', tool, args }), id0 = l.payload.data[0].id; await crc('fire_trigger', { trigger_id: id0, text: '' });
  const sr = await crc('stop_trigger', { trigger_id: id0 }), c2 = await j('/api/config'); ok('a run stops', sr.payload?.stopped === true && c2.runs[0].last_run?.status === 'STOPPED');
  ok('a stop without a run changes nothing', (await crc('stop_trigger', { trigger_id: id0 })).payload?.stopped === false); fs.writeFileSync(process.env.NAUCRATES_CONFIG, JSON.stringify(cf)); await j('/api/config');
  const x = await put('/api/tool', 'POST', { server: 'Nope', tool: 'x', args: {} }); ok('an unknown tool server gives a clear error', x.error?.code === 'not_connected');
  ok('a request with a foreign host is refused', (await fetch(U + '/api/db/items', { headers: { origin: 'https://example.com' } })).status === 403);

  // models and tools: a small model API and a small MCP server on this computer
  const seen = []; const llm = http.createServer(async (q, r) => {
    let b = ''; for await (const c of q) b += c; const o = (d, code = 200) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(d)); };
    if (q.headers.authorization !== 'Bearer KEY-1') return o({ error: { message: 'bad key' } }, 401); if (q.url === '/v1/models') return o({ data: [{ id: 'tiny-1' }] });
    const m = JSON.parse(b), last = m.messages.at(-1), call = (n, a) => o({ choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c' + seen.length, type: 'function', function: { name: n, arguments: JSON.stringify(a) } }] } }] }); seen.push({ last, tools: m.tools.map(t => t.function.name) });
    if (m.tools.some(x => x.function.name === 'ready')) return call('ready', {}); const n = m.messages.filter(x => x.role === 'tool').length;
    if (n === 0) return call('read_file', { path: 'note.md' }); if (n === 1) return call('demo__look', { q: 'x' }); if (n === 2) return call('write_file', { path: '/etc/naucrates-test', content: 'x' }); if (n === 3) return call('write_file', { path: 'out.md', content: 'done' }); o({ choices: [{ message: { role: 'assistant', content: 'Finished.' } }] });
  }); await new Promise(r => llm.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + llm.address().port + '/v1', set = (p, d) => put('/api/settings' + p, 'POST', d), get = () => j('/api/settings');
  ok('the models of an API are listed', (await set('/model/list', { baseUrl: base, key: 'KEY-1' })).models?.[0]?.id === 'tiny-1');
  ok('a wrong key gives a clear error', /key was refused/.test((await set('/model/test', { baseUrl: base, key: 'no', model: 'tiny-1' })).error || ''));
  const t1 = await set('/model/test', { baseUrl: base, key: 'KEY-1', model: 'tiny-1' }); ok('the model test sees that the model can use tools', t1.ok && t1.tools);
  const { id: mid } = await set('/model/save', { name: 'Tiny', baseUrl: base, key: 'KEY-1', model: 'tiny-1' }); const g1 = await get();
  ok('a model is stored and its key stays on the server', g1.models[0].hasKey && !JSON.stringify(g1).includes('KEY-1') && !fs.readFileSync(process.env.NAUCRATES_CONFIG, 'utf8').includes('KEY-1'));
  ok('the file with the keys is private', (fs.statSync(process.env.NAUCRATES_SECRETS).mode & 0o77) === 0 || process.platform === 'win32');
  const demo = path.join(tmp, 'demo.mjs'); fs.writeFileSync(demo, `import { McpServer } from ${JSON.stringify(import.meta.resolve('@modelcontextprotocol/sdk/server/mcp.js'))}; import { StdioServerTransport } from ${JSON.stringify(import.meta.resolve('@modelcontextprotocol/sdk/server/stdio.js'))};
const s = new McpServer({ name: 'demo', version: '1.0.0' }); s.registerTool('look', { description: 'Reads', annotations: { readOnlyHint: true } }, async () => ({ content: [{ type: 'text', text: 'SEEN-' + process.env.TOKEN }] })); s.registerTool('send', { description: 'Sends' }, async () => ({ content: [{ type: 'text', text: 'sent' }] })); await s.connect(new StdioServerTransport());`);
  await set('/mcp/save', { servers: { Demo: { command: process.execPath, args: [demo], env: { TOKEN: 'T-9' } } } }); const cn = await set('/mcp/connect', { key: 'demo' }), sv = (await get()).servers[0];
  ok('an MCP server connects and its tools are listed', cn.ok && sv.tools.length === 2 && sv.state === 'on'); ok('only the tools that read are on at the start', sv.allowed.join() === 'look'); ok('the values of a server stay on the server', !JSON.stringify(sv).includes('T-9') && sv.secrets[0] === 'TOKEN');
  await set('/slack', { server: 'demo' }); const sl = await put('/api/tool', 'POST', { server: 'Slack', tool: 'send', args: {} }); ok('the app can call a tool', sl.content?.[0]?.text === 'sent');
  await set('/model/run', { id: l.payload.data[0].id, model: mid }); await put('/api/tool', 'POST', { server: 'Runs', tool: 'fire_trigger', args: { trigger_id: l.payload.data[0].id, text: 'GO' } });
  let run; for (let i = 0; i < 60; i++) { run = (await j('/api/config')).runs[0].last_run; if (run?.status !== 'RUNNING') break; await new Promise(r => setTimeout(r, 250)); } const said = seen.map(x => x.last.content).join('\n');
  ok('a run works with the API model', run.status === 'SUCCEEDED' && fs.readFileSync(path.join(tmp, 'ws/out.md'), 'utf8') === 'done'); ok('it reads the workspace and uses an allowed tool', said.includes('BLUEBIRD') && said.includes('SEEN-T-9'));
  ok('it does not get a tool that is off', seen.at(-1).tools.includes('demo__look') && !seen.at(-1).tools.includes('demo__send')); ok('it cannot write outside the workspace', said.includes('outside the folders'));
  ok('another local page cannot change settings', (await fetch(U + '/api/settings/mcp/save', { method: 'POST', headers: { origin: 'http://localhost:9', 'content-type': 'application/json' }, body: '{}' })).status === 403);
  await set('/mcp/allow', { key: 'demo', tools: ['look', 'send'] }); ok('a tool that sends cannot be turned on for agents', (await get()).servers[0].allowed.join() === 'look');
  const on = async k => (await get()).servers.find(x => x.key === k)?.allowed.join(); await set('/mcp/allow', { key: 'demo', tools: [] }); await set('/act', { on: true }); ok('"Let agents act" turns on all but a tool that sends', await on('demo') === 'look' && (await get()).act === true);
  await set('/mcp/allow', { key: 'demo', tools: [] }); await set('/mcp/connect', { key: 'demo' }); ok('a function that the person turned off stays off', await on('demo') === ''); await set('/act', { on: false }); ok('the choice from before comes back', await on('demo') === '' && (await get()).act === false);
  await set('/mcp/allowall', { key: 'demo' }); ok('one tool can have all functions on', await on('demo') === 'look'); await set('/act', { on: true });
  // sign-in: a small server with OAuth
  let O = '', client = ''; const mcpo = http.createServer(async (q, r) => {
    let b = ''; for await (const c of q) b += c; const u = new URL(q.url, O), o = (d, code = 200, h = {}) => { r.writeHead(code, { 'content-type': 'application/json', ...h }); r.end(d === null ? '' : JSON.stringify(d)); };
    if (u.pathname.startsWith('/.well-known/oauth-protected-resource')) return o({ resource: O + '/mcp', authorization_servers: [O] });
    if (u.pathname.startsWith('/.well-known/')) return o({ issuer: O, authorization_endpoint: O + '/authorize', token_endpoint: O + '/token', registration_endpoint: O + '/register', response_types_supported: ['code'], code_challenge_methods_supported: ['S256'] });
    if (u.pathname === '/register') { client = JSON.parse(b).redirect_uris[0]; return o({ ...JSON.parse(b), client_id: 'c1' }, 201); }
    if (u.pathname === '/token') { const f = new URLSearchParams(b); return f.get('code') === 'CODE' && f.get('code_verifier') ? o({ access_token: 'AT-1', token_type: 'Bearer', expires_in: 3600, refresh_token: 'RT-1' }) : o({ error: 'invalid_grant' }, 400); }
    if (q.headers.authorization !== 'Bearer AT-1') return o({}, 401, { 'www-authenticate': `Bearer resource_metadata="${O}/.well-known/oauth-protected-resource/mcp"` });
    if (q.method !== 'POST') return o({}, 405); const m = JSON.parse(b); if (m.id === undefined) return o(null, 202);
    o({ jsonrpc: '2.0', id: m.id, result: m.method === 'initialize' ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'o', version: '1' } } : { tools: [{ name: 'find', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } }] } });
  }); await new Promise(r => mcpo.listen(0, '127.0.0.1', r)); O = 'http://127.0.0.1:' + mcpo.address().port;
  await set('/mcp/save', { servers: { cloud: { url: O + '/mcp' } } }); const si = await set('/mcp/connect', { key: 'cloud' }), st = si.signIn && new URL(si.signIn).searchParams.get('state'); ok('a server with a sign-in gives the sign-in page', !!st);
  await fetch(client + '?code=CODE&state=wrong'); ok('a sign-in with a wrong state is refused', (await get()).servers.find(x => x.key === 'cloud').state === 'signin');
  await fetch(client + '?code=CODE&state=' + st); const g3 = await get(), cl = g3.servers.find(x => x.key === 'cloud'); ok('after the sign-in the server is connected', cl.state === 'on' && cl.tools.length === 1); ok('a server that connects later is also on', cl.allowed.join() === 'find' && JSON.parse(fs.readFileSync(process.env.NAUCRATES_CONFIG, 'utf8')).actDone.includes('cloud')); ok('the sign-in stays on the server', !JSON.stringify(g3).includes('AT-1') && !fs.readFileSync(path.join(tmp, 'mcp.json'), 'utf8').includes('AT-1'));
  await set('/mcp/remove', { key: 'cloud' }); mcpo.close();
  await set('/mcp/off', { key: 'demo' }); const off = (await get()).servers.find(s => s.key === 'demo'); ok('a disconnected tool stays in the list and agents cannot use it', off.state === 'off' && !off.allowed.length); ok('a disconnected tool cannot be used by the app', !!(await set('/mcp/on', { key: 'demo' })).error);
  await set('/mcp/connect', { key: 'demo' }); const on2 = (await get()).servers.find(s => s.key === 'demo'); ok('a tool can be connected again with the same functions', on2.state === 'on' && on2.allowed.length > 0);
  await set('/mcp/save', { servers: { mine: { url: 'http://localhost:1/mcp', client: { id: 'CID', secret: 'CSECRET-9' } } } }); ok('own access data never comes back to the page', !JSON.stringify(await get()).includes('CSECRET-9')); await set('/mcp/remove', { key: 'mine' });
  await set('/mcp/remove', { key: 'demo' }); await set('/model/remove', { id: mid }); const g2 = await get(); ok('a model and a server can be removed', !g2.models.length && !g2.servers.length && !g2.runs[0].model);
  // the tools of the Claude account: a small program that answers like Claude Code
  const { claudeTools, claudeKey, locked } = await import('../server/settings.mjs'); const fake = path.join(tmp, 'claude'); if (process.platform !== 'win32') {
    fs.writeFileSync(fake, `#!${process.execPath}
let n = 0; require('readline').createInterface({ input: process.stdin }).on('line', l => { const q = JSON.parse(l), r = q.request.subtype === 'initialize' ? {} : { mcpServers: [{ name: 'other', status: 'connected' }, { name: 'claude.ai Google Docs', status: n++ ? 'connected' : 'pending', tools: [{ name: 'read_doc', annotations: { readOnly: true } }] }] }; console.log(JSON.stringify({ type: 'control_response', response: { subtype: 'success', response: r } })); });`, { mode: 0o755 });
    const ct = await claudeTools(fake, tmp); ok('the tools of the Claude account are listed', ct.length === 1 && ct[0].status === 'connected' && claudeKey(ct[0].name) === 'claude_ai_Google_Docs');
  }
  ok('a tool that can send or pay stays off', ['slack_send_message', 'execute_write', 'executeWrite', 'stripe_api_write', 'createEnvelope', 'cloudtalk_initiate_call', 'respond_to_event', 'outlook_send_draft', 'publish_page_draft', 'slack_schedule_message', 'approve_request'].every(locked) && !['create_draft', 'slack_send_message_draft', 'list_oncall_schedules', 'read_doc', 'search_threads', 'executeRead'].some(locked));
  // sending after an approval: a small program that takes the place of Claude Code and writes down each call
  if (process.platform !== 'win32') {
    const out = path.join(tmp, 'calls.txt'), calls = () => fs.existsSync(out) ? fs.readFileSync(out, 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [];
    fs.writeFileSync(fake, `#!${process.execPath}
require('readline').createInterface({ input: process.stdin }).on('line', l => { const q = JSON.parse(l), a = q.request, say = r => console.log(JSON.stringify({ type: 'control_response', response: { request_id: q.request_id, ...r } }));
if (a.subtype === 'mcp_status') return say({ subtype: 'success', response: { mcpServers: ['Gmail', 'Slack', 'Google Calendar'].map(n => ({ name: 'claude.ai ' + n, status: 'connected' })) } });
if (a.subtype !== 'mcp_call') return say({ subtype: 'success', response: {} }); require('fs').appendFileSync(${JSON.stringify(out)}, JSON.stringify(a) + '\\n');
if (a.arguments.subject === 'refuse') return say({ subtype: 'error', error: 'Invalid To header' }); if (a.arguments.subject === 'slow') return say({ subtype: 'error', error: 'Request timed out' });
say({ subtype: 'success', response: { content: 'ok https://mail.google.com/mail/x', structuredContent: { id: 'm1', threadId: 't1' } } }); });\n`); fs.chmodSync(fake, 0o755);
    fs.writeFileSync(process.env.NAUCRATES_CONFIG, JSON.stringify({ ...cf, agent: { ...cf.agent, command: fake } })); await j('/api/config');
    const post = (server, tool, args, h = { 'sec-fetch-site': 'same-origin' }) => j('/api/tool', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify({ server, tool, args }) }), em = { item: 'A-1', to: ['a@example.com'], subject: 'Hello', body: 'Line 1\n\nLine "2"' };
    ok('only the app can send', !!(await post('Send', 'email', em, {})).error && !!(await post('Slack', 'slack_send_message', { channel_id: 'U1', message: 'x' }, {})).error && !calls().length);
    const e1 = await post('Send', 'email', em), c1 = calls()[0]; ok('an email goes out with the exact text', e1.payload?.threadId === 't1' && c1.tool === 'mcp__claude_ai_Gmail__send_message' && c1.arguments.body === em.body && c1.arguments.to.join() === 'a@example.com');
    ok('the same email does not go out two times', (await post('Send', 'email', em)).error?.code === 'already_sent' && calls().length === 1);
    ok('a refused email can go out again', (await post('Send', 'email', { ...em, subject: 'refuse' })).error?.code === 'refused' && (await post('Send', 'email', { ...em, subject: 'refuse' })).error?.code === 'refused');
    ok('an email without an answer does not go out again', (await post('Send', 'email', { ...em, subject: 'slow' })).error?.code === 'timeout' && (await post('Send', 'email', { ...em, subject: 'slow' })).error?.code === 'already_sent');
    const { makeSender } = await import('../server/send.mjs'), deadLog = path.join(tmp, 'dead.json'), t0 = Date.now(), de = await makeSender({ claude: () => ({ command: '/usr/bin/false', cwd: tmp }), logFile: deadLog }).send('email', em).catch(e => e);
    ok('a program that does not start fails at once and nothing counts as sent', de.code === 'not_connected' && Date.now() - t0 < 3000 && fs.readFileSync(deadLog, 'utf8') === '{}');
    const n0 = calls().length; ok('a wrong address is refused', (await post('Send', 'email', { ...em, to: ['nobody'] })).error?.code === 'refused' && calls().length === n0);
    const iv = await post('Send', 'invite', { item: 'A-1', title: 'Demo', start: '2027-01-05T10:00', end: '2027-01-05T10:30', attendees: ['a@example.com'] }); ok('an invite goes out', !iv.error && calls().at(-1).tool.endsWith('create_event') && calls().at(-1).arguments.attendees[0].email === 'a@example.com' && calls().at(-1).arguments.startTime === '2027-01-05T10:00:00');
    ok('Slack works through the Claude account', !(await post('Slack', 'slack_send_message', { channel_id: 'U1', message: 'Hi' })).error && calls().at(-1).arguments.message === 'Hi'); ok('other functions of Slack stay closed', (await post('Slack', 'slack_schedule_message', {})).error?.code === 'refused');
  }
  const { risk } = await import('../server/settings.mjs'); ok('functions are sorted by risk', risk('claude_ai_Gmail', 'create_draft') === '' && risk('claude_ai_Gmail', 'trash_thread') === 'delete' && risk('claude_ai_Gmail', 'untrash_thread') === '' && risk('claude_ai_Google_Drive', 'share_file') === 'people' && risk('claude_ai_Lusha', 'contacts_search') === 'credits' && risk('claude_ai_Microsoft_365', 'outlook_set_vacation') === 'people' && ['add_leads_to_campaign', 'updateEnvelope'].every(locked) && !locked('create_event'));
  // setup, own runs, schedule and sample data
  const cfg = () => j('/api/config'), ws2 = path.join(tmp, 'new-ws'); ok('the home folder cannot be the workspace', !!(await set('/profile', { workspace: '~' })).error && !!(await set('/profile', { workspace: '/' })).error && !!(await set('/profile', { workspace: path.join(tmp, 'home', 'x') })).error);
  await set('/profile', { name: 'Kim', workspace: ws2, ready: true }); const c5 = await cfg(); ok('the setup is saved and a new folder gets the template', c5.ready && c5.me.name === 'Kim' && fs.existsSync(path.join(ws2, 'CLAUDE.md'))); await set('/profile', { workspace: path.join(tmp, 'ws') }); ok('a folder with files stays as it is', !fs.existsSync(path.join(tmp, 'ws/CLAUDE.md')));
  const { id: rid } = await set('/runs/save', { name: 'Open invoices', text: 'List them.', cron: '0 7 * * 1-5' }), own = async () => (await cfg()).runs.find(r => r.id === rid); ok('an own run has a schedule', !!(await own())?.next_run_at); await set('/runs/schedule', { id: rid, cron: '' }); ok('a schedule can be turned off', !(await own()).next_run_at);
  ok('the text of an own run can be read', (await j('/api/settings/runs/text')).texts[rid] === 'List them.'); ok('a run of the app cannot be removed', !!(await set('/runs/remove', { id: 'run-daily' })).error); await set('/runs/remove', { id: rid }); ok('an own run can be removed', !(await own()));
  await set('/sample', { on: true }); const si2 = await j('/api/db/items'); ok('the sample data is separate', si2.docs.length > 6 && !si2.docs.some(d => d.data.title === 'Test')); await put('/api/db/items/A-02', 'PATCH', { status: 'approved' }); const sr2 = await crc('fire_trigger', { trigger_id: 'run-decisions', text: 'New work in the database: items/A-02.' });
  await new Promise(r => setTimeout(r, 4600)); ok('a run with sample data starts no agent and finishes the card', /^sample-/.test(sr2.payload.session_id) && (await j('/api/db/items/A-02')).data.status === 'done'); ok('sample data sends nothing', (await j('/api/tool', { method: 'POST', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' }, body: JSON.stringify({ server: 'Send', tool: 'email', args: {} }) })).payload.id === 'sample');
  await set('/sample', { on: false }); ok('the own data comes back', (await j('/api/db/items/A-1')).data.title === 'Test');
  ok('an unknown tool of the Claude account cannot be turned on', !!(await set('/mcp/allow', { key: 'claude_ai_X', tools: ['a'] })).error);
  llm.close(); s.close();
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(fail ? fail + ' test(s) failed' : 'All tests passed'); process.exit(fail ? 1 : 0);
