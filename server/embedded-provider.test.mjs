import { afterEach, expect, it } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { EmbeddedProvider, verifyEmbeddedBundle } from './embedded-provider.mjs';
import { tutorConfiguration } from './configuration.mjs';
import candidates from './model-candidates.json' with { type: 'json' };
const folders = [], providers = [];
afterEach(async () => { providers.splice(0).forEach(provider => provider.dispose()); for (const folder of folders.splice(0)) { if (!path.resolve(folder).startsWith(path.join(tmpdir(), 'codepath-embedded-fixture-'))) throw new Error('Unexpected cleanup target'); await rm(folder, { recursive: true, force: true }); } });
async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'codepath-embedded-fixture-')); folders.push(root);
  const files = [];
  for (const name of ['runtime/llama-server.exe', 'model/model.gguf', 'licenses/model.txt', 'licenses/runtime.txt']) {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    const content = Buffer.from('Synthetic integrity fixture. Never executed as a model or binary. ' + name);
    await writeFile(path.join(root, name), content);
    files.push({ path: name, bytes: content.length, sha256: createHash('sha256').update(content).digest('hex') });
  }
  const manifest = { version: 1, backend: 'llama.cpp', modelId: 'controlled-candidate', files };
  await writeFile(path.join(root, 'bundle.json'), JSON.stringify(manifest));
  const model = files.find(file => file.path === 'model/model.gguf');
  const catalog = [{ id: 'controlled-candidate', platform: 'windows-x64', bytes: model.bytes, sha256: model.sha256 }];
  return { root, manifest, catalog, runtimeFiles: files.filter(file => file.path.startsWith('runtime/')) };
}
it('pins official model metadata without including or downloading model weights', () => {
  expect(candidates.filter(candidate => candidate.platform === 'windows-x64')).toHaveLength(4);
  expect(candidates.filter(candidate => candidate.platform === 'android-arm64')).toHaveLength(1);
  for (const candidate of candidates) { expect(candidate.sha256).toMatch(/^[a-f0-9]{64}$/); expect(candidate.revision).toMatch(/^[a-f0-9]{40}$/); expect(candidate.bytes).toBeGreaterThan(0); expect(candidate.bytes).toBeLessThan(3000000000); expect(candidate.status).toBe('candidate-not-benchmarked'); }
});
it('verifies all artifacts, approved model identity and licensing; refuses mutation, traversal and unlisted DLLs', async () => {
  const { root, manifest, catalog, runtimeFiles } = await fixture();
  expect((await verifyEmbeddedBundle(root, catalog, runtimeFiles)).modelId).toBe('controlled-candidate');
  await expect(verifyEmbeddedBundle(root)).rejects.toThrow();
  await writeFile(path.join(root, 'runtime', 'injected.dll'), 'unlisted');
  await expect(verifyEmbeddedBundle(root, catalog, runtimeFiles)).rejects.toThrow('Unlisted');
  await rm(path.join(root, 'runtime', 'injected.dll'));
  const invalid = { ...manifest, files: manifest.files.map((file, index) => index === 0 ? { ...file, path: '../llama-server.exe' } : file) };
  await writeFile(path.join(root, 'bundle.json'), JSON.stringify(invalid)); await expect(verifyEmbeddedBundle(root, catalog, runtimeFiles)).rejects.toThrow();
  await writeFile(path.join(root, 'bundle.json'), JSON.stringify(manifest)); await writeFile(path.join(root, 'model', 'model.gguf'), 'mutated');
  await expect(verifyEmbeddedBundle(root, catalog, runtimeFiles)).rejects.toThrow();
});
it('rejects a forged manifest even when its executable hash matches an attacker replacement', async () => {
  const { root, manifest, catalog, runtimeFiles } = await fixture();
  const bytes = Buffer.from('Replaced synthetic executable, never executed.');
  await writeFile(path.join(root, 'runtime/llama-server.exe'), bytes);
  const forged = { ...manifest, files: manifest.files.map(file => file.path === 'runtime/llama-server.exe' ? { ...file, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') } : file) };
  await writeFile(path.join(root, 'bundle.json'), JSON.stringify(forged));
  await expect(verifyEmbeddedBundle(root, catalog, runtimeFiles)).rejects.toThrow('Unapproved runtime artifact');
});
it('launches only an owned fixed executable with no shell, no inherited secrets, loopback, offline and private auth; disposes only its child', async () => {
  let invocation, fetches = 0;
  const child = new EventEmitter(); child.kill = () => { child.killed = true; };
  const provider = new EmbeddedProvider({ resourceRoot: 'controlled-resource', platform: 'win32', architecture: 'x64',
    verifyBundle: async () => ({ executable: 'C:/controlled/runtime/llama-server.exe', model: 'C:/controlled/model/model.gguf' }),
    spawnProcess: (executable, args, options) => { invocation = { executable, args, options }; return child; },
    fetchImpl: async (_url, options) => { fetches++; expect(options.headers.Authorization).toMatch(/^Bearer /); return new Response(JSON.stringify({ data: [{ id: 'codepath-embedded' }] }), { headers: { 'Content-Type': 'application/json' } }); },
  }); providers.push(provider);
  expect((await provider.status()).available).toBe(false); await provider.initialization;
  expect((await provider.status())).toMatchObject({ available: true, engine: 'embedded' });
  expect(invocation.args).toContain('--no-repack');
  expect(invocation.args[invocation.args.indexOf('--batch-size') + 1]).toBe('256');
  expect(invocation.args[invocation.args.indexOf('--ubatch-size') + 1]).toBe('64');
  expect(invocation.options.shell).toBe(false); expect(invocation.options.windowsHide).toBe(true); expect(invocation.options.stdio).toBe('ignore');
  expect(Object.keys(invocation.options.env).sort()).toEqual(['LLAMA_API_KEY', 'PATH', 'SystemRoot', 'WINDIR']);
  expect(invocation.args).toContain('--offline'); expect(invocation.args).toContain('127.0.0.1'); expect(invocation.args).not.toContain('--api-key'); expect(invocation.args).not.toContain('-hf');
  expect(fetches).toBe(1); provider.dispose(); expect(child.killed).toBe(true); expect((await provider.status()).available).toBe(false);
});
it('uses only the verified Vulkan profile, explicit device and GPU offload while preserving private process boundaries', async () => {
  let invocation;
  const child = new EventEmitter(); child.kill = () => {};
  const provider = new EmbeddedProvider({ resourceRoot: 'controlled-vulkan', platform: 'win32', architecture: 'x64',
    verifyBundle: async () => ({ executable: 'C:/controlled/llama-server.exe', model: 'C:/controlled/model.gguf', computeBackend: 'vulkan' }),
    spawnProcess: (executable, args, options) => { invocation = { executable, args, options }; return child; },
    fetchImpl: async () => new Response(JSON.stringify({ data: [{ id: 'codepath-embedded' }] }), { headers: { 'Content-Type': 'application/json' } }),
  }); providers.push(provider); await provider.status(); await provider.initialization;
  expect((await provider.status()).computeBackend).toBe('vulkan');
  expect(invocation.args[invocation.args.indexOf('--n-gpu-layers') + 1]).toBe('99');
  expect(invocation.args[invocation.args.indexOf('--device') + 1]).toBe('Vulkan0');
  expect(invocation.options.shell).toBe(false); expect(invocation.options.env).not.toHaveProperty('OPENAI_API_KEY');
  expect(invocation.args).toContain('--offline'); expect(invocation.args).toContain('--no-agent');
});
it('fails closed for missing bundles, unsupported devices, invalid hashes and engine exits, without cloud fallback', async () => {
  const missing = new EmbeddedProvider({ platform: 'win32', architecture: 'x64' }); providers.push(missing); await missing.status(); await missing.initialization;
  expect((await missing.status()).state).toBe('bundle-missing');
  const android = new EmbeddedProvider({ resourceRoot: 'unused', platform: 'android' }); providers.push(android); await android.status(); await android.initialization;
  expect((await android.status()).state).toBe('platform-unsupported');
  await expect(android.respond({}, new AbortController().signal)).rejects.toThrow();
  const broken = new EmbeddedProvider({ resourceRoot: 'unused', platform: 'win32', architecture: 'x64', verifyBundle: async () => { throw new Error('Integrity'); } }); providers.push(broken); await broken.status(); await broken.initialization;
  expect((await broken.status()).state).toBe('bundle-invalid');
  const config = tutorConfiguration({ TUTOR_ENABLED: 'true', TUTOR_PROVIDER: 'embedded' }); providers.push(config.provider);
  expect(config.kind).toBe('local'); expect(config.provider).toBeInstanceOf(EmbeddedProvider);
  expect(tutorConfiguration({ TUTOR_ENABLED: 'false', TUTOR_PROVIDER: 'embedded' }).provider).toBeNull();
});
