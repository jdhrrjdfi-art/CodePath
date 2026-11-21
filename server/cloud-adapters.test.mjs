import { it, expect, vi } from 'vitest';
import { StructuredCloudProvider, compatibleEndpoint } from './cloud-adapters.mjs';
const context = { intent: 'report', forecast: true, locale: 'en', facts: [], goal: 'Learn Python' };
const output = { day: 'One program', week: 'Practise', month: 'Small project' };
const response = (provider, text = JSON.stringify(output)) => provider === 'anthropic'
  ? { stop_reason: 'end_turn', content: [{ type: 'text', text }] }
  : { choices: [{ finish_reason: 'stop', message: { content: text } }] };
for (const provider of ['google', 'anthropic']) {
  it(provider + ': uses the chosen model, strict shared schema, server-only key and abort signal', async () => {
    const fetchImpl = vi.fn(async () => Response.json(response(provider)));
    const adapter = new StructuredCloudProvider({ provider, apiKey: 'placeholder', model: 'chosen-model', fetchImpl });
    const signal = new AbortController().signal;
    expect(await adapter.respond(context, signal)).toEqual(output);
    const [url, options] = fetchImpl.mock.calls[0], body = JSON.parse(options.body);
    expect(url).toBe(provider === 'google' ? 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions' : 'https://api.anthropic.com/v1/messages');
    expect(options).toMatchObject({ signal, redirect: 'error' });
    expect(body.model).toBe('chosen-model');
    expect(JSON.stringify(body)).not.toContain('placeholder');
    expect(provider === 'anthropic' ? body.output_config.format.schema : body.response_format.json_schema.schema).toMatchObject({ required: ['day', 'week', 'month'] });
  });
  it(provider + ': rejects truncated, refused, malformed and oversized responses without a second request', async () => {
    const incomplete = response(provider);
    if (provider === 'anthropic') incomplete.stop_reason = 'max_tokens';
    else incomplete.choices[0].finish_reason = 'length';
    const refused = provider === 'anthropic' ? { stop_reason: 'refusal', content: [] } : { choices: [{ finish_reason: 'stop', message: { refusal: 'refused' } }] };
    for (const payload of [incomplete, refused, response(provider, 'not JSON'), response(provider, 'x'.repeat(16001))]) {
      const fetchImpl = vi.fn(async () => Response.json(payload));
      const adapter = new StructuredCloudProvider({ provider, apiKey: 'placeholder', model: 'chosen', fetchImpl });
      await expect(adapter.respond(context)).rejects.toThrow();
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });
  it(provider + ': preserves quota and cancellation failures', async () => {
    for (const status of [402, 429]) {
      const adapter = new StructuredCloudProvider({ provider, apiKey: 'placeholder', model: 'chosen', fetchImpl: async () => Response.json({}, { status }) });
      await expect(adapter.respond(context)).rejects.toMatchObject({ code: 'PROVIDER_QUOTA' });
    }
    const fetchImpl = vi.fn(async () => { throw new DOMException('Aborted', 'AbortError'); });
    await expect(new StructuredCloudProvider({ provider, apiKey: 'placeholder', model: 'chosen', fetchImpl }).respond(context)).rejects.toMatchObject({ name: 'AbortError' });
  });
}
it('does not accept arbitrary destinations, missing models or malformed keys', () => {
  for (const options of [{ provider: 'https://evil.invalid' }, { model: '' }, { apiKey: 'placeholder' + '\n' }]) expect(() => new StructuredCloudProvider({ provider: 'google', apiKey: 'placeholder', model: 'chosen', ...options })).toThrow();
});
it('uses an explicitly selected compatible HTTPS endpoint and the strict shared contract',async()=>{
  expect(compatibleEndpoint('https://api.example.com/v1/')).toBe('https://api.example.com/v1');
  const fetchImpl=vi.fn(async()=>Response.json(response('google')));
  const adapter=new StructuredCloudProvider({provider:'compatible',apiBase:'https://api.example.com/v1/',apiKey:'placeholder',model:'chosen',fetchImpl});
  expect(await adapter.respond(context)).toEqual(output);
  expect(fetchImpl.mock.calls[0][0]).toBe('https://api.example.com/v1/chat/completions');
  expect(fetchImpl.mock.calls[0][1].redirect).toBe('error');
  for(const endpoint of ['http://api.example.com/v1','https://localhost/v1','https://127.0.0.1/v1','https://[::ffff:127.0.0.1]/v1','https://127.0.0.1./v1','https://secret@api.example.com/v1','https://api.example.com/v1?key=synthetic','https://api.example.com/v1#hash','https://host.local/v1'])expect(()=>compatibleEndpoint(endpoint)).toThrow();
});
