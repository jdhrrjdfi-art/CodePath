import {structuredFetch} from './structured-request.mjs';
import {apiModelId,defaultApiModels} from '../src/ai/provider-models.mjs';
import { generationTokens } from '../src/content/dynamic-contract.mjs';
import { providerSpecification, providerContext } from './provider-contract.mjs';

export const OPENROUTER_MODEL = defaultApiModels.openrouter;
const endpoint = 'https://openrouter.ai/api/v1/chat/completions';

async function responseJson(response) {
  if (!response.ok || response.redirected) {
    await response.body?.cancel();
    const error = new Error('OpenRouter request failed');
    if (Number.isInteger(response.status) && response.status >= 400 && response.status <= 599) error.status = response.status;
    if ([402, 429].includes(response.status)) error.code = 'PROVIDER_QUOTA';
    throw error;
  }
  if (!response.headers.get('content-type')?.toLowerCase().includes('application/json') || Number(response.headers.get('content-length')) > 65536) {
    await response.body?.cancel();
    throw new Error('Invalid OpenRouter response');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty OpenRouter response');
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 65536) throw new Error('OpenRouter response exceeds limit');
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export class OpenRouterProvider {
  constructor({ apiKey, model = OPENROUTER_MODEL, paidAllowed=false, fetchImpl = fetch }) {
    if (typeof apiKey !== 'string' || !apiKey.trim() || apiKey.length > 512 || /\s/.test(apiKey)) throw new Error('Missing or invalid OpenRouter key');
    model=apiModelId('openrouter',model);
    this.kind = 'cloud';
    this.engine = 'openrouter';
    this.model = model;
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
    this.paidAllowed=paidAllowed===true;
  }
  async status() {
    return { available: this.verified === true, state: 'configured', model: this.model };
  }
  async respond(context, signal) {
    signal?.throwIfAborted();
    const { schema, instructions } = providerSpecification(context);
    const response = await structuredFetch(this.fetchImpl,endpoint, {
      method: 'POST', signal, redirect: 'manual',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + this.apiKey },
      body: JSON.stringify({
        model: this.model, stream: false, max_tokens: generationTokens(context), temperature: 0.3,
        messages: [
          { role: 'system', content: instructions + '\nReturn only one JSON object matching this schema. Do not wrap it in Markdown:\n' + JSON.stringify(schema) },
          { role: 'user', content: JSON.stringify(providerContext(context)) },
        ],
        response_format: { type: 'json_object' },
        provider: { allow_fallbacks: false, require_parameters: true, ...(!this.paidAllowed?{max_price: { prompt: 0, completion: 0, request: 0 }}:{}) },
        plugins: [],
        reasoning: { enabled: false },
      }),
    },this.structuredCapabilities??={});
    const payload = await responseJson(response);
    const choice = payload.choices?.[0];
    const content = choice?.message?.content;
    if (payload.error || payload.choices?.length !== 1 || choice?.finish_reason !== 'stop' || choice.message.refusal || choice.message.tool_calls?.length || typeof content !== 'string' || !content.trim() || content.length > (['activities-v1','activities-v2'].includes(context.lessonFormat) ? 24000 : 16000)) throw new Error('Invalid OpenRouter model output');
    const output = JSON.parse(content);
    if (!output || typeof output !== 'object' || Array.isArray(output)) throw new Error('Expected an OpenRouter JSON object');
    this.verified = true;
    return output;
  }
}
