import { expect, it } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { auditFile, auditIndex } from '../scripts/git-audit.mjs';

it('blocks artifacts, private records and symlinks while retaining actual source and licensed assets', () => {
  for (const name of ['.env', 'src/.env.local', 'node_modules/x.js', 'dist/app.js', 'model.gguf', 'android/local.properties', 'docs/profile.sqlite', 'test-results/state.json', 'motion-target-results/state.json', 'src/model.onnx', 'src/auth-state.json', 'docs/backup.zip', 'src/runtime.bin', 'docs/private-image.png']) expect(auditFile(name, Buffer.from('synthetic'))).not.toEqual([]);
  for (const name of ['src/main.tsx', '.env.example', '.gitattributes', 'scripts/snapshots/policy.mjs', 'android/app/src/main/cpp/assistant.cpp', 'public/fonts/GolosText-Variable.ttf', '.github/workflows/ci.yml']) expect(auditFile(name, Buffer.from('safe fixture'))).toEqual([]);
  expect(auditFile('src/link.ts', Buffer.from('target'), '120000')).toEqual(['unsupported_git_entry']);
});

it('scans staged bytes rather than a subsequently replaced working file without printing a secret', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'codepath-git-audit-test-'));
  function git(parameters) { const result = spawnSync('git', parameters, { cwd: root, windowsHide: true, encoding: 'utf8' }); expect(result.status).toBe(0); }
  git(['init', '--quiet']);
  const secret = ['sk-', 'z'.repeat(28)].join('');
  writeFileSync(path.join(root, 'README.md'), secret);
  git(['add', 'README.md']);
  writeFileSync(path.join(root, 'README.md'), 'clean working tree text');
  const blocked = auditIndex(root, true);
  expect(blocked.status).toBe('blocked');
  expect(blocked.findings).toEqual([{ path: 'README.md', categories: ['provider_key'] }]);
  expect(JSON.stringify(blocked)).not.toContain(secret);
  git(['add', 'README.md']);
  expect(auditIndex(root, true).status).toBe('passed');
});

it('gitignore rejects private files but keeps build sources, licenses and snapshot implementation', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'codepath-git-ignore-test-'));
  expect(spawnSync('git', ['init', '--quiet'], { cwd: root, windowsHide: true }).status).toBe(0);
  writeFileSync(path.join(root, '.gitignore'), readFileSync('.gitignore'));
  const privatePaths = ['.env', 'nested/.env.production', 'node_modules/x.js', 'dist/index.html', 'test-results/a.json', 'motion-target-results/a.json', 'android/local.properties', 'android/app/build/a.class', 'private.gguf', 'private.exe', 'profile.sqlite', 'codepath.apk', 'backup.zip', 'private.jks'];
  const publicPaths = ['.env.example', 'src/main.tsx', 'scripts/snapshots/snapshot.mjs', 'android/app/build.gradle', 'android/app/src/main/cpp/CMakeLists.txt', 'public/language-icons/LICENSE.txt', 'public/fonts/GolosText-Variable.ttf', '.github/workflows/ci.yml'];
  // One Git process preserves every path assertion without repeated Windows startup costs.
  const result = spawnSync('git', ['check-ignore', '--no-index', '--stdin'], {
    cwd: root, windowsHide: true, encoding: 'utf8', input: [...privatePaths, ...publicPaths].join('\n') + '\n',
  });
  expect(result.status).toBe(0);
  const ignored = new Set(result.stdout.trim().split(/\r?\n/));
  for (const name of privatePaths) expect(ignored.has(name), name).toBe(true);
  for (const name of publicPaths) expect(ignored.has(name), name).toBe(false);
});
