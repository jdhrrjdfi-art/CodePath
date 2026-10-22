import { generationTokens } from '../src/content/dynamic-contract.mjs';
import { providerSpecification } from './provider-contract.mjs';
export class OpenAIProvider {
  constructor({ apiKey, model, fetchImpl = fetch }) {
    this.kind = 'cloud';
    this.apiKey = apiKey;
    this.model = model;
    this.fetchImpl = fetchImpl;
  }
  async respond(context, signal) {
    const { schema, instructions } = providerSpecification(context);
    const response = await this.fetchImpl('https://api.openai.com/v1/responses', {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + this.apiKey },
      body: JSON.stringify({ model: this.model, store: false, max_output_tokens: generationTokens(context),
        instructions,
        input: [{ role: 'user', content: JSON.stringify(context) }],
        text: { format: { type: 'json_schema', name: 'codepath_tutor', strict: true, schema } },
      }),
    });
    if (!response.ok) { const error = new Error('Provider request failed'); if (response.status === 429) error.code = 'PROVIDER_QUOTA'; throw error; }
    const payload = await response.json();
    if (payload.status !== 'completed') throw new Error('Provider incomplete');
    const text = payload.output?.flatMap(item => item.type === 'message' ? item.content ?? [] : []).filter(item => item.type === 'output_text').map(item => item.text).join('');
    if (!text || text.length > (context.lessonFormat === 'activities-v1' ? 24000 : 16000)) throw new Error('Invalid provider output');
    return JSON.parse(text);
  }
}
