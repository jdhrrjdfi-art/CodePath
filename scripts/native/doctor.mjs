import { existsSync, readdirSync, statSync } from 'node:fs';
import { totalmem } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyEmbeddedBundle } from '../../server/embedded-provider.mjs';

export async function nativeReadiness({ environment = process.env, projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), platform = process.platform } = {}) {
  const find = name => (environment.PATH ?? '').split(path.delimiter).some(directory => existsSync(path.join(directory, name + (platform === 'win32' ? '.exe' : ''))));
  const sdk = environment.ANDROID_HOME ?? environment.ANDROID_SDK_ROOT;
  const ndk = sdk && existsSync(path.join(sdk, 'ndk')) && readdirSync(path.join(sdk, 'ndk')).length > 0;
  // Source evidence only: a checkout is not proof an AI-enabled APK loads on a phone.
  const bridgeRoot = path.join(projectRoot, 'android', 'app', 'src', 'main');
  const bridgeFiles = ['java/dev/codepath/ai/preview/AssistantService.java', 'cpp/assistant.cpp', 'cpp/CMakeLists.txt'];
  const present = bridgeFiles.filter(relative => statSync(path.join(bridgeRoot, relative), { throwIfNoEntry: false })?.isFile()).length;
  const bridge = present === bridgeFiles.length ? 'sources-present-runtime-unverified' : present === 0 ? 'sources-not-found' : 'sources-incomplete';
  let modelBundle = 'not-provided';
  if (environment.CODEPATH_MODEL_RESOURCES) {
    try { await verifyEmbeddedBundle(environment.CODEPATH_MODEL_RESOURCES); modelBundle = 'integrity-verified-not-inference-tested'; } catch { modelBundle = 'invalid'; }
  }
  return {
    version: 1, releaseReady: false, platform, ramGiB: Math.round(totalmem() / 1073741824),
    tools: { rust: find('rustc'), cargo: find('cargo'), cmake: find('cmake'), java: find('java'), adb: find('adb') || Boolean(sdk && existsSync(path.join(sdk, 'platform-tools', 'adb.exe'))), androidSdk: Boolean(sdk && existsSync(sdk)), androidNdk: Boolean(ndk) },
    nativeShellPresent: existsSync(path.join(projectRoot, 'src-tauri', 'tauri.conf.json')) || existsSync(path.join(projectRoot, 'android', 'app', 'src', 'main', 'AndroidManifest.xml')),
    modelBundle,
    gates: { windowsBuild: 'not-verified', androidBuild: 'not-verified', androidInferenceBridge: bridge, deviceSmoke: 'not-verified', modelQuality: 'not-benchmarked', pythonNativeIsolation: 'not-verified', signing: 'not-configured' },
  };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(JSON.stringify(await nativeReadiness(), null, 2)); process.exitCode = 2; }
  catch { console.error('Не удалось проверить нативное окружение. Готовность релиза не подтверждена.'); process.exitCode = 1; }
}
