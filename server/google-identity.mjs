import { createPublicKey, verify } from 'node:crypto';
import {normalizedEmail} from './email-codes.mjs';

// Identity comes only from a verified Google subject, never a browser-supplied name.
export function googleIdentityVerifier({ clientId, fetchImpl = fetch, now = () => Date.now() }) {
  let keys = new Map();
  let expires = 0;
  let pending;
  const load = async () => {
    if (!pending) pending = (async () => {
      const response = await fetchImpl('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(10000), redirect: 'error' });
      if (!response.ok) throw new Error('Google verification unavailable');
      const data = await response.json();
      if (!Array.isArray(data.keys) || data.keys.length > 20) throw new Error('Invalid Google keys');
      const next = new Map();
      for (const key of data.keys) if (key.kty === 'RSA' && key.alg === 'RS256' && key.use === 'sig' && typeof key.kid === 'string') next.set(key.kid, createPublicKey({ key, format: 'jwk' }));
      if (!next.size) throw new Error('Missing Google signing keys');
      keys = next;
      const seconds = Number(/max-age=(\d+)/.exec(response.headers.get('cache-control') ?? '')?.[1] ?? 300);
      expires = now() + Math.min(21600, Math.max(60, seconds)) * 1000;
    })().finally(() => { pending = undefined; });
    await pending;
  };
  return async (credential, nonce) => {
    if (typeof credential !== 'string' || credential.length > 16000 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(credential)) throw new Error('Invalid Google credential');
    const [headerPart, payloadPart, signature] = credential.split('.');
    const header = JSON.parse(Buffer.from(headerPart, 'base64url').toString());
    const claims = JSON.parse(Buffer.from(payloadPart, 'base64url').toString());
    if (header?.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length > 200) throw new Error('Invalid Google signature');
    if (!keys.size || now() >= expires) await load();
    const key = keys.get(header.kid);
    if (!key || !verify('RSA-SHA256', Buffer.from(headerPart + '.' + payloadPart), key, Buffer.from(signature, 'base64url'))) throw new Error('Invalid Google signature');
    const seconds = Math.floor(now() / 1000);
    if (!['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss) || claims.aud !== clientId ||
      (claims.azp !== undefined && claims.azp !== clientId) || !Number.isInteger(claims.exp) || claims.exp <= seconds ||
      !Number.isInteger(claims.iat) || claims.iat > seconds + 60 || claims.iat < seconds - 7200 ||
      claims.nonce !== nonce || typeof nonce !== 'string' || nonce.length < 32 ||
      typeof claims.sub !== 'string' || !/^[A-Za-z0-9_-]{1,255}$/.test(claims.sub) || claims.email_verified !== true) throw new Error('Invalid Google identity');
    let email;
    if(typeof claims.email==='string'){try{email=normalizedEmail(claims.email);}catch{}}
    const domain=email?.split('@')[1];
    const authoritativeEmail=Boolean(email&&(domain==='gmail.com'||domain==='googlemail.com'||typeof claims.hd==='string'&&claims.hd===domain));
    return { subject: claims.sub,...(email?{email,authoritativeEmail}:{}) };
  };
}
