// The Claude API with only an API key. agent.mjs uses it for models with the Anthropic format. Claude Code is not necessary for them.
import Anthropic from '@anthropic-ai/sdk';
const strip = u => String(u).replace(/\/+$/, '').replace(/\/v1$/, '');
// These models can decline a request by mistake. The API then asks another Claude model in the same call.
const SAFE = /^claude-(fable-5|opus-5|sonnet-5-[56])/;
// The API refuses these words at the top of a schema. The tool itself still checks its input.
const schema = s => { const { oneOf, anyOf, allOf, ...x } = s || {}; return { ...x, type: 'object', properties: x.properties || {} }; };
const STOP = { max_tokens: 'The answer of the model was too long.', model_context_window_exceeded: 'The run read more text than the model can hold.', schema_enforcement_failed: 'The model did not follow the form of a tool.' };

export async function claudeRun({ job, system, tools, runTool, say, turns }) {
  const base = strip(job.baseUrl), own = base === 'https://api.anthropic.com', key = job.key || 'none';
  // A key goes only to the address of this model, never to an address or with a sign-in from the environment.
  const client = new Anthropic({ baseURL: base, apiKey: key, authToken: null, defaultHeaders: own ? {} : { 'x-api-key': key, authorization: 'Bearer ' + key }, maxRetries: 4, fetchOptions: { redirect: 'error' } });
  const info = await client.models.retrieve(job.model).catch(e => { if (e instanceof Anthropic.AuthenticationError) throw e; return null; }), can = info?.capabilities;
  const params = {
    model: job.model, max_tokens: Math.min(64000, info?.max_tokens || (own ? 32000 : 16000)), system,
    tools: tools.map(({ function: f }) => ({ name: f.name, description: f.description, input_schema: schema(f.parameters) })),
    ...(can?.thinking?.types?.adaptive?.supported ? { thinking: { type: 'adaptive' } } : {}), ...(can?.effort?.supported ? { output_config: { effort: 'medium' } } : {}),
    ...(own ? { cache_control: { type: 'ephemeral' } } : {}), ...(own && SAFE.test(job.model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {})
  };
  const messages = [{ role: 'user', content: job.prompt }];
  for (let turn = 0; turn < turns; turn++) {
    const m = await client.beta.messages.stream({ ...params, messages }).finalMessage();
    // After a change of the model, the thoughts and the tool calls of the first model do not count.
    const cut = m.content.findLastIndex(b => b.type === 'fallback'), content = m.content.filter((b, i) => i >= cut || !['thinking', 'redacted_thinking', 'tool_use'].includes(b.type));
    const text = content.filter(b => b.type === 'text').map(b => b.text).join(''); if (text) say('\n' + text, 'text');
    if (m.stop_reason === 'refusal') throw new Error('The model declined this task' + (m.stop_details?.category ? ' (' + m.stop_details.category + ')' : '') + '.');
    if (m.stop_reason === 'end_turn' || m.stop_reason === 'stop_sequence') return;
    messages.push({ role: 'assistant', content }); if (m.stop_reason === 'pause_turn') continue;
    if (m.stop_reason !== 'tool_use') throw new Error(STOP[m.stop_reason] || 'The model stopped early: ' + m.stop_reason + '.');
    const results = []; for (const b of content) if (b.type === 'tool_use') { const { out, error } = await runTool(b.name, b.input); results.push({ type: 'tool_result', tool_use_id: b.id, content: out || '(empty)', ...(error ? { is_error: true } : {}) }); }
    messages.push({ role: 'user', content: results });
  }
  throw new Error('The run stopped after ' + turns + ' steps.');
}
export const claudeError = e => e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError ? 'The key was refused. Check it in Settings, "Models".' : e instanceof Anthropic.NotFoundError ? 'The address or the model was not found.' : e instanceof Anthropic.RateLimitError ? 'The provider limits your requests now. Try again later.' : e instanceof Anthropic.APIConnectionError ? 'The model did not answer: ' + e.message : e instanceof Anthropic.APIError ? 'The model answered with error ' + e.status + ': ' + String(e.message).slice(0, 400) : e.message;
