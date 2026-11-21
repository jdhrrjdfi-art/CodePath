import { workspaceDirectory } from '../workspace-paths.mjs';
import { downloadRanges } from './download-ranges.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { lstat, mkdir, realpath, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Transform, Readable } from 'node:stream';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import candidates from '../../server/model-candidates.json' with { type: 'json' };
import pendingCandidates from '../../server/model-candidates.pending.json' with { type: 'json' };
import { verifyEmbeddedBundle } from '../../server/embedded-provider.mjs';
import approvedRuntime from '../../server/runtime-artifact.json' with { type: 'json' };

export const runtimeArtifact = approvedRuntime;
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export function modelLicenseUrl(model) {
  if (model.license === 'Apache-2.0' && /^(?:Qwen|ggml-org)\/Qwen3-/u.test(model.repository)) return 'https://huggingface.co/Qwen/Qwen3-4B/resolve/1cfa9a7208912126459214e8b04321603b3df60c/LICENSE';
  if (model.license === 'Apache-2.0' && /^ibm-granite\/granite-3\.3-/u.test(model.repository)) return 'https://www.apache.org/licenses/LICENSE-2.0.txt';
  if (model.license === 'MIT' && model.repository === 'second-state/Phi-4-mini-instruct-GGUF') return 'https://huggingface.co/microsoft/Phi-4-mini-instruct/resolve/cfbefacb99257ffa30c83adab238a50856ac3083/LICENSE';
  if (model.license === 'gemma' && /^ggml-org\/gemma-3-(?:1b|4b)-it-GGUF$/u.test(model.repository)) return 'https://raw.githubusercontent.com/google-gemma/docs/6750328ee642273bc6616d01e9cd8c5f5792ca5a/docs/resources/terms.md';
  throw new Error('Model license packaging is not configured');
}
async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
export async function downloadVerified(url, target, expected, { fetchImpl = fetch, signal = AbortSignal.timeout(1800000), onProgress = () => {} } = {}) {
  if (existsSync(target)) {
    if ((await stat(target)).size === expected.bytes && await digest(target) === expected.sha256) return;
    throw new Error('Existing artifact differs. It was not overwritten.');
  }
  const stalled = new AbortController();
  let timer = setTimeout(() => stalled.abort(new Error('Download stalled')), 60000);
  const activeSignal = AbortSignal.any([signal, stalled.signal]);
  try {
  const response = await fetchImpl(url, { signal: activeSignal });
  if (!response.ok || new URL(response.url || url).protocol !== 'https:' || !response.body) throw new Error('Artifact download failed');
  const declared = response.headers.get('content-length');
  if (declared && Number(declared) !== expected.bytes) { await response.body.cancel(); throw new Error('Unexpected artifact size'); }
  const partial = target + '.partial-' + randomUUID();
  let bytes = 0, announced = -1;
  const hash = createHash('sha256');
  const monitor = new Transform({ transform(chunk, _encoding, callback) {
    clearTimeout(timer); timer = setTimeout(() => stalled.abort(new Error('Download stalled')), 60000);
    bytes += chunk.length;
    if (bytes > expected.bytes) return callback(new Error('Artifact exceeded byte limit'));
    hash.update(chunk);
    const percent = Math.floor(bytes * 100 / expected.bytes / 10) * 10;
    if (percent > announced) { announced = percent; onProgress(percent); }
    callback(null, chunk);
  } });
  await pipeline(Readable.fromWeb(response.body), monitor, createWriteStream(partial, { flags: 'wx' }), { signal: activeSignal });
  if (bytes !== expected.bytes || hash.digest('hex') !== expected.sha256) throw new Error('Artifact integrity failed; partial file retained, never executed.');
  if (existsSync(target)) throw new Error('Target appeared during download; existing file retained.');
  await rename(partial, target);
  } finally { clearTimeout(timer); }
}
export async function resourceManifest(root, modelId) {
  const files = [];
  for (const directory of ['runtime', 'model', 'licenses']) for (const name of directory === 'model' ? ['model.gguf'] : await readdir(path.join(root, directory))) {
    const relative = directory + '/' + name, absolute = path.join(root, relative);
    const info = await lstat(absolute);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error('Invalid resource file');
    files.push({ path: relative, bytes: info.size, sha256: await digest(absolute) });
  }
  return { version: 1, backend: 'llama.cpp', modelId, files };
}
export async function prepareWindows({ output, allowDownload = false, maxModelBytes = 0, source = 'huggingface', modelId, candidate = false, signal, onProgress = percent => console.log('Model ' + percent + '%') }) {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Windows x64 developer preparation only');
  if (!['huggingface', 'modelscope'].includes(source)) throw new Error('Choose a fixed official model source');
  if(candidate && (!modelId || source !== 'huggingface')) throw new Error('Candidate requires an explicit model and pinned Hugging Face source');
  const catalog = candidate ? pendingCandidates : candidates;
  const model = catalog.find(item => item.platform === 'windows-x64' && (!modelId || item.id === modelId));
  if (!model) throw new Error('Unknown model');
  const modelLicense = modelLicenseUrl(model);
  if (!allowDownload || !Number.isSafeInteger(maxModelBytes) || model.bytes > maxModelBytes || maxModelBytes > 6000000000) throw new Error('Explicit download permission and model budget up to 6 GB required');
  let root = path.resolve(output);
  if (root === projectRoot || root.startsWith(projectRoot + path.sep) || projectRoot.startsWith(root + path.sep)) throw new Error('Resources must be outside the source project');
  await mkdir(root, { recursive: true });
  if ((await lstat(root)).isSymbolicLink()) throw new Error('Use a real resource directory, not a link');
  root = await realpath(root);
  if (root === projectRoot || root.startsWith(projectRoot + path.sep) || projectRoot.startsWith(root + path.sep)) throw new Error('Resolved resources must stay outside source');
  if (existsSync(path.join(root, 'bundle.json'))) return verifyEmbeddedBundle(root,catalog);
  const runtime = path.join(root, 'runtime'), models = path.join(root, 'model'), licenses = path.join(root, 'licenses');
  for (const directory of [runtime, models, licenses]) { await mkdir(directory, { recursive: true }); if ((await lstat(directory)).isSymbolicLink()) throw new Error('Linked resource directory refused'); }
  const archive = path.join(root, 'llama-cpu.zip');
  console.log('Downloading pinned llama.cpp CPU runtime (24 MB).');
  await downloadVerified(runtimeArtifact.url, archive, runtimeArtifact, { signal });
  const extracted = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', path.join(projectRoot, 'scripts/native/extract-runtime.ps1'), '-Archive', archive, '-Destination', runtime], { windowsHide: true, timeout: 60000, encoding: 'utf8' });
  signal?.throwIfAborted();
  if (extracted.status !== 0) throw new Error('Runtime extraction failed. Existing files retained; no executable started.');
  console.log('Downloading ' + model.filename + ' (' + model.bytes + ' bytes, within the explicit budget).');
  const modelUrl = source === 'modelscope' ? 'https://modelscope.cn/models/' + model.repository + '/resolve/master/' + model.filename : 'https://huggingface.co/' + model.repository + '/resolve/' + model.revision + '/' + model.filename + '?download=true';
  await downloadRanges(modelUrl, path.join(models, 'model.gguf'), model, { signal, chunkBytes: 2097152, concurrency: 12, onProgress });
  const licenseSources = {
    'runtime.txt': 'https://raw.githubusercontent.com/ggml-org/llama.cpp/' + runtimeArtifact.commit + '/LICENSE',
    'model.txt': modelLicense,
  };
  if(model.license==='gemma')licenseSources['model-use-policy.txt']='https://raw.githubusercontent.com/google-gemma/docs/6750328ee642273bc6616d01e9cd8c5f5792ca5a/docs/resources/prohibited-use.md';
  for (const [name, url] of Object.entries(licenseSources)) {
    const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error('Required license unavailable. Bundle not published.');
    const content = await response.text(); if (content.length < 200 || content.length > 32000) throw new Error('Invalid license resource');
    const target = path.join(licenses, name);
    if (existsSync(target) && await readFile(target, 'utf8') !== content) throw new Error('Existing license differs; retained.');
    if (!existsSync(target)) await writeFile(target, content, { flag: 'wx' });
  }
  const manifest = await resourceManifest(root, model.id);
  signal?.throwIfAborted();
  await writeFile(path.join(root, 'bundle.json'), JSON.stringify(manifest, null, 2), { flag: 'wx' });
  await writeFile(path.join(root, 'PROVENANCE.json'), JSON.stringify({ runtime: runtimeArtifact, model, preparedAt: new Date().toISOString(), liveInferenceVerified: false }, null, 2), { flag: 'wx' });
  return verifyEmbeddedBundle(root,catalog);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argument = name => process.argv[process.argv.indexOf(name) + 1];
  const modelId = process.argv.includes('--model') ? argument('--model') : 'qwen3-4b-q4km';
  const candidate=process.argv.includes('--candidate');
  const output = process.argv.includes('--out') ? argument('--out') : path.resolve(workspaceDirectory(projectRoot, 'resources'), (candidate?'candidate-windows-':'windows-') + modelId);
  try { const bundle = await prepareWindows({ output, modelId, candidate, source: process.argv.includes('--source') ? argument('--source') : 'huggingface', allowDownload: process.argv.includes('--allow-download'), maxModelBytes: Number(process.argv.includes('--max-model-bytes') ? argument('--max-model-bytes') : 0) }); console.log('Verified resource bundle: ' + bundle.root + '. This is not a native application release.'); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
