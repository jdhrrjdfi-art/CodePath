import { describe, expect, it } from 'vitest';
import { accountClientAddress } from './request-address.mjs';

const request = (remoteAddress, header) => ({
  socket: { remoteAddress },
  headers: header === undefined ? {} : { 'cf-connecting-ip': header },
});

describe('account client address', () => {
  it('uses a validated Cloudflare address only through an explicitly trusted loopback proxy', () => {
    expect(accountClientAddress(request('127.0.0.1','203.0.113.8'),{trustCloudflare:true})).toBe('203.0.113.8');
    expect(accountClientAddress(request('::1','2001:db8::8'),{trustCloudflare:true})).toBe('2001:db8::8');
  });

  it('ignores spoofed, forwarded and malformed values', () => {
    expect(accountClientAddress(request('127.0.0.1','203.0.113.8'))).toBe('127.0.0.1');
    expect(accountClientAddress(request('198.51.100.4','203.0.113.8'),{trustCloudflare:true})).toBe('198.51.100.4');
    expect(accountClientAddress(request('127.0.0.1','203.0.113.8, 198.51.100.4'),{trustCloudflare:true})).toBe('127.0.0.1');
    expect(accountClientAddress(request('::ffff:192.0.2.10','not-an-ip'),{trustCloudflare:true})).toBe('192.0.2.10');
  });
});
