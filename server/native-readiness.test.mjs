import { expect, it } from 'vitest';
import { nativeReadiness } from '../scripts/native/doctor.mjs';
it('reports absent prerequisites and unverified releases without launching a model or claiming an APK/EXE', async () => {
  const report = await nativeReadiness({ environment: { PATH: '' }, projectRoot: 'C:/nonexistent-controlled-readiness-fixture', platform: 'win32' });
  expect(report.releaseReady).toBe(false); expect(report.nativeShellPresent).toBe(false); expect(report.modelBundle).toBe('not-provided');
  expect(Object.values(report.tools).every(value => value === false)).toBe(true);
  expect(report.gates.androidInferenceBridge).toBe('not-implemented'); expect(report.gates.deviceSmoke).toBe('not-verified');
});
