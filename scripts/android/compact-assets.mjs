import { readFile, copyFile, mkdir, lstat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import model from './compact-model.json' with { type: 'json' };
import { sha256 } from './assets.mjs';

export function enforceApkBudget(bytes) {
  if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > 100000000) throw new Error('Embedded model APK exceeds the strict 100000000-byte budget. No smaller fake model is substituted.');
}
export async function prepareCompactAssets(resources, staging, assets) {
  if (!resources || !path.isAbsolute(resources)) throw new Error('Set CODEPATH_ANDROID_AI_RESOURCES to verified external resources. No downloads are performed during APK build.');
  async function verified(name, expectedBytes, expectedHash) {
    const file = path.join(resources, name);
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.size !== expectedBytes) throw new Error('Missing or invalid compact artifact: ' + name);
    const bytes = await readFile(file);
    if (sha256(bytes) !== expectedHash) throw new Error('Compact artifact SHA mismatch: ' + name);
    return file;
  }
  const modelFile = await verified(model.filename, model.bytes, model.sha256);
  const archive = await verified('llama-' + model.runtimeCommit + '.zip', model.runtimeArchiveBytes, model.runtimeArchiveSha256);
  const source = path.join(staging, 'llama-source');
  await mkdir(source);
  const extraction = spawnSync('tar.exe', ['-xf', archive, '-C', source], { encoding: 'utf8', windowsHide: true });
  if (extraction.status !== 0) throw new Error('Pinned native source extraction failed.');
  const llamaSource = path.join(source, 'llama.cpp-' + model.runtimeCommit);
  await mkdir(path.join(assets, 'ai'));
  await copyFile(modelFile, path.join(assets, 'ai/model.gguf'));
  await copyFile(path.join(llamaSource, 'LICENSE'), path.join(assets, 'ai/llama-LICENSE.txt'));
  const license = await readFile(path.join(resources, 'model-LICENSE.txt'), 'utf8');
  if (!license.includes('Apache License') || !license.includes('Version 2.0') || license.length > 20000) throw new Error('Apache model license must be present.');
  await writeFile(path.join(assets, 'ai/model-LICENSE.txt'), license, { flag: 'wx' });
  await writeFile(path.join(assets, 'ai/NOTICE.txt'), 'Model: ' + model.name + '\nHuggingFaceTB and quantization contributors; ' + model.repository + '@' + model.revision + '\nLicense: Apache-2.0; modifications: GGUF quantization, no layers or vocabulary removed.\nRuntime: ggml-org/llama.cpp@' + model.runtimeCommit + ', MIT; no server/tools bundled.\nExperimental model; not a reliable Russian programming tutor.\n', { flag: 'wx' });
  return { ...model, source: llamaSource };
}

export async function prepareDeviceAiRuntime(resources, staging) {
  const manifest = JSON.parse(await readFile(new URL('./compact-model.json', import.meta.url), 'utf8'));
  if (!resources || !path.isAbsolute(resources)) throw new Error('Set CODEPATH_ANDROID_AI_RESOURCES to the already verified llama.cpp archive. Build performs no downloads.');
  const archive = path.join(resources, 'llama-' + manifest.runtimeCommit + '.zip');
  const info = await lstat(archive);
  if (!info.isFile() || info.isSymbolicLink() || info.size !== manifest.runtimeArchiveBytes) throw new Error('Pinned llama.cpp source archive is missing or has the wrong size.');
  const bytes = await readFile(archive);
  if (sha256(bytes) !== manifest.runtimeArchiveSha256) throw new Error('Pinned llama.cpp source archive SHA mismatch.');
  const root = path.join(staging, 'llama-source');
  await mkdir(root);
  const extraction = spawnSync('tar.exe', ['-xf', archive, '-C', root], { encoding: 'utf8', windowsHide: true });
  if (extraction.status !== 0) throw new Error('Pinned native source extraction failed.');
  const source = path.join(root, 'llama.cpp-' + manifest.runtimeCommit);
  const license = await readFile(path.join(source, 'LICENSE'), 'utf8');
  if (!license.includes('MIT License') || license.length > 30000) throw new Error('Pinned llama.cpp MIT license is missing or invalid.');
  return { runtime: 'llama.cpp', runtimeCommit: manifest.runtimeCommit, runtimeArchiveBytes: manifest.runtimeArchiveBytes, runtimeArchiveSha256: manifest.runtimeArchiveSha256, license: 'MIT', source };
}
