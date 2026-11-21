import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { publishPrivateRelease } from './private-release.mjs';
import { sha256, androidApkName } from './assets.mjs';

const [buildDirectory, option] = process.argv.slice(2);
if (!buildDirectory || (option && option !== '--publish') || process.argv.length > 4) {
  throw new Error('Usage: npm run android:release -- <build-directory> [--publish]');
}
const root = path.resolve(buildDirectory);
const report = JSON.parse(await readFile(path.join(root, 'APK_BUILD_REPORT.json'), 'utf8'));
const manifestPath = path.join(root, 'update.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const apk = path.join(root, androidApkName);
const data = await readFile(apk);
const repo = report.githubUpdatesRepository;
const tag = 'android-' + manifest.versionCode;
if (typeof repo !== 'string' || !/^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/.test(repo)
  || manifest.applicationId !== 'dev.codepath.ai.preview' || manifest.schema !== 1
  || !Number.isSafeInteger(manifest.versionCode) || manifest.versionCode < 1
  || !/^[A-Za-z0-9_. -]{1,64}$/.test(manifest.versionName)
  || manifest.versionName !== report.androidVersionName || !report.signatureVerified
  || manifest.bytes !== data.length || manifest.sha256 !== sha256(data) || report.apkSha256 !== manifest.sha256
  || manifest.apk !== 'https://github.com/' + repo + '/releases/download/' + tag + '/' + androidApkName) {
  throw new Error('Expected a signed Android build prepared for a dedicated GitHub OTA repository.');
}
const sourceRemote = spawnSync('git', ['config', '--get', 'remote.origin.url'], { encoding: 'utf8', windowsHide: true });
if (sourceRemote.stdout?.trim().replace(/\.git$/i, '').toLowerCase().endsWith('/' + repo.toLowerCase())
    || sourceRemote.stdout?.trim().replace(/\.git$/i, '').toLowerCase().endsWith(':' + repo.toLowerCase())) {
  throw new Error('Use a separate APK distribution repository. The source repository is outside this command’s scope.');
}
const feed = report.githubPrivateUpdates === true ? 'https://api.github.com/repos/' + repo + '/releases/latest'
  : 'https://github.com/' + repo + '/releases/latest/download/update.json';
if (option !== '--publish') {
  console.log(JSON.stringify({ mode: 'preview', repo, tag, feed, apk, manifest: manifestPath }, null, 2));
} else if (report.githubPrivateUpdates === true) {
  const url = await publishPrivateRelease({ repo, tag, apk, manifestPath, version: manifest.versionName });
  console.log(JSON.stringify({ mode: 'published-private', tag, feed, url }, null, 2));
} else {
  function gh(args) {
    const result = spawnSync('gh', args, { encoding: 'utf8', windowsHide: true });
    if (result.error || result.status !== 0) throw new Error(result.error?.message ?? result.stderr.trim() ?? 'GitHub CLI failed');
    return result.stdout.trim();
  }
  const visibility = gh(['repo', 'view', repo, '--json', 'visibility', '--jq', '.visibility']);
  if (visibility !== 'PUBLIC') throw new Error('The update repository must allow anonymous downloads.');
  const releases = JSON.parse(gh(['release', 'list', '--repo', repo, '--limit', '1', '--json', 'tagName']));
  if (releases.some(release => !/^android-\d+$/.test(release.tagName) || Number(release.tagName.slice(8)) >= manifest.versionCode)) {
    throw new Error('The destination already contains a newer or unrelated release.');
  }
  const notes = path.join(await mkdtemp(path.join(tmpdir(), 'codepath-release-')), 'notes.txt');
  await writeFile(notes, 'CodePath Android ' + manifest.versionName + '\n', { flag: 'wx' });
  const url = gh(['release', 'create', tag, apk, manifestPath, '--repo', repo, '--title', manifest.versionName, '--notes-file', notes, '--latest']);
  console.log(JSON.stringify({ mode: 'published', tag, feed, url }, null, 2));
}
