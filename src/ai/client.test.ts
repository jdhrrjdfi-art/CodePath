import { afterEach, describe, expect, it, vi } from 'vitest';
import { tutorApi } from './client';
afterEach(() => vi.unstubAllGlobals());
describe('AI status is a usable, identified connection, not a decorative available flag', () => {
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
