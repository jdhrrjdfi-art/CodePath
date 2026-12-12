import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { apiSecurityHeaders, jsonSecurityHeaders } from './http-security.mjs';

describe('security headers', () => {
  it('keeps API responses private and non-renderable', () => {
    expect(jsonSecurityHeaders()).toMatchObject({
      'Cache-Control':'no-store',
      'Content-Type':'application/json; charset=utf-8',
      'Cross-Origin-Resource-Policy':'same-origin',
      'Referrer-Policy':'no-referrer',
      'X-Content-Type-Options':'nosniff',
      'X-Frame-Options':'DENY',
    });
    expect(apiSecurityHeaders['Content-Security-Policy']).toContain("default-src 'none'");
  });

  it('ships a restrictive browser policy with the static site', async () => {
    const headers=await readFile(new URL('../public/_headers',import.meta.url),'utf8');
    const csp=headers.match(/^\s*Content-Security-Policy:\s*(.+)$/m)?.[1]??'';
    expect(headers).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self' https://github.com");
    expect(headers).toContain('Permissions-Policy: camera=(), microphone=(), geolocation=()');
    expect(headers).toContain('Cross-Origin-Opener-Policy: same-origin-allow-popups');
  });
});
