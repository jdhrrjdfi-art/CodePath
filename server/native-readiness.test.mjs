import { expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { nativeReadiness } from '../scripts/native/doctor.mjs';
it('reports absent prerequisites and unverified releases without launching a model or claiming an APK/EXE', async () => {
  const report = await nativeReadiness({ environment: { PATH: '' }, projectRoot: 'C:/nonexistent-controlled-readiness-fixture', platform: 'win32' });
  expect(report.releaseReady).toBe(false); expect(report.nativeShellPresent).toBe(false); expect(report.modelBundle).toBe('not-provided');
  expect(Object.values(report.tools).every(value => value === false)).toBe(true);
  expect(report.gates.androidInferenceBridge).toBe('sources-not-found'); expect(report.gates.deviceSmoke).toBe('not-verified');
});
it('distinguishes partial and present bridge sources without claiming the native model was run', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'codepath-doctor-'));
  try {
    const main = path.join(projectRoot, 'android/app/src/main');
    const cpp = path.join(main, 'cpp'), java = path.join(main, 'java/dev/codepath/ai/preview');
    await mkdir(cpp, { recursive: true }); await mkdir(java, { recursive: true });
    await writeFile(path.join(cpp, 'assistant.cpp'), '');
    const check = () => nativeReadiness({ environment: { PATH: '' }, projectRoot });
    expect((await check()).gates.androidInferenceBridge).toBe('sources-incomplete');
    await writeFile(path.join(cpp, 'CMakeLists.txt'), '');
    await writeFile(path.join(java, 'AssistantService.java'), '');
    const report = await check();
    expect(report.gates).toMatchObject({ androidInferenceBridge: 'sources-present-runtime-unverified', androidBuild: 'not-verified', deviceSmoke: 'not-verified' });
    expect(report.releaseReady).toBe(false);
  } finally { await rm(projectRoot, { recursive: true, force: true }); }
});
