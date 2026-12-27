import { workspaceDirectory } from '../workspace-paths.mjs';
import { packagedVersion } from '../git-version.mjs';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectSources } from '../snapshots/policy.mjs';
import { androidApkName, prepareAndroidAssets, sha256 } from './assets.mjs';
import { enforceApkBudget, prepareCompactAssets, prepareDeviceAiRuntime } from './compact-assets.mjs';
import { sharedServerOrigin } from '../native/server-origin.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
if (args.some(argument => !['--prepare-only', '--help', '--embedded-ai', '--device-ai'].includes(argument))) throw new Error('Use --prepare-only, --embedded-ai, --device-ai or --help; tool paths come from environment.');
const embeddedAi = args.includes('--embedded-ai');
const deviceAi = args.includes('--device-ai');
if (embeddedAi && deviceAi) throw new Error('Choose either the legacy embedded model or the on-device model catalog.');
const gradleOffline = process.env.CODEPATH_GRADLE_OFFLINE === '1';
const configuredGradleWorkers=process.env.CODEPATH_GRADLE_MAX_WORKERS;
if(configuredGradleWorkers&&!/^[1-4]$/.test(configuredGradleWorkers))throw new Error('CODEPATH_GRADLE_MAX_WORKERS must be a number from 1 to 4.');
const githubUpdatesRepository = process.env.CODEPATH_ANDROID_RELEASE_REPO ?? '';
if (githubUpdatesRepository && !/^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/.test(githubUpdatesRepository)) throw new Error('Use OWNER/REPO for the Android release repository.');
if (githubUpdatesRepository && process.env.CODEPATH_ANDROID_UPDATE_FEED) throw new Error('Configure a release repository or an update feed, not both.');
const githubPrivateUpdates = process.env.CODEPATH_ANDROID_PRIVATE_RELEASE === '1';
const privateClientId = process.env.CODEPATH_ANDROID_UPDATE_CLIENT_ID ?? '';
const privateAppSlug = process.env.CODEPATH_ANDROID_UPDATE_APP_SLUG ?? '';
if (privateAppSlug && (!githubPrivateUpdates || !/^[a-z0-9][a-z0-9-]{2,63}$/.test(privateAppSlug))) throw new Error('Invalid GitHub App slug.');
if (githubPrivateUpdates && !githubUpdatesRepository) throw new Error('Private OTA requires a GitHub release repository.');
if (privateClientId && (!githubPrivateUpdates || !/^[A-Za-z0-9.]{8,80}$/.test(privateClientId))) throw new Error('Invalid GitHub App client ID.');
const githubReleaseRoot = githubUpdatesRepository ? 'https://github.com/' + githubUpdatesRepository + '/releases' : '';
const updateFeed = githubReleaseRoot ? githubReleaseRoot + '/latest/download/update.json' : process.env.CODEPATH_ANDROID_UPDATE_FEED ?? '';
const project = JSON.parse(readFileSync(path.join(root, 'package.json')));
const releaseNotes = project.androidReleaseNotes;
const hasReleaseNotes = ['ru', 'en'].every(locale => {
  const notes = releaseNotes?.[locale];
  return Array.isArray(notes) && notes.length > 0 && notes.length <= 12
    && notes.every(note => typeof note === 'string' && note.trim().length > 0 && note.length <= 240);
});
if (updateFeed && !hasReleaseNotes) throw new Error('OTA builds require a short list of changes in Russian and English.');
if (updateFeed) {
  const url = new URL(updateFeed);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw new Error('Android update feed must be a public or private HTTPS URL without credentials or a fragment.');
}
const serverOrigin=sharedServerOrigin(process.env.CODEPATH_SERVER_URL??'');
if(serverOrigin&&embeddedAi)throw new Error('Choose shared-server mode or the separate embedded-AI preview');
if (args.includes('--help')) {
  console.log('npm run android:prepare: build and stage assets without SDK. npm run android:build -- --device-ai: include the native runtime, download model weights on the phone. Set ANDROID_HOME, JAVA_HOME (JDK17+), CODEPATH_GRADLE_HOME (Gradle8.13), and CODEPATH_ANDROID_AI_RESOURCES to the already verified pinned llama.cpp archive. No model or dependency downloads occur during build.');
  process.exit(0);
}
function run(command, parameters, cwd, environment = process.env) {
  const result = spawnSync(command, parameters, { cwd, env: environment, stdio: 'inherit', windowsHide: true });
  if (result.error || result.status !== 0) throw new Error('Build step failed: ' + path.basename(command));
}
const prepareOnly = args.includes('--prepare-only');
const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
const gradle = process.env.CODEPATH_GRADLE_HOME;
const javaHome = process.env.JAVA_HOME;
const java = javaHome && path.join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
const gradleMain = gradle && path.join(gradle, 'lib', 'gradle-gradle-cli-main-8.13.jar');
if (!prepareOnly && (!sdk || !existsSync(path.join(sdk, 'platforms/android-36/android.jar')) || !java || !existsSync(java) || !gradleMain || !existsSync(gradleMain))) throw new Error('Android toolchain is missing. Set ANDROID_HOME, JAVA_HOME and CODEPATH_GRADLE_HOME after accepting the SDK license. No APK was created. See docs/ANDROID.md.');
const npmCli = process.env.npm_execpath;
if (!npmCli || !existsSync(npmCli)) throw new Error('Run through npm run android:build or android:prepare.');
run(process.execPath, [npmCli, 'run', 'build'], root);
const staging = await mkdtemp(path.join(tmpdir(), 'codepath-android-build-'));
const sources = collectSources(root);
for (const [relative, bytes] of sources.files) {
  if (!relative.startsWith('android/')) continue;
  const destination = path.join(staging, relative.slice('android/'.length));
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, bytes, { flag: 'wx' });
}
const assetsRoot = path.join(staging, 'packaged-assets');
await mkdir(assetsRoot);
const manifest = await prepareAndroidAssets(path.join(root, 'dist'), path.join(assetsRoot, 'web'), root);
const compact = embeddedAi ? await prepareCompactAssets(process.env.CODEPATH_ANDROID_AI_RESOURCES, staging, assetsRoot) : null;
const deviceRuntime = deviceAi ? await prepareDeviceAiRuntime(process.env.CODEPATH_ANDROID_AI_RESOURCES, staging) : null;
const source = packagedVersion(root);
const androidVersionName = source.version;
const { androidVersionCode } = source;
const report = { version: 1, at: new Date().toISOString(), displayName: project.displayName, releaseChannel: project.releaseChannel, releaseLabel: project.releaseLabel, sourceVersion: source.version, sourceCommit: source.commit, androidVersionCode, androidVersionName, status: 'prepared-not-compiled', serverOrigin, updateFeedConfigured: Boolean(updateFeed), githubUpdatesRepository: githubUpdatesRepository || null, githubPrivateUpdates, privateAuthenticationConfigured: Boolean(privateClientId || privateAppSlug), githubUpdateAppSlug: privateAppSlug || null, serverConnected: false, nativeGoogleLoginVerified: false, staging, assetCount: manifest.files.length, assetBytes: manifest.files.reduce((total, file) => total + file.bytes, 0), localAiImplemented: Boolean(compact || deviceRuntime), aiBuildMode: deviceAi ? 'device-download' : compact ? 'legacy-embedded' : 'none', compactModel: compact, deviceAiRuntime: deviceRuntime, deviceTested: false };
if (!prepareOnly) {
  const environment = { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk };
  const nativeArguments = compact ? ['-PcodepathEmbeddedAi=true', '-PcodepathLlamaSource=' + compact.source, '-PcodepathModelSha=' + compact.sha256, '-PcodepathModelBytes=' + compact.bytes, '-PcodepathAbi=' + (process.env.CODEPATH_ANDROID_ABI === 'x86_64' ? 'x86_64' : 'arm64-v8a')] : deviceRuntime ? ['-PcodepathDeviceAi=true', '-PcodepathLlamaSource=' + deviceRuntime.source, '-PcodepathAbi=' + (process.env.CODEPATH_ANDROID_ABI === 'x86_64' ? 'x86_64' : 'arm64-v8a')] : [];
  run(java, ['-Dorg.gradle.appname=gradle', '-classpath', gradleMain, 'org.gradle.launcher.GradleMain', '--no-daemon', ...(gradleOffline ? ['--offline'] : []), ...(configuredGradleWorkers ? ['--max-workers=' + configuredGradleWorkers] : []), '-p', staging, '-PcodepathWebAssets=' + assetsRoot, '-PcodepathUpdateFeed=' + updateFeed, '-PcodepathPrivateRepository=' + (githubPrivateUpdates ? githubUpdatesRepository : ''), '-PcodepathPrivateClientId=' + privateClientId, '-PcodepathPrivateAppSlug=' + privateAppSlug, '-PcodepathSharedServer=' + serverOrigin, '-PcodepathVersionCode=' + androidVersionCode, '-PcodepathVersionName=' + androidVersionName, ...nativeArguments, 'assembleDebug', 'testDebugUnitTest', 'lintDebug'], staging, environment);
  const apk = path.join(staging, 'app/build/outputs/apk/debug/app-debug.apk');
  const signer = path.join(sdk, 'build-tools/35.0.0/lib/apksigner.jar');
  if (!existsSync(signer)) throw new Error('Build-tools35.0.0 with apksigner is required.');
  run(java, ['-jar', signer, 'verify', '--verbose', '--print-certs', apk], staging, environment);
  const outputRoot = workspaceDirectory(root, 'builds');
  await mkdir(outputRoot, { recursive: true });
  const channel=String(project.releaseChannel??'alpha').replace(/[^a-z0-9-]+/giu,'-');
  const output = await mkdtemp(path.join(outputRoot, new Date().toISOString().replaceAll(':', '-') + '_android-' + channel + '_'));
  const destination = path.join(output, androidApkName);
  await copyFile(apk, destination);
  const bytes = await readFile(destination);
  if (compact) enforceApkBudget(bytes.length);
  if (deviceRuntime && bytes.length > 100000000) throw new Error('On-device runtime APK exceeds the 100000000-byte budget. No model weights are included.');
  Object.assign(report, { status: 'debug-apk-built-not-device-certified', apk: destination, apkBytes: bytes.length, apkSha256: sha256(bytes), javaUnitAndLintPassed: true, signatureVerified: true, gradleOffline });
  const updateManifest = {
    schema: 1, applicationId: 'dev.codepath.ai.preview', versionCode: androidVersionCode,
    versionName: androidVersionName,
    apk: githubReleaseRoot ? githubReleaseRoot + '/download/android-' + androidVersionCode + '/' + androidApkName : './' + androidApkName,
    bytes: report.apkBytes, sha256: report.apkSha256,
    ...(hasReleaseNotes ? { notes: releaseNotes } : {}),
  };
  await writeFile(path.join(output, 'update.json'), JSON.stringify(updateManifest, null, 2) + '\n', { flag: 'wx' });
  await writeFile(path.join(output, 'SHA256SUMS.txt'), report.apkSha256 + '  ' + androidApkName + '\n', { flag: 'wx' });
  await writeFile(path.join(output, 'APK_BUILD_REPORT.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
}
await writeFile(path.join(staging, 'ANDROID_PREPARATION.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
console.log(JSON.stringify(report, null, 2));
