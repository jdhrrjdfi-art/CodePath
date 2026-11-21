import { afterEach, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createZip } from '../scripts/snapshots/zip.mjs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { downloadRanges } from '../scripts/native/download-ranges.mjs';
import { downloadVerified, modelLicenseUrl, prepareWindows, resourceManifest, runtimeArtifact } from '../scripts/native/prepare-windows.mjs';
it('uses a license from the selected model family and refuses unsupported licenses',()=>{
 expect(modelLicenseUrl({license:'Apache-2.0',repository:'Qwen/Qwen3-8B-GGUF'})).toContain('Qwen3-4B');
 expect(modelLicenseUrl({license:'Apache-2.0',repository:'ibm-granite/granite-3.3-2b-instruct-GGUF'})).toContain('apache.org');
 expect(modelLicenseUrl({license:'MIT',repository:'second-state/Phi-4-mini-instruct-GGUF'})).toContain('microsoft/Phi-4-mini-instruct');
 expect(modelLicenseUrl({license:'gemma',repository:'ggml-org/gemma-3-1b-it-GGUF'})).toContain('google-gemma/docs/6750328');
 expect(()=>modelLicenseUrl({license:'unknown',repository:'unknown'})).toThrow('license packaging');
});
const folders = [];
afterEach(async () => {
  for (const folder of folders.splice(0)) {
    if (!path.resolve(folder).startsWith(path.join(tmpdir(), 'codepath-download-test-'))) throw new Error('Unexpected cleanup target');
    await rm(folder, { recursive: true, force: true });
  }
});
async function fixture() { const folder = await mkdtemp(path.join(tmpdir(), 'codepath-download-test-')); folders.push(folder); return folder; }
const data = Buffer.from('Controlled artifact, not a binary or model.');
const expected = { bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') };
it('publishes only the completed model, not resumable state or retained failed transfers', async () => {
  const folder = await fixture();
  for (const directory of ['runtime', 'model', 'licenses']) await mkdir(path.join(folder, directory));
  for (const name of ['runtime/llama-server.exe', 'model/model.gguf', 'licenses/model.txt', 'licenses/runtime.txt', 'model/model.gguf.download.json', 'model/model.gguf.partial-old', 'model/model.gguf.lock']) await writeFile(path.join(folder, name), data);
  const manifest = await resourceManifest(folder, 'synthetic-model');
  expect(manifest.modelId).toBe('synthetic-model');
  expect(manifest.files.map(file => file.path).sort()).toEqual(['licenses/model.txt', 'licenses/runtime.txt', 'model/model.gguf', 'runtime/llama-server.exe']);
  expect(manifest.files.every(file => file.bytes === expected.bytes && file.sha256 === expected.sha256)).toBe(true);
  expect(await readFile(path.join(folder, 'model/model.gguf.partial-old'))).toEqual(data);
});
it('requires explicit download permission and the model byte budget before doing any preparation', async () => {
  const output = await fixture();
  await expect(prepareWindows({ output })).rejects.toThrow();
  await expect(prepareWindows({ output, allowDownload: true, maxModelBytes: 100 })).rejects.toThrow();
  expect(await readdir(output)).toEqual([]); expect(runtimeArtifact.sha256).toMatch(/^[a-f0-9]{64}$/);
});
it('keeps unverified candidates separate and requires an explicit pinned source and budget',async()=>{
 const output=await fixture();
 await expect(prepareWindows({output,modelId:'phi4-mini-q4km',allowDownload:true,maxModelBytes:3000000000})).rejects.toThrow();
 await expect(prepareWindows({output,candidate:true,modelId:'phi4-mini-q4km',source:'modelscope',allowDownload:true,maxModelBytes:3000000000})).rejects.toThrow();
 await expect(prepareWindows({output,candidate:true,modelId:'phi4-mini-q4km'})).rejects.toThrow();
 expect(await readdir(output)).toEqual([]);
});
it('streams a byte/hash-verified artifact, and reuses it without another download', async () => {
  const folder = await fixture(), target = path.join(folder, 'artifact'); let calls = 0;
  const options = { fetchImpl: async () => { calls++; return new Response(data, { headers: { 'Content-Length': String(data.length) } }); } };
  await downloadVerified('https://example.test/artifact', target, expected, options);
  expect(await readFile(target)).toEqual(data);
  await downloadVerified('https://example.test/artifact', target, expected, options); expect(calls).toBe(1);
});
it('retains existing files, refuses over-budget content and never publishes mismatching or canceled partial files', async () => {
  const folder = await fixture(), target = path.join(folder, 'artifact');
  await writeFile(target, 'keep');
  await expect(downloadVerified('https://example.test/artifact', target, expected)).rejects.toThrow('Existing'); expect(await readFile(target, 'utf8')).toBe('keep');
  const invalid = path.join(folder, 'invalid');
  await expect(downloadVerified('https://example.test/artifact', invalid, { ...expected, sha256: '0'.repeat(64) }, { fetchImpl: async () => new Response(data) })).rejects.toThrow('integrity');
  expect((await readdir(folder)).some(name => name.startsWith('invalid.partial-'))).toBe(true); expect(await readdir(folder)).not.toContain('invalid');
  await expect(downloadVerified('https://example.test/artifact', path.join(folder, 'large'), { ...expected, bytes: 1 }, { fetchImpl: async () => new Response(data) })).rejects.toThrow('byte limit');
  await expect(downloadVerified('https://example.test/artifact', path.join(folder, 'stopped'), expected, { signal: AbortSignal.abort(), fetchImpl: async () => new Response(data) })).rejects.toThrow();
  expect(await readdir(folder)).not.toContain('stopped');
});

it('assembles bounded parallel ranges only after matching offsets, total size and final SHA, refusing invalid server ranges', async () => {
  const folder = await fixture(), target = path.join(folder, 'ranges'); const requested = [];
  const fetchImpl = async (_url, init) => {
    const match = init.headers.Range.match(/^bytes=(\d+)-(\d+)$/), start = Number(match[1]), end = Number(match[2]);
    requested.push([start, end]);
    return new Response(data.subarray(start, end + 1), { status: 206, headers: { 'Content-Range': 'bytes ' + start + '-' + end + '/' + data.length } });
  };
  await downloadRanges('https://example.test/model', target, expected, { fetchImpl, chunkBytes: 8, concurrency: 2 });
  expect(await readFile(target)).toEqual(data); expect(requested.length).toBe(Math.ceil(data.length / 8));
  await expect(downloadRanges('https://example.test/model', path.join(folder, 'bad-ranges'), expected, { fetchImpl: async () => new Response(data), chunkBytes: 8 })).rejects.toThrow('bounded byte range');
  expect(await readdir(folder)).not.toContain('bad-ranges');
});

it.skipIf(process.platform !== 'win32')('extracts only verified archive members with stock Windows PowerShell and refuses injected dependencies without overwriting', async () => {
  const folder = await fixture(), runtime = path.join(folder, 'runtime'), archive = path.join(folder, 'runtime.zip');
  await mkdir(runtime);
  const members = new Map([['project_snapshot/nested/llama-server.exe', Buffer.from('Synthetic executable, never run')], ['project_snapshot/nested/ggml.dll', Buffer.from('Synthetic DLL, never loaded')]]);
  await writeFile(archive, createZip(members, new Date('2026-10-20T00:00:00Z')));
  const dependencies = path.join(folder, 'dependencies.zip');
  const dependencyBytes = createZip(new Map([['project_snapshot/cudart.dll', Buffer.from('Synthetic dependency, never loaded')]]), new Date('2026-10-20T00:00:00Z'));
  await writeFile(dependencies, dependencyBytes);
  const script = fileURLToPath(new URL('../scripts/native/extract-runtime.ps1', import.meta.url));
  const extract = () => spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', script, '-Archive', archive, '-DependenciesArchive', dependencies, '-Destination', runtime], { windowsHide: true, timeout: 15000, encoding: 'utf8' });
  expect(extract().status).toBe(0); expect(extract().status).toBe(0);
  expect(await readFile(path.join(runtime, 'llama-server.exe'), 'utf8')).toBe('Synthetic executable, never run');
  expect(await readFile(path.join(runtime, 'cudart.dll'), 'utf8')).toBe('Synthetic dependency, never loaded');
  await writeFile(dependencies, createZip(new Map([['project_snapshot/ggml.dll', Buffer.from('Conflicting dependency, never loaded')]]), new Date('2026-10-20T00:00:00Z')));
  expect(extract().status).not.toBe(0);
  expect(await readFile(path.join(runtime, 'ggml.dll'), 'utf8')).toBe('Synthetic DLL, never loaded');
  await writeFile(dependencies, dependencyBytes);
  await writeFile(path.join(runtime, 'injected.dll'), 'retain');
  expect(extract().status).not.toBe(0);
  expect(await readFile(path.join(runtime, 'injected.dll'), 'utf8')).toBe('retain');
}, 20000);

it('resumes only hash-matching checkpoint blocks and never trusts edited partial contents or a live process lock', async () => {
  const folder = await fixture(), target = path.join(folder, 'resume');
  const fetchImpl = async (_url, init) => {
    const match = init.headers.Range.match(/^bytes=(\d+)-(\d+)$/), start = Number(match[1]), end = Number(match[2]);
    if (start === 8) return new Response('', { status: 404 });
    return new Response(data.subarray(start, end + 1), { status: 206, headers: { 'Content-Range': 'bytes ' + start + '-' + end + '/' + data.length } });
  };
  await expect(downloadRanges('https://example.test/model', target, expected, { fetchImpl, chunkBytes: 8, concurrency: 1 })).rejects.toThrow();
  const state = JSON.parse(await readFile(target + '.download.json', 'utf8')); expect(state.completed).toHaveLength(1);
  const damaged = path.join(folder, 'damaged');
  const original = await readFile(target + '.partial'); original[0] ^= 1;
  await writeFile(damaged + '.partial', original); await writeFile(damaged + '.download.json', JSON.stringify(state));
  const requested = [];
  const complete = async (_url, init) => {
    const match = init.headers.Range.match(/^bytes=(\d+)-(\d+)$/), start = Number(match[1]), end = Number(match[2]); requested.push(start);
    return new Response(data.subarray(start, end + 1), { status: 206, headers: { 'Content-Range': 'bytes ' + start + '-' + end + '/' + data.length } });
  };
  await downloadRanges('https://example.test/model', target, expected, { fetchImpl: complete, chunkBytes: 8, concurrency: 2 });
  expect(requested).not.toContain(0); expect(await readFile(target)).toEqual(data);
  requested.length = 0;
  await downloadRanges('https://example.test/model', damaged, expected, { fetchImpl: complete, chunkBytes: 8, concurrency: 2 });
  expect(requested).toContain(0); expect(await readFile(damaged)).toEqual(data);
  const locked = path.join(folder, 'locked');
  await writeFile(locked + '.lock', JSON.stringify({ version: 1, pid: process.pid, identity: 'controlled-live-lock' }));
  await expect(downloadRanges('https://example.test/model', locked, expected, { fetchImpl: complete })).rejects.toThrow('Another download process');
  expect(JSON.parse(await readFile(locked + '.lock', 'utf8')).identity).toBe('controlled-live-lock');
});
