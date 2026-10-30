import { expect, it, vi } from 'vitest';
import { verifyConnection } from './connection-check.mjs';
import { AiSetup } from './ai-setup.mjs';
import { providerSpecification } from './provider-contract.mjs';

it('requires an actual matching model response, not a configured status', async () => {
  const provider = { kind: 'cloud', respond: vi.fn(async context => ({ nonce: context.nonce })) };
  await verifyConnection(provider);
  expect(provider.respond).toHaveBeenCalledOnce();
  const [context, signal] = provider.respond.mock.calls[0];
  expect(Object.keys(context).sort()).toEqual(['intent', 'locale', 'nonce']);
  expect(signal).toBeInstanceOf(AbortSignal);
  expect(providerSpecification(context).schema.properties.nonce.enum).toEqual([context.nonce]);
  await expect(verifyConnection({ kind: 'cloud', respond: async () => ({ nonce: 'stale' }) })).rejects.toThrow();
});

it('retains the active provider when cloud credentials fail', async () => {
  const old = { kind: 'local', engine: 'lmstudio', dispose: vi.fn() };
  const next = { kind: 'cloud', engine: 'openai', respond: async () => { throw new Error('Rejected'); }, dispose: vi.fn() };
  const manager = new AiSetup({ provider: old, configure: () => ({ provider: next }) });
  await expect(manager.select({ mode: 'api', provider: 'openai', apiKey: 'placeholder', model: 'test', paidAllowed: true }, false)).rejects.toThrow('Rejected');
  expect(manager.current).toBe(old);
  expect(old.dispose).not.toHaveBeenCalled();
  expect(next.dispose).toHaveBeenCalledOnce();
  expect(manager.switching).toBe(false);
});

it('awaits embedded startup and leaves the old model usable on failure', async () => {
  const old = { kind: 'local', engine: 'lmstudio', dispose: vi.fn() };
  const next = { kind: 'local', initialization: Promise.resolve(), status: async () => ({ available: false }), dispose: vi.fn() };
  const manager = new AiSetup({ provider: old, embeddedFactory: () => next });
  manager.paths.set('qwen3-06b-q8', 'synthetic-resource');
  await expect(manager.select({ mode: 'local', modelId: 'qwen3-06b-q8' }, false)).rejects.toThrow('did not start');
  expect(manager.current).toBe(old);
  expect(old.dispose).not.toHaveBeenCalled();
  expect(next.dispose).toHaveBeenCalledOnce();
});

it('never labels an untested environment API key as an available connection', async () => {
  const manager = new AiSetup({ provider: { kind: 'cloud', engine: 'openai' } });
  expect(await manager.status()).toMatchObject({ available: false, state: 'configured' });
});
