import { EmbeddedProvider } from './embedded-provider.mjs';
import { LMStudioProvider } from './local-provider.mjs';
import { OpenAIProvider } from './provider.mjs';
import { OpenRouterProvider } from './openrouter-provider.mjs';
import { CloudflareProvider } from './cloudflare-provider.mjs';
import { StructuredCloudProvider } from './cloud-adapters.mjs';

export function tutorConfiguration(environment = process.env) {
  if (environment.TUTOR_ENABLED !== 'true') return { provider: null, state: 'not-configured', kind: null };
  if (['google', 'anthropic', 'compatible'].includes(environment.TUTOR_PROVIDER)) {
    const engine = environment.TUTOR_PROVIDER;
    const prefix = engine === 'google' ? 'GOOGLE_AI' : engine === 'anthropic' ? 'ANTHROPIC' : 'COMPATIBLE';
    try {
      return { provider: new StructuredCloudProvider({ provider: engine, apiKey: environment[prefix + '_API_KEY'], model: environment[prefix + '_MODEL'], apiBase: environment.COMPATIBLE_BASE_URL }), state: 'configured', kind: 'cloud', engine };
    } catch { return { provider: null, state: 'invalid-configuration', kind: 'cloud', engine }; }
  }
  if (environment.TUTOR_PROVIDER === 'cloudflare') {
    try {
      if (!environment.CLOUDFLARE_API_TOKEN || !environment.CLOUDFLARE_ACCOUNT_ID) return { provider: null, state: 'not-configured', kind: 'cloud', engine: 'cloudflare' };
      return { provider: new CloudflareProvider({ apiToken: environment.CLOUDFLARE_API_TOKEN, accountId: environment.CLOUDFLARE_ACCOUNT_ID, model: environment.CLOUDFLARE_MODEL, freePlanConfirmed: environment.CLOUDFLARE_WORKERS_FREE_CONFIRMED === 'true' }), state: 'configured', kind: 'cloud', engine: 'cloudflare' };
    } catch { return { provider: null, state: 'invalid-configuration', kind: 'cloud', engine: 'cloudflare' }; }
  }
  if (environment.TUTOR_PROVIDER === 'embedded') return { provider: new EmbeddedProvider({ resourceRoot: environment.CODEPATH_MODEL_RESOURCES }), state: 'configured', kind: 'local' };
  if (environment.TUTOR_PROVIDER === 'openrouter') {
    try {
      if (!environment.OPENROUTER_API_KEY) return { provider: null, state: 'not-configured', kind: 'cloud', engine: 'openrouter' };
      return { provider: new OpenRouterProvider({ apiKey: environment.OPENROUTER_API_KEY, model: environment.OPENROUTER_MODEL,paidAllowed:environment.OPENROUTER_PAID_ALLOWED==='true' }), state: 'configured', kind: 'cloud', engine: 'openrouter' };
    } catch { return { provider: null, state: 'invalid-configuration', kind: 'cloud', engine: 'openrouter' }; }
  }
  const kind = environment.TUTOR_PROVIDER === 'lmstudio' ? 'local' : environment.TUTOR_PROVIDER === undefined || environment.TUTOR_PROVIDER === 'openai' ? 'cloud' : null;
  try {
    if (kind === 'local') return { provider: new LMStudioProvider({ endpoint: environment.LM_STUDIO_ENDPOINT, model: environment.LM_STUDIO_MODEL, apiKey: environment.LM_STUDIO_API_KEY }), state: 'configured', kind };
    if (kind === 'cloud' && environment.OPENAI_API_KEY && environment.OPENAI_MODEL) return { provider: new OpenAIProvider({ apiKey: environment.OPENAI_API_KEY, model: environment.OPENAI_MODEL }), state: 'configured', kind };
  } catch {}
  return { provider: null, state: 'invalid-configuration', kind };
}
