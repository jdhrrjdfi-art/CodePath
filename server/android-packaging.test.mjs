import { expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { androidApkName, androidHtml, androidOrigin, offlineTutorStatus, prepareAndroidAssets, sha256 } from '../scripts/android/assets.mjs';

async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'codepath-android-assets-test-'));
  const dist = path.join(root, 'dist'); await mkdir(path.join(dist, 'assets'), { recursive: true });
  await writeFile(path.join(dist, 'index.html'), '<!doctype html><html lang="ru"><head></head><body><div id="root"></div></body></html>');
  await writeFile(path.join(dist, 'assets/app.js'), 'export const app = true;');
  await writeFile(path.join(dist, 'assets/python.wasm'), Buffer.from([0, 97, 115, 109]));
  await writeFile(path.join(dist, 'assets/python_stdlib-fixture.zip'), Buffer.from([80, 75]));
  return { root, dist, output: path.join(root, 'packaged') };
}
it('publishes CodePath Alpha while retaining installed-app and storage identities for updates', async () => {
  const project = JSON.parse(await readFile('package.json', 'utf8'));
  const locked = JSON.parse(await readFile('package-lock.json', 'utf8'));
  const gradle = await readFile('android/app/build.gradle', 'utf8');
  const manifest = await readFile('android/app/src/main/AndroidManifest.xml', 'utf8');
  const database = await readFile('src/storage/database.ts', 'utf8');
  expect(project).toMatchObject({ name: 'codepath', displayName: 'CodePath', releaseChannel: 'alpha', releaseLabel: 'Alpha 3', version: '0.3.2-alpha.3' });
  expect(locked.name).toBe(project.name); expect(locked.version).toBe(project.version);
  expect(locked.packages[''].name).toBe(project.name); expect(locked.packages[''].version).toBe(project.version);
  expect(gradle).toContain("applicationId 'dev.codepath.ai.preview'");
  expect(gradle).toContain('versionCode 30204'); expect(gradle).toContain("versionName '" + project.version + "'");
  expect(manifest).toContain('android:label="CodePath"'); expect(manifest).not.toContain('CodePath AI');
  expect(database).toContain("const databaseName = 'codepath-ai'");
  expect(androidOrigin).toBe('https://appassets.androidplatform.net');
  expect(androidApkName).toBe('codepath.apk');
});
it('packages local secure-origin assets exactly, changes only the Android entrypoint and records hashes', async () => {
  const current = await fixture();
  const original = await readFile(path.join(current.dist, 'index.html'), 'utf8');
  const report = await prepareAndroidAssets(current.dist, current.output);
  expect(report.origin).toBe(androidOrigin); expect(report.localAi).toBe(false); expect(report.networkAccess).toBe(false);
  expect(await readFile(path.join(current.dist, 'index.html'), 'utf8')).toBe(original);
  expect(await readFile(path.join(current.output, 'index.html'), 'utf8')).toContain('data-platform="android-preview"');
  for (const file of report.files) expect(sha256(await readFile(path.join(current.output, file.path)))).toBe(file.sha256);
  expect(offlineTutorStatus).toMatchObject({ available: false, session: null, state: 'platform-unsupported' });
});
it('does not overwrite an earlier staged project or dist', async () => {
  const current = await fixture();
  await expect(prepareAndroidAssets(current.dist, current.dist)).rejects.toThrow('outside dist');
  await mkdir(current.output);
  await expect(prepareAndroidAssets(current.dist, current.output)).rejects.toThrow();
});
it('rejects models, private settings and unexpected archives instead of putting them in an APK', async () => {
  for (const name of ['model.gguf', '.env', 'local.properties', 'profile.zip']) {
    const current = await fixture(); await writeFile(path.join(current.dist, name), 'synthetic excluded content');
    await expect(prepareAndroidAssets(current.dist, current.output)).rejects.toThrow();
  }
});
it('requires real Python resources, not an app-only shell presented as a Python build', async () => {
  const current = await fixture();
  const empty = path.join(current.root, 'empty'); await mkdir(empty);
  await writeFile(path.join(empty, 'index.html'), '<html><body>shell</body></html>');
  await expect(prepareAndroidAssets(empty, current.output)).rejects.toThrow('real Python assets');
});
it('requires a recognizable unmodified HTML entrypoint', () => {
  expect(() => androidHtml('no entrypoint')).toThrow();
  expect(() => androidHtml('<html data-platform="android-preview">')).toThrow();
});
it('native source permits Internet only and confines remote pages to the configured server without the offline bridge', async () => {
  const manifest = await readFile('android/app/src/main/AndroidManifest.xml', 'utf8');
  const source = await readFile('android/app/src/main/java/dev/codepath/ai/preview/MainActivity.java', 'utf8');
  expect([...manifest.matchAll(/<uses-permission\s+android:name="([^"]+)"/g)].map(match=>match[1])).toEqual(['android.permission.INTERNET']);
  expect(manifest).not.toMatch(/usesCleartextTraffic="true"|allowBackup="true"/);
  expect(source).not.toMatch(/addJavascriptInterface|\.proceed\(/);
  expect(source).toContain('setAllowFileAccess(false)'); expect(source).toContain('setAllowContentAccess(false)');
  expect(source).toContain('!AssetPolicy.isLocal'); expect(source).toContain('request.deny()');
  expect(source).toContain('ServerPolicy.allows(BuildConfig.SHARED_SERVER_ORIGIN, request.getUrl().toString())');
  expect(source).toMatch(/if \(BuildConfig\.SHARED_SERVER_ORIGIN\.isEmpty\(\)\)\s*\{\s*assistant = new AssistantBridge/);
  expect(source).toContain('getOnBackPressedDispatcher().addCallback');
  expect(source).not.toContain('@Override public void onBackPressed()');
  expect(source).toContain('onRenderProcessGone');
  expect(manifest).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
});
