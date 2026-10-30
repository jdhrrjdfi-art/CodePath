import {structuredFetch} from './structured-request.mjs';
import { generationTokens } from '../src/content/dynamic-contract.mjs';
import { providerSpecification, providerContext } from './provider-contract.mjs';

export function localEndpoint(value = 'http://127.0.0.1:1234') {
  if (typeof value !== 'string' || !/^http:\/\/(127\.0\.0\.1|\[::1\])(?::([0-9]{1,5}))?\/?$/.test(value)) throw new Error('Use an explicit HTTP loopback endpoint');
  const endpoint = new URL(value);
  const port = endpoint.port ? Number(endpoint.port) : 80;
  if (port < 1 || port > 65535) throw new Error('Invalid local port');
  return endpoint.origin;
}

export async function boundedJson(response, limit = 65536) {
  if (!response.ok || response.redirected) {
    const error = new Error('Local provider request failed');
    if ([402, 429].includes(response.status)) error.code = 'PROVIDER_QUOTA';
    await response.body?.cancel();
    throw error;
  }
  if (!response.headers.get('content-type')?.toLowerCase().includes('application/json') || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw new Error('Invalid local response');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty local response');
  let size = 0;
  const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) throw new Error('Local response too large');
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export class LMStudioProvider {
  constructor({ endpoint, model, engine = 'lmstudio', apiKey = '', fetchImpl = fetch, statusTimeoutMs = 2000, statusCacheMs = 5000 }) {
    if (!['lmstudio', 'ollama', 'llamacpp'].includes(engine)) throw new Error('Unknown local engine');
    this.engine = engine;
    this.endpoint = localEndpoint(endpoint);
    if (typeof model !== 'string' || !model.trim() || model.length > 200 || /[\x00-\x1f\x7f]/.test(model)) throw new Error('Select a local model explicitly');
    if (typeof apiKey !== 'string' || /[\r\n]/.test(apiKey)) throw new Error('Invalid local authentication');
    this.kind = 'local';
    this.model = model;
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
    this.statusTimeoutMs = statusTimeoutMs;
    this.statusCacheMs = statusCacheMs;
    this.statusUntil = 0;
    this.pendingStatus = null;
  }
  headers() {
    return { 'Content-Type': 'application/json', ...(this.apiKey ? { Authorization: 'Bearer ' + this.apiKey } : {}) };
  }
  async status() {
    if (this.pendingStatus && Date.now() < this.statusUntil) return this.pendingStatus;
    this.statusUntil = Date.now() + this.statusCacheMs;
    this.pendingStatus = (async () => {
      try {
        const response = await this.fetchImpl(this.endpoint + '/v1/models', { headers: this.headers(), redirect: 'manual', signal: AbortSignal.timeout(this.statusTimeoutMs) });
        const payload = await boundedJson(response);
        const visible = Array.isArray(payload.data) && payload.data.length <= 200 && payload.data.some(item => item?.id === this.model);
        return { available: visible, state: visible ? 'model-visible' : 'model-missing', model: this.model };
      } catch { return { available: false, state: 'server-unavailable', model: this.model }; }
    })();
    return this.pendingStatus;
  }
  async respond(context, signal) {
    const { schema, instructions } = providerSpecification(context);
    const response = await structuredFetch(this.fetchImpl,this.endpoint + '/v1/chat/completions', {
      method: 'POST', signal, redirect: 'manual', headers: this.headers(),
      body: JSON.stringify({
        model: this.model, stream: false, max_tokens: generationTokens(context), temperature: 0.3,
        messages: [{ role: 'system', content: instructions }, { role: 'user', content: JSON.stringify(providerContext(context)) }],
        response_format: { type: 'json_schema', json_schema: { name: 'codepath_tutor', strict: true, schema } },
      }),
    }, this.structuredCapabilities??={});
    const payload = await boundedJson(response);
    const choice = payload.choices?.[0];
    const content = choice?.message?.content;
    if (choice?.finish_reason !== 'stop' || choice.message.refusal || choice.message.tool_calls?.length || typeof content !== 'string' || !content.trim() || content.length > (['activities-v1','activities-v2'].includes(context.lessonFormat) ? 24000 : 16000)) throw new Error('Invalid local model output');
    return JSON.parse(content);
  }
}
