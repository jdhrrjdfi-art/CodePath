import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

export const CHECK_SCRIPTS = ['typecheck', 'test', 'build', 'test:e2e', 'test:snapshots'];

export function runChecks(projectRoot) {
  const npmCli = process.env.npm_execpath ?? path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
  if (!existsSync(npmCli)) throw new Error('Cannot locate npm CLI. Run the builder through npm run snapshot.');
  return CHECK_SCRIPTS.map((script) => {
    const startedAt = new Date().toISOString();
    const started = Date.now();
    // 217 real browser/Python cases took 38 minutes; the expanded 225-case suite needs headroom.
    const result = spawnSync(process.execPath, [npmCli, 'run', script], {
      cwd: projectRoot, encoding: 'utf8', timeout: script === 'test:e2e' ? 2700000 : 240000, maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' }, windowsHide: true,
    });
    const output = (result.stdout ?? '') + (result.stderr ?? '');
    const plain = output.replace(/\u001b\[[0-9;]*m/g, '');
    const tests = plain.match(/\bTests\s+(\d+)\s+passed/)?.[1] ??
      plain.match(/\b(\d+)\s+passed\s*\(/)?.[1] ?? plain.match(/(?:#|ℹ)\s*tests\s+(\d+)/)?.[1];
    const passed = !result.error && result.status === 0;
    const report = {
      command: 'npm run ' + script, status: passed ? 'passed' : 'failed',
      tests_passed: passed && tests ? Number(tests) : null,
      exit_code: result.status, started_at_utc: startedAt, duration_ms: Date.now() - started,
      summary: passed ? (tests ? tests + ' tests passed' : 'Command completed successfully') :
        'Command did not pass. Rerun locally for diagnostics; raw output is not archived.',
    };
    console.log('[check] ' + report.command + ': ' + report.status + ' — ' + report.summary);
    return report;
  });
}
