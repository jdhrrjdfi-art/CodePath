import { generationTokens } from '../src/content/dynamic-contract.mjs';
import { providerSpecification, providerContext } from './provider-contract.mjs';

export const CLOUDFLARE_MODEL = '@cf/qwen/qwen3-30b-a3b-fp8';

async function boundedResponse(response) {
  if (!response.ok || response.redirected) {
    await response.body?.cancel();
    const error = new Error('Cloudflare request failed');
    if ([402, 429].includes(response.status)) error.code = 'PROVIDER_QUOTA';
    throw error;
  }
  if (!response.headers.get('content-type')?.toLowerCase().includes('application/json') || Number(response.headers.get('content-length')) > 131072) {
    await response.body?.cancel();
    throw new Error('Invalid Cloudflare response');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty Cloudflare response');
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 131072) throw new Error('Cloudflare response exceeds limit');
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export class CloudflareProvider {
  constructor({ apiToken, accountId, model = CLOUDFLARE_MODEL, freePlanConfirmed = false, fetchImpl = fetch }) {
    if (!freePlanConfirmed) throw new Error('Confirm Workers Free without paid AI credits before enabling requests');
    if (typeof apiToken !== 'string' || !apiToken.trim() || apiToken.length > 512 || /\s/.test(apiToken)) throw new Error('Invalid Cloudflare token');
    if (typeof accountId !== 'string' || !/^[a-f0-9]{32}$/i.test(accountId)) throw new Error('Invalid Cloudflare account');
    if (model !== CLOUDFLARE_MODEL) throw new Error('Only the selected Cloudflare model is allowed');
    this.kind = 'cloud';
    this.engine = 'cloudflare';
    this.model = model;
    this.apiToken = apiToken;
    this.endpoint = 'https://api.cloudflare.com/client/v4/accounts/' + accountId + '/ai/v1/chat/completions';
    this.fetchImpl = fetchImpl;
  }
  async status() {
    return { available: true, state: 'configured', model: this.model };
  }
  async respond(context, signal) {
    signal?.throwIfAborted();
    const { schema, instructions } = providerSpecification(context);
    const response = await this.fetchImpl(this.endpoint, {
      method: 'POST', signal, redirect: 'manual',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + this.apiToken },
      body: JSON.stringify({
        model: this.model, stream: false, max_tokens: generationTokens(context), temperature: 0.3,
        response_format: context.intent?.startsWith('curriculum-') ? { type: 'json_schema', json_schema: schema } : { type: 'json_object' },
        messages: [
          { role: 'system', content: instructions + '\nReturn only the requested DATA object, not the JSON schema itself. Never add schema metadata such as type, properties, required, additionalProperties or $defs to the answer. Do not wrap it in Markdown. Validation schema:\n' + JSON.stringify(schema) },
          { role: 'user', content: JSON.stringify(providerContext(context)) },
        ],
      }),
    });
    const payload = await boundedResponse(response);
    const choice = payload.choices?.[0];
    const content = choice?.message?.content;
    if (payload.error || payload.success === false || payload.choices?.length !== 1 || choice?.finish_reason !== 'stop' || choice.message.refusal || choice.message.tool_calls?.length || typeof content !== 'string' || !content.trim() || content.length > (context.lessonFormat === 'activities-v1' ? 24000 : 16000)) throw new Error('Invalid Cloudflare model output');
    const output = JSON.parse(content);
    if (!output || typeof output !== 'object' || Array.isArray(output)) throw new Error('Expected a Cloudflare JSON object');
    return output;
  }
}
