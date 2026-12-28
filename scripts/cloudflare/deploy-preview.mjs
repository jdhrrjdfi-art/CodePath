import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gitVersion } from '../git-version.mjs';

const release = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));
const apiRoot = 'https://api.cloudflare.com/client/v4';
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_PAGES_API_TOKEN;
const channel = process.argv.includes('--channel');
const production = process.argv.includes('--production') || channel;
const projectName = production ? 'cpdth' : 'codepath-patch10-preview';
const branch = production ? 'main' : 'codepath-patch10-preview';
const output = path.resolve('dist');
const workerOutput = path.join(output, 'worker-build', '_worker.js');

if (!accountId || !apiToken) throw new Error('Missing Pages API configuration');

function git(args) {
  const result = spawnSync('git', args, { encoding: 'utf8', windowsHide: true });
  if (result.error || result.status !== 0) throw new Error('Cannot verify Git source before deployment');
  return result.stdout.trim();
}
const commitHash = git(['rev-parse', '--verify', 'HEAD']);
const sourceVersion = gitVersion();
if (!sourceVersion.tagged || sourceVersion.commit !== commitHash) throw new Error('Fetch the version tag for this commit before publishing.');
function verifySource() {
  if (git(['rev-parse', '--verify', 'HEAD']) !== commitHash || git(['status', '--porcelain', '--untracked-files=no'])) {
    throw new Error('Commit the reviewed source changes before deployment');
  }
}
verifySource();
// Build here so a stale dist cannot silently replace the current application.
const npmCli = process.env.npm_execpath || path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
const build = spawnSync(process.execPath, [npmCli, 'run', 'build'], { stdio: 'inherit', windowsHide: true });
if (build.error || build.status !== 0) throw new Error('Production build failed; nothing was deployed');
verifySource();

await mkdir(path.dirname(workerOutput), { recursive: true });
const rolldownCli = path.resolve('node_modules/rolldown/bin/cli.mjs');
const workerBuild = spawnSync(process.execPath, [
  rolldownCli,
  'workers/pages-entry.mjs',
  '--platform', 'browser',
  '--format', 'esm',
  '--external', 'node:crypto',
  '--file', workerOutput,
], { encoding: 'utf8', windowsHide: true });
if (workerBuild.error || workerBuild.status !== 0) {
  throw new Error(`Pages Worker bundle failed: ${(workerBuild.stderr || workerBuild.error?.message || 'unknown error').trim()}`);
}

async function api(url, { method = 'GET', headers = {}, body, authToken = apiToken } = {}) {
  const response = await fetch(`${apiRoot}${url}`, {
    method,
    headers: { Authorization: `Bearer ${authToken}`, ...headers },
    body,
  });
  const result = await response.json();
  if (!response.ok || !result.success) {
    const reason = result.errors?.map(({ code, message }) => `${code}: ${message}`).join('; ');
    throw new Error(`Cloudflare API ${response.status}: ${reason || 'request failed'}`);
  }
  return result.result;
}

async function collectFiles(directory, relative = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (!relative && ((entry.isDirectory() && entry.name === 'worker-build') || (entry.isFile() && ['_worker.js', '_headers', '_redirects', '_routes.json'].includes(entry.name)))) continue;
    const rel = path.posix.join(relative, entry.name);
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectFiles(absolute, rel));
    else if (entry.isFile()) files.push({ path: rel, bytes: await readFile(absolute) });
  }
  return files;
}

