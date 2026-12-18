import { isIP } from 'node:net';

const normalizeAddress = value => {
  if (typeof value !== 'string') return '';
  const address = value.trim();
  if (!address || address.includes(',') || address.length > 64) return '';
  if (address.startsWith('::ffff:') && isIP(address.slice(7)) === 4) return address.slice(7);
  return isIP(address) ? address.toLowerCase() : '';
};

const isLoopback = address => address === '::1' || address === '127.0.0.1';

export function accountClientAddress(request, { trustCloudflare = false } = {}) {
  const remote = normalizeAddress(request?.socket?.remoteAddress);
  if (trustCloudflare && isLoopback(remote)) {
    const header = request?.headers?.['cf-connecting-ip'];
    if (!Array.isArray(header)) {
      const forwarded = normalizeAddress(header);
      if (forwarded) return forwarded;
    }
  }
  return remote || 'unknown';
}
