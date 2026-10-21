import { EmbeddedProvider } from './embedded-provider.mjs';
import { LMStudioProvider } from './local-provider.mjs';
import { OpenAIProvider } from './provider.mjs';

export function tutorConfiguration(environment = process.env) {
  if (environment.TUTOR_ENABLED !== 'true') return { provider: null, state: 'not-configured', kind: null };
  if (environment.TUTOR_PROVIDER === 'embedded') return { provider: new EmbeddedProvider({ resourceRoot: environment.CODEPATH_MODEL_RESOURCES }), state: 'configured', kind: 'local' };
  const kind = environment.TUTOR_PROVIDER === 'lmstudio' ? 'local' : environment.TUTOR_PROVIDER === undefined || environment.TUTOR_PROVIDER === 'openai' ? 'cloud' : null;
  try {
    if (kind === 'local') return { provider: new LMStudioProvider({ endpoint: environment.LM_STUDIO_ENDPOINT, model: environment.LM_STUDIO_MODEL, apiKey: environment.LM_STUDIO_API_KEY }), state: 'configured', kind };
    if (kind === 'cloud' && environment.OPENAI_API_KEY && environment.OPENAI_MODEL) return { provider: new OpenAIProvider({ apiKey: environment.OPENAI_API_KEY, model: environment.OPENAI_MODEL }), state: 'configured', kind };
  } catch {}
  return { provider: null, state: 'invalid-configuration', kind };
}
