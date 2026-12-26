// MCP connections: used by the server (settings, tool calls of the app) and by agent.mjs (runs with an API model).
import { readSecrets, writeSecrets } from './store.mjs';

const lazy = async () => {
  try {
    const [a, b, c, d, e] = await Promise.all([import('@modelcontextprotocol/sdk/client/index.js'), import('@modelcontextprotocol/sdk/client/stdio.js'), import('@modelcontextprotocol/sdk/client/streamableHttp.js'), import('@modelcontextprotocol/sdk/client/sse.js'), import('@modelcontextprotocol/sdk/client/auth.js')]);
    return { ...a, ...b, ...c, ...d, ...e };
  } catch { throw Object.assign(new Error('Run "npm install" in the project folder first. Tools need the package @modelcontextprotocol/sdk.'), { code: 'not_connected' }); }
};
const limit = (p, ms, what) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(Object.assign(new Error(what + ' did not answer in ' + ms / 1000 + ' s.'), { code: 'timeout' })), ms); })]).finally(() => clearTimeout(t)); };

// OAuth data of one server. It is stored outside the project. `onUrl` gets the sign-in page.
export function oauthProvider(key, url, redirect, onUrl) {
  const get = () => { const o = readSecrets().oauth?.[key]; return o && o.url === url ? o : {}; }; // a sign-in belongs to one address
  const put = p => writeSecrets(s => { s.oauth ??= {}; s.oauth[key] = { ...(s.oauth[key]?.url === url ? s.oauth[key] : {}), url, ...p }; });
  return {
    get redirectUrl() { return redirect; },
    get clientMetadata() { return { client_name: 'Naucrates', redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }; },
    state() { const v = crypto.randomUUID(); put({ state: v }); return v; },
    clientInformation() { const o = get(); return o.client && o.redirect === redirect ? o.client : undefined; },
    saveClientInformation(client) { put({ client, redirect }); },
    tokens() { return get().tokens; },
    saveTokens(tokens) { put({ tokens }); },
    redirectToAuthorization(u) { if (!onUrl) return; if (!/^https:$/.test(u.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) throw new Error('The sign-in page is not secure.'); if (u.hostname === 'accounts.google.com') { u.searchParams.set('access_type', 'offline'); u.searchParams.set('prompt', 'consent'); } /* else the sign-in ends after one hour */ onUrl(u.href); },
    saveCodeVerifier(verifier) { put({ verifier }); },
    codeVerifier() { return get().verifier || ''; },
    invalidateCredentials(scope) { if (get().ownClient) { if (scope !== 'verifier') put({ tokens: undefined }); return; } if (scope === 'all') put({ tokens: undefined, client: undefined, verifier: undefined }); if (scope === 'tokens') put({ tokens: undefined }); if (scope === 'client') put({ client: undefined }); if (scope === 'verifier') put({ verifier: undefined }); }
  };
}

// Connects to one server of mcp.json. Returns { client } or { signIn: url } when the person must sign in first.
export async function connect(key, def, { redirect = 'http://localhost:4774/oauth/callback', interactive = false, ms = 45000 } = {}) {
  const sdk = await lazy(), client = () => new sdk.Client({ name: 'naucrates', version: '1.0.0' });
  if (!def.url) {
    if (!def.command) throw new Error('This server has no address and no command.');
    const c = client(), tr = new sdk.StdioClientTransport({ command: def.command, args: def.args || [], env: { ...process.env, ...(def.env || {}) }, stderr: 'pipe' });
    let err = ''; tr.stderr?.on('data', d => { err = (err + d).slice(-600); });
    try { await limit(c.connect(tr), ms, 'The program'); } catch (e) { await tr.close().catch(() => { }); throw Object.assign(new Error(e.code === 'ENOENT' ? 'The command "' + def.command + '" was not found on this computer.' : e.message + (err.trim() ? ' ' + err.trim().split('\n').slice(-3).join(' ') : '')), { code: 'not_connected' }); }
    return { client: c };
  }
  const url = new URL(def.url), fixed = Object.keys(def.headers || {}).some(h => /^authorization$/i.test(h));
  let signIn = '';
  const authProvider = fixed ? undefined : oauthProvider(key, def.url, redirect, interactive ? u => { signIn = u; } : null), opt = { authProvider, requestInit: { headers: def.headers || {} } };
  const attempt = async tr => { const c = client(); try { await limit(c.connect(tr), ms, 'The server'); return { client: c }; } catch (e) { await tr.close().catch(() => { }); throw e; } };
  const need = e => e instanceof sdk.UnauthorizedError || e?.code === 401 || /\b401\b|unauthorized/i.test(e?.message || '');
  const denied = () => Object.assign(new Error(fixed ? 'The server refused the token.' : 'Sign in to this server first.'), { code: 'needs_reauth' });
  try { return await attempt(def.type === 'sse' ? new sdk.SSEClientTransport(url, opt) : new sdk.StreamableHTTPClientTransport(url, opt)); }
  catch (e) {
    if (signIn) return { signIn }; if (need(e)) throw denied();
    if (def.type !== 'sse' && [400, 404, 405].includes(e?.code)) try { return await attempt(new sdk.SSEClientTransport(url, opt)); } catch (e2) { if (signIn) return { signIn }; if (need(e2)) throw denied(); }
    throw Object.assign(new Error(/fetch failed/.test(e.message) ? 'The address did not answer: ' + url.host : e.message), { code: e.code === 'timeout' ? 'timeout' : 'not_connected' });
  }
}
export async function finishSignIn(key, def, code, redirect) {
  const sdk = await lazy(), tr = new sdk.StreamableHTTPClientTransport(new URL(def.url), { authProvider: oauthProvider(key, def.url, redirect, null) }); await tr.finishAuth(code); await tr.close().catch(() => { });
}
export async function listTools(client) {
  const out = []; let cursor; for (let i = 0; i < 20; i++) { const r = await limit(client.listTools(cursor ? { cursor } : {}), 30000, 'The server'); out.push(...(r.tools || [])); if (!r.nextCursor) break; cursor = r.nextCursor; } return out;
}
