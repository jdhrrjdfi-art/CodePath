import type { TutorStatus } from './contracts';

export function tutorClientTimeoutMs(engine?: TutorStatus['engine']) {
  return engine === 'embedded' ? 125000 : engine === 'cloudflare' || engine === 'openrouter' ? 65000 : 25000;
}
