import {structuredFetch} from './structured-request.mjs';
import { generationTokens } from '../src/content/dynamic-contract.mjs';
import { providerSpecification, providerContext } from './provider-contract.mjs';
import { boundedJson } from './local-provider.mjs';
import { isIP } from 'node:net';

export function compatibleEndpoint(value) {
  if (typeof value !== 'string' || value.length > 500 || /[\s%\\]/.test(value)) throw new Error('Invalid compatible API address');
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !url.hostname.includes('.') || url.hostname.endsWith('.') || isIP(url.hostname.replace(/^\[|\]$/g, '')) || /(?:^|\.)(localhost|local|internal|home|test|invalid)$/.test(url.hostname)) throw new Error('Use an explicit public HTTPS API address');
  return url.href.replace(/\/+$/, '');
}

// Destinations come only from explicit device setup, never from model context.
const endpoints = {
  google: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  anthropic: 'https://api.anthropic.com/v1/messages',
};
export class StructuredCloudProvider {
  constructor({ provider, apiKey, model, apiBase, fetchImpl = fetch }) {
    if (!Object.hasOwn(endpoints, provider) && provider !== 'compatible') throw new Error('Unknown cloud provider');
    if (typeof apiKey !== 'string' || !apiKey || apiKey.length > 512 || /\s/.test(apiKey)) throw new Error('Invalid API key');
    if (typeof model !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/.test(model)) throw new Error('Select a model explicitly');
    const base=provider==='compatible'?compatibleEndpoint(apiBase):null;
    const endpoint = base ? base.endsWith('/chat/completions')?base:base+'/chat/completions' : endpoints[provider];
    Object.assign(this, { kind: 'cloud', engine: provider, endpoint, apiKey, model, fetchImpl });
  }
  async status() { return {available:this.verified === true,state:'configured',model:this.model}; }
  async respond(context, signal) {
    const { schema, instructions } = providerSpecification(context);
    const anthropic = this.engine === 'anthropic';
    const response = await structuredFetch(this.fetchImpl,this.endpoint, {
      method: 'POST', signal, redirect: 'error',
      headers: { 'Content-Type': 'application/json', ...(anthropic ? { 'x-api-key': this.apiKey, 'anthropic-version': '2023-06-01' } : { Authorization: 'Bearer ' + this.apiKey }) },
      body: JSON.stringify(anthropic ? {
        model: this.model, max_tokens: generationTokens(context), system: instructions,
        messages: [{ role: 'user', content: JSON.stringify(providerContext(context)) }],
        output_config: { format: { type: 'json_schema', schema } },
      } : {
        model: this.model, stream: false, max_tokens: generationTokens(context),
        messages: [{ role: 'system', content: instructions }, { role: 'user', content: JSON.stringify(providerContext(context)) }],
        response_format: { type: 'json_schema', json_schema: { name: 'codepath_tutor', strict: true, schema } },
      }),
    }, this.structuredCapabilities??={});
    const payload = await boundedJson(response, 131072);
    let text;
    if (anthropic) {
      if (payload.stop_reason !== 'end_turn' || payload.content?.length !== 1 || payload.content[0].type !== 'text') throw new Error('Incomplete cloud response');
      text = payload.content[0].text;
    } else {
      const choice = payload.choices?.[0];
      if (payload.choices?.length !== 1 || choice.finish_reason !== 'stop' || choice.message?.refusal || choice.message?.tool_calls?.length) throw new Error('Incomplete cloud response');
      text = choice.message?.content;
    }
    if (typeof text !== 'string' || !text.trim() || text.length > (['activities-v1','activities-v2'].includes(context.lessonFormat) ? 24000 : 16000)) throw new Error('Invalid cloud output');
    const result = JSON.parse(text); this.verified = true; return result;
  }
}
