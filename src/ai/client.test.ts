import { afterEach, describe, expect, it, vi } from 'vitest';
import { tutorApi, watchTutorStatus } from './client';
afterEach(() => vi.unstubAllGlobals());
describe('AI status is a usable, identified connection, not a decorative available flag', () => {
  it('does not wait or poll again if the view cancels while receiving a loading status', async () => {
    const controller = new AbortController();
    const wait = vi.fn(async () => {});
    const load = vi.fn(async () => ({ available: false, session: null, state: 'model-loading' as const }));
    await watchTutorStatus(() => controller.abort(), controller.signal, load, wait);
    expect(load).toHaveBeenCalledOnce();
    expect(wait).not.toHaveBeenCalled();
  });
  it('does not publish a late status after cancellation', async () => {
    const controller = new AbortController();
    const observed = vi.fn();
    await watchTutorStatus(observed, controller.signal, async () => {
      controller.abort();
      return { available: false, session: null, state: 'model-loading' };
    });
    expect(observed).not.toHaveBeenCalled();
  });
  it('continues checking while an embedded model loads and stops after it becomes ready', async () => {
    const states = [
      { available: false, session: null, providerKind: 'local' as const, engine: 'embedded' as const, state: 'model-loading' as const },
      { available: true, session: 'synthetic-session', providerKind: 'local' as const, engine: 'embedded' as const, state: 'model-visible' as const },
    ];
    const observed: string[] = [];
    const load = vi.fn(async () => states.shift()!);
    const wait = vi.fn(async () => {});
    await watchTutorStatus(status => observed.push(status.state!), new AbortController().signal, load, wait);
    expect(observed).toEqual(['model-loading', 'model-visible']);
    expect(load).toHaveBeenCalledTimes(2);
    expect(wait).toHaveBeenCalledOnce();
  });
  it('rejects missing, unsafe or unidentified capabilities before enabling requests', async () => {
    for (const status of [{ available: true, session: null, providerKind: 'local' }, { available: true, session: 'valid', providerKind: 'unknown' },
      { available: true, session: 'unsafe\r\nheader', providerKind: 'local' }, { available: true, session: 'valid' }]) {
      vi.stubGlobal('fetch', vi.fn(async () => Response.json(status)));
      await expect(tutorApi.status()).rejects.toThrow(/статус/);
    }
  });
  it('accepts an honest offline state and an explicitly identified local connection', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ available: false, session: null })));
    expect((await tutorApi.status()).available).toBe(false);
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ available: true, session: 'synthetic-session', providerKind: 'local' })));
    expect((await tutorApi.status()).providerKind).toBe('local');
  });
});
