import { workspaceDirectory } from '../workspace-paths.mjs';
import { existsSync } from 'node:fs';
import { copyFile, link, lstat, mkdir, realpath, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import artifact from '../../server/runtime-vulkan-artifact.json' with { type: 'json' };
import { verifyEmbeddedBundle } from '../../server/embedded-provider.mjs';
import { downloadVerified, resourceManifest } from './prepare-windows.mjs';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export async function prepareVulkan({ source, output, allowDownload = false }) {
  if (!allowDownload || process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Explicit Windows Vulkan runtime download permission required. No model is downloaded.');
  const original = await verifyEmbeddedBundle(source);
  let root = path.resolve(output);
  if (root === project || root.startsWith(project + path.sep) || project.startsWith(root + path.sep)) throw new Error('Resources must stay outside the project');
  await mkdir(root, { recursive: true });
  if ((await lstat(root)).isSymbolicLink()) throw new Error('Linked resource directory refused');
  root = await realpath(root);
  if (root === project || root.startsWith(project + path.sep) || project.startsWith(root + path.sep) || root === original.root) throw new Error('Use a separate resource directory outside source');
  if (existsSync(path.join(root, 'bundle.json'))) return verifyEmbeddedBundle(root);
  for (const directory of ['runtime', 'model', 'licenses']) {
    const target = path.join(root, directory); await mkdir(target, { recursive: true });
    if ((await lstat(target)).isSymbolicLink()) throw new Error('Linked resource directory refused');
  }
  const archive = path.join(root, 'llama-vulkan.zip');
  await downloadVerified(artifact.url, archive, artifact);
  const extraction = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', path.join(project, 'scripts/native/extract-runtime.ps1'), '-Archive', archive, '-Destination', path.join(root, 'runtime'), '-LicenseDestination', path.join(root, 'licenses')], { windowsHide: true, timeout: 60000, encoding: 'utf8' });
  if (extraction.status !== 0) throw new Error('Verified archive extraction failed. Existing files retained.');
  const model = path.join(root, 'model/model.gguf');
  if (!existsSync(model)) await link(original.model, model);
  for (const name of ['model.txt', 'runtime.txt']) {
    const target = path.join(root, 'licenses', name);
    if (!existsSync(target)) await copyFile(path.join(original.root, 'licenses', name), target, constants.COPYFILE_EXCL);
  }
  const manifest = await resourceManifest(root, original.modelId);
  await writeFile(path.join(root, 'bundle.json'), JSON.stringify(manifest, null, 2), { flag: 'wx' });
  const bundle = await verifyEmbeddedBundle(root);
  await writeFile(path.join(root, 'PROVENANCE.json'), JSON.stringify({ runtime: artifact, modelId: original.modelId, reusedVerifiedModel: true, modelStorage: 'NTFS hardlink; no second model download', preparedAt: new Date().toISOString(), liveInferenceVerified: false }, null, 2), { flag: 'wx' });
  return bundle;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argument = name => process.argv[process.argv.indexOf(name) + 1];
  const source = process.argv.includes('--source') ? argument('--source') : path.resolve(workspaceDirectory(project, 'resources'), 'windows-qwen3-4b-q4km');
  const output = process.argv.includes('--out') ? argument('--out') : path.resolve(workspaceDirectory(project, 'resources'), 'windows-qwen3-4b-q4km-vulkan');
  try { const bundle = await prepareVulkan({ source, output, allowDownload: process.argv.includes('--allow-download') }); console.log(JSON.stringify({ root: bundle.root, computeBackend: bundle.computeBackend, modelId: bundle.modelId, inferenceVerified: false })); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
