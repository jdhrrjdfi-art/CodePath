import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectSources } from '../snapshots/policy.mjs';
import { androidApkName, prepareAndroidAssets, sha256 } from './assets.mjs';
import { enforceApkBudget, prepareCompactAssets } from './compact-assets.mjs';
import { sharedServerOrigin } from '../native/server-origin.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
if (args.some(argument => !['--prepare-only', '--help', '--embedded-ai'].includes(argument))) throw new Error('Use --prepare-only, --embedded-ai or --help; tool paths come from environment.');
const embeddedAi = args.includes('--embedded-ai');
const serverOrigin=sharedServerOrigin(process.env.CODEPATH_SERVER_URL??'');
if(serverOrigin&&embeddedAi)throw new Error('Choose shared-server mode or the separate embedded-AI preview');
if (args.includes('--help')) {
  console.log('npm run android:prepare: build and stage assets without SDK. npm run android:build: set ANDROID_HOME, JAVA_HOME (JDK17+), CODEPATH_GRADLE_HOME (Gradle8.13). SDK licenses must already be accepted by the user. See docs/ANDROID.md.');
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
const project = JSON.parse(readFileSync(path.join(root, 'package.json')));
const report = { version: 1, at: new Date().toISOString(), displayName: project.displayName, releaseChannel: project.releaseChannel, releaseLabel: project.releaseLabel, sourceVersion: project.version, status: 'prepared-not-compiled', serverOrigin, serverConnected: false, nativeGoogleLoginVerified: false, staging, assetCount: manifest.files.length, assetBytes: manifest.files.reduce((total, file) => total + file.bytes, 0), localAiImplemented: Boolean(compact), compactModel: compact, deviceTested: false };
if (!prepareOnly) {
  const environment = { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk };
  const nativeArguments = compact ? ['-PcodepathEmbeddedAi=true', '-PcodepathLlamaSource=' + compact.source, '-PcodepathModelSha=' + compact.sha256, '-PcodepathModelBytes=' + compact.bytes, '-PcodepathAbi=' + (process.env.CODEPATH_ANDROID_ABI === 'x86_64' ? 'x86_64' : 'arm64-v8a')] : [];
  run(java, ['-Dorg.gradle.appname=gradle', '-classpath', gradleMain, 'org.gradle.launcher.GradleMain', '--no-daemon', '-p', staging, '-PcodepathWebAssets=' + assetsRoot, '-PcodepathSharedServer=' + serverOrigin, ...nativeArguments, 'assembleDebug', 'testDebugUnitTest', 'lintDebug'], staging, environment);
  const apk = path.join(staging, 'app/build/outputs/apk/debug/app-debug.apk');
  const signer = path.join(sdk, 'build-tools/35.0.0/lib/apksigner.jar');
  if (!existsSync(signer)) throw new Error('Build-tools35.0.0 with apksigner is required.');
  run(java, ['-jar', signer, 'verify', '--verbose', '--print-certs', apk], staging, environment);
  const outputRoot = path.resolve(root, '../CodePathAI-builds');
  await mkdir(outputRoot, { recursive: true });
  const output = await mkdtemp(path.join(outputRoot, new Date().toISOString().replaceAll(':', '-') + '_android-alpha_'));
  const destination = path.join(output, androidApkName);
  await copyFile(apk, destination);
  const bytes = await readFile(destination);
  if (compact) enforceApkBudget(bytes.length);
  Object.assign(report, { status: 'debug-apk-built-not-device-certified', apk: destination, apkBytes: bytes.length, apkSha256: sha256(bytes), javaUnitAndLintPassed: true, signatureVerified: true });
  await writeFile(path.join(output, 'SHA256SUMS.txt'), report.apkSha256 + '  ' + androidApkName + '\n', { flag: 'wx' });
  await writeFile(path.join(output, 'APK_BUILD_REPORT.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
}
await writeFile(path.join(staging, 'ANDROID_PREPARATION.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
console.log(JSON.stringify(report, null, 2));
