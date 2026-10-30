import {structuredFetch} from './structured-request.mjs';
import { generationTokens } from '../src/content/dynamic-contract.mjs';
import { providerSpecification, providerContext } from './provider-contract.mjs';
async function boundedResponse(response) {
  if (!response.ok || response.redirected) {
    await response.body?.cancel();
    const error = new Error('Provider request failed');
    if ([402, 429].includes(response.status)) error.code = 'PROVIDER_QUOTA';
    throw error;
  }
  if (!response.headers.get('content-type')?.toLowerCase().includes('application/json') || Number(response.headers.get('content-length')) > 131072) {
    await response.body?.cancel();
    throw new Error('Invalid provider response');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty provider response');
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 131072) throw new Error('Provider response exceeds limit');
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
export class OpenAIProvider {
  constructor({ apiKey, model, fetchImpl = fetch }) {
    this.kind = 'cloud';
    this.apiKey = apiKey;
    this.model = model;
    this.fetchImpl = fetchImpl;
  }
  async status() { return {available:this.verified === true,state:'configured',model:this.model}; }
  async respond(context, signal) {
    const { schema, instructions } = providerSpecification(context);
    const response = await structuredFetch(this.fetchImpl,'https://api.openai.com/v1/responses', {
      method: 'POST', signal, redirect: 'manual',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + this.apiKey },
      body: JSON.stringify({ model: this.model, store: false, max_output_tokens: generationTokens(context),
        instructions,
        input: [{ role: 'user', content: JSON.stringify(providerContext(context)) }],
        text: { format: { type: 'json_schema', name: 'codepath_tutor', strict: true, schema } },
      }),
    }, this.structuredCapabilities??={});
    const payload = await boundedResponse(response);
    if (payload.status !== 'completed') throw new Error('Provider incomplete');
    const messages = payload.output?.filter(item => item.type === 'message');
    const contents = messages?.[0]?.content;
    if (messages?.length !== 1 || contents?.length !== 1 || contents[0]?.type !== 'output_text') throw new Error('Invalid provider output');
    const text = contents[0].text;
    if (typeof text !== 'string' || !text.trim() || text.length > (['activities-v1','activities-v2'].includes(context.lessonFormat) ? 24000 : 16000)) throw new Error('Invalid provider output');
    const result = JSON.parse(text); this.verified = true; return result;
  }
}
