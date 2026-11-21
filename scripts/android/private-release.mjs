import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { readFile } from 'node:fs/promises';

export async function publishPrivateRelease({ repo, tag, apk, manifestPath, version }) {
  const owner = repo.split('/')[0];
  const credential = spawnSync('git', ['credential', 'fill'], {
    input: 'protocol=https\nhost=github.com\nusername=' + owner + '\n\n',
    encoding: 'utf8', windowsHide: true, timeout: 8000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'Never' },
  });
  const token = credential.status === 0 && credential.stdout.match(/^password=(.+)$/m)?.[1]?.trim();
  if (!token) throw new Error('An authorized GitHub account is required to publish.');
  async function request(host, pathname, { method = 'GET', body, contentType = 'application/json', timeout = 20000 } = {}) {
    const response = await fetch('https://' + host + pathname, {
      method, body, redirect: 'error', signal: AbortSignal.timeout(timeout),
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': contentType },
    });
    if (!response.ok) throw new Error('GitHub returned HTTP ' + response.status + ' for ' + method + ' ' + pathname);
    return response.json();
  }
  const root = '/repos/' + repo;
  const user = await request('api.github.com', '/user');
  if (user.login?.toLowerCase() !== owner.toLowerCase()) throw new Error('Cached GitHub identity does not match the release owner.');
  const target = await request('api.github.com', root);
  if (target.private !== true || target.full_name?.toLowerCase() !== repo.toLowerCase()) throw new Error('The release destination must be private.');
  const releases = await request('api.github.com', root + '/releases?per_page=1');
  if (releases.some(entry => !/^android-\d+$/.test(entry.tag_name) || Number(entry.tag_name.slice(8)) >= Number(tag.slice(8)))) {
    throw new Error('The destination already contains a newer or unrelated release.');
  }
  const draft = await request('api.github.com', root + '/releases', {
    method: 'POST', body: JSON.stringify({ tag_name: tag, name: version, body: 'CodePath Android ' + version, draft: true, prerelease: false }),
  });
  if (!Number.isSafeInteger(draft.id) || !draft.draft) throw new Error('GitHub did not create a release draft.');
  const uploads = root + '/releases/' + draft.id + '/assets?name=';
  for (const [file, contentType] of [[apk, 'application/vnd.android.package-archive'], [manifestPath, 'application/json']]) {
    const body = await readFile(file);
    const name = path.basename(file);
    const asset = await request('uploads.github.com', uploads + encodeURIComponent(name), {
      method: 'POST', body, contentType, timeout: 240000,
    });
    if (asset.name !== name || asset.state !== 'uploaded' || asset.size !== body.length) throw new Error('GitHub returned an incomplete release asset.');
  }
  const published = await request('api.github.com', root + '/releases/' + draft.id, {
    method: 'PATCH', body: JSON.stringify({ draft: false, make_latest: 'true' }),
  });
  if (published.draft || published.tag_name !== tag) throw new Error('GitHub did not activate the requested release.');
  return published.html_url;
}