function contentType(filePath) {
  return ({
    '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.map': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
    '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.ico': 'image/x-icon',
  })[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

const files = await collectFiles(output);
if (!files.some(({ path: filePath }) => filePath === 'index.html')) throw new Error('dist/index.html is missing');
let worker = await readFile(workerOutput).then(bytes => ({ bytes })).catch(() => null);
if (!worker) throw new Error('dist/_worker.js is missing; build the Pages Worker before deployment');
if (files.length > 1000) throw new Error('Preview exceeds the configured 1000-file safety limit');
let manifest = Object.fromEntries(files.map((file) => [
  `/${file.path}`,
  createHash('md5').update(file.bytes).digest('hex'),
]));

const project = await api(`/accounts/${accountId}/pages/projects/${projectName}`);
if (production && project.production_branch !== branch) throw new Error('Production branch differs from the verified target');
const previousDeploymentId = project.canonical_deployment?.id ?? null;
let upload = files.map(file => ({...file,key:manifest['/'+file.path]}));
if (channel) {
  if (previousDeploymentId !== process.env.CP_PREVIOUS_DEPLOYMENT) throw Error('Production changed since verification');
  const {releaseBundle,baseId} = await import('./release-bundle.mjs');
  const base = await api(`/accounts/${accountId}/pages/projects/${projectName}/deployments/${baseId}`);
  const invitations = JSON.parse(process.env.CP_INVITATIONS || '{}');
  const version = JSON.parse(await readFile(path.join(output,'version.json'),'utf8'));
  if (version.commit !== commitHash || version.version !== sourceVersion.version) throw Error('Incorrect candidate');
  const release = await releaseBundle(base, manifest, files, invitations, contentType);
  manifest = release.manifest;
  upload = release.upload;
  worker = {bytes:release.bytes};
  await writeFile(workerOutput,worker.bytes);
  console.log('Unchanged public files',Object.keys(base.files).length,'beta files',upload.length,'worker',worker.bytes.length);
}
const uploadToken = await api(`/accounts/${accountId}/pages/projects/${projectName}/upload-token`);
const missing = await api('/pages/assets/check-missing', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  authToken: uploadToken.jwt,
  body: JSON.stringify({ hashes: Object.values(manifest) }),
});
const missingSet = new Set(missing);
const jwtHeaders = { Authorization: `Bearer ${uploadToken.jwt}`, 'Content-Type': 'application/json' };
const pending = upload.filter(file => missingSet.has(file.key));
if ([...missingSet].some(key => !pending.some(file => file.key === key))) {
  throw Error('Public assets unavailable. Refusing to publish.');
}

for (let offset = 0; offset < pending.length; offset += 8) {
  const batch = pending.slice(offset, offset + 8).map((file) => ({
    base64: true,
    key: file.key,
    metadata: { contentType: contentType(file.path) },
    value: file.bytes.toString('base64'),
  }));
  const response = await fetch(`${apiRoot}/pages/assets/upload`, {
    method: 'POST', headers: jwtHeaders, body: JSON.stringify(batch),
  });
  const result = await response.json();
  if (!response.ok || !result.success) throw new Error(`Asset upload failed (HTTP ${response.status})`);
}

await api('/pages/assets/upsert-hashes', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  authToken: uploadToken.jwt,
  body: JSON.stringify({ hashes: Object.values(manifest) }),
});

const form = new FormData();
verifySource();
form.set('branch', branch);
form.set('commit_hash', commitHash);
form.set('commit_dirty', 'false');
form.set('commit_message', channel ? `CodePath 0.8.5 public + ${sourceVersion.version} private beta` :
  `CodePath ${sourceVersion.version} ${release.releaseLabel} ${production ? 'production' : 'preview'}`);
form.set('manifest', JSON.stringify(manifest));
form.set('pages_build_output_dir', 'dist');
form.set('_worker.js', new Blob([worker.bytes], { type: 'application/javascript+module' }), '_worker.js');
for (const name of ['_headers', '_redirects', '_routes.json']) {
  const bytes = await readFile(path.join(output, name)).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (bytes) form.set(name, new Blob([bytes]), name);
}
if (channel) {
  verifySource();
  const live = await api(`/accounts/${accountId}/pages/projects/${projectName}`);
  if (live.canonical_deployment.id !== previousDeploymentId) throw Error('Production changed before upload');
}
const deployment = await api(`/accounts/${accountId}/pages/projects/${projectName}/deployments`, {
  method: 'POST', body: form,
});
await writeFile(path.join(output, 'deployment-receipt.json'), JSON.stringify({ project: projectName, commit: commitHash, deploymentId: deployment.id, previousDeploymentId }, null, 2) + '\n');

console.log(JSON.stringify({
  project: projectName,
  branch,
  environment: deployment.environment,
  url: deployment.url,
  id: deployment.id,
  commit: commitHash,
  previousDeploymentId,
  files: files.length,
  status: deployment.latest_stage?.status,
}));
