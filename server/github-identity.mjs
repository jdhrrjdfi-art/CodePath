import { createHash } from 'node:crypto';

export const githubAppConfig = (env = process.env) => {
  const clientId = env.CODEPATH_GITHUB_CLIENT_ID?.trim();
  const clientSecret = env.CODEPATH_GITHUB_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
};

const callback = origin => origin + '/api/accounts/github/callback';

export function githubAuthorization({ clientId }, origin, state, verifier) {
  const url = new URL('https://github.com/login/oauth/authorize');
  url.search = new URLSearchParams({
    client_id: clientId, redirect_uri: callback(origin), state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  });
  return url.href;
}

export async function githubSubject({ clientId, clientSecret }, origin, code, verifier, fetchImpl = fetch) {
  const token = await fetchImpl('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code,
      redirect_uri: callback(origin), code_verifier: verifier }),
    redirect: 'error', signal: AbortSignal.timeout(8000),
  });
  if (!token.ok) throw new Error('GitHub token exchange failed');
  const { access_token: accessToken, token_type: tokenType } = await token.json();
  if (tokenType?.toLowerCase() !== 'bearer' || !/^[A-Za-z0-9_]{20,200}$/.test(accessToken ?? '')) throw new Error('Invalid GitHub token');
  const response = await fetchImpl('https://api.github.com/user', {
    headers: { Authorization: 'Bearer ' + accessToken, Accept: 'application/vnd.github+json', 'User-Agent': 'CodePath' },
    redirect: 'error', signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('GitHub identity unavailable');
  const { id } = await response.json();
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('Invalid GitHub identity');
  return 'github:' + id;
}
