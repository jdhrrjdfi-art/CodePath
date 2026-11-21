import { randomUUID } from 'node:crypto';

// This probe contains no student data. Only an authenticated provider response
// can establish readiness; a saved key or a model-list entry cannot do so.
export async function verifyConnection(provider) {
  if (!provider) return;
  if (provider.kind === 'local') {
    await provider.prepare?.();
    await provider.status?.();
    if (provider.initialization) await provider.initialization;
    if (!(await provider.status?.())?.available) throw new Error('The selected model did not start; the previous connection was retained');
  }
  const nonce = randomUUID();
  const answer = await provider.respond({ intent: 'connection-check', nonce, locale: 'en' }, AbortSignal.timeout(30000));
  if (!answer || Object.keys(answer).length !== 1 || answer.nonce !== nonce) throw new Error('The selected provider did not pass its response check');
}
