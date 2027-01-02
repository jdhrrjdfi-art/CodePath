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
    const shards = script === 'test:e2e' ? [1, 2, 3, 4] : [null];
    const results = shards.map((shard) => {
      const shardStarted = Date.now();
      const args = [npmCli, 'run', script];
      if (shard) args.push('--', '--shard=' + shard + '/' + shards.length);
      const result = spawnSync(process.execPath, args, {
        cwd: projectRoot, encoding: 'utf8', timeout: script === 'test:e2e' ? 2700000 : 240000,
        maxBuffer: 4 * 1024 * 1024,
        env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', ...(shard ? { CODEPATH_E2E_WORKERS: '1' } : {}) },
        windowsHide: true,
      });
      const output = (result.stdout ?? '') + (result.stderr ?? '');
      const plain = output.replace(/\u001b\[[0-9;]*m/g, '');
      const summary = plain.match(/\bPASS\s*\((\d+)\)\s*FAIL\s*\((\d+)\)/i);
      const tests = plain.match(/\bTests\s+(\d+)\s+passed/)?.[1] ??
        plain.match(/\b(\d+)\s+passed\s*\(/)?.[1] ?? plain.match(/(?:#|ℹ)\s*tests\s+(\d+)/)?.[1] ?? summary?.[1];
      return {
        result, tests: tests ? Number(tests) : null, passed: !result.error && result.status === 0,
        tests_failed: summary ? Number(summary[2]) : 0,
        duration_ms: Date.now() - shardStarted, error_code: result.error?.code ?? null,
      };
    });
    const passed = results.every((result) => result.passed);
    const testCounts = results.map((result) => result.tests);
    const tests = testCounts.every((count) => count !== null) ? testCounts.reduce((sum, count) => sum + count, 0) : null;
    const testsFailed = results.every((result) => result.tests !== null) ? results.reduce((sum, result) => sum + result.tests_failed, 0) : null;
    const report = {
      command: 'npm run ' + script + (script === 'test:e2e' ? ' -- --shard=1/4…4/4 (sequential, one worker)' : ''),
      status: passed ? 'passed' : 'failed', tests_passed: tests, tests_failed: testsFailed,
      exit_code: passed ? 0 : results.find((result) => !result.passed)?.result.status ?? null,
      started_at_utc: startedAt, duration_ms: Date.now() - started,
      summary: passed ? (tests ? tests + ' tests passed' : 'Command completed successfully') :
        results.map((result, index) => 'shard ' + (index + 1) + ': ' + (result.passed ? 'passed' : 'failed') +
          (result.tests === null ? '' : ' (' + result.tests + ' passed, ' + result.tests_failed + ' failed)') +
          ', ' + result.duration_ms + ' ms' + (result.error_code ? ' [' + result.error_code + ']' : '') +
          (result.result.status === null || result.result.status === undefined ? '' : ' exit ' + result.result.status)).join('; ') +
        '. Raw output is not archived.',
    };
    console.log('[check] ' + report.command + ': ' + report.status + ' — ' + report.summary);
    return report;
  });
}
