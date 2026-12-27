import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { assignVersions, buildInfo, gitVersion, packagedVersion, versionPlan } from '../scripts/git-version.mjs';

function fixture({ onTestFinished }) {
  const root = mkdtempSync(path.join(tmpdir(), 'codepath-version-'));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, {
    cwd: root, encoding: 'utf8', windowsHide: true, input: '',
  }).trim();
  const series = version => writeFileSync(path.join(root, 'package.json'),
    JSON.stringify({ version, androidVersionCodeBase: 30902 }));
  series('0.9.0');
  git('init', '-q');
  git('config', 'user.name', 'CodePath tests');
  git('config', 'user.email', 'test@example.invalid');
  const commit = (message, ...parents) => {
    git('add', 'package.json');
    const sha = git('commit-tree', git('write-tree'), '-m', message, ...parents.flatMap(p => ['-p', p]));
    git('update-ref', 'HEAD', sha);
    return sha;
  };
  return { root, git, series, commit };
}

it('numbers both sides of a merge once and keeps the counter across releases', context => {
  const { root, git, series, commit } = fixture(context);
  const first = commit('start');
  git('tag', 'v0.8.5', first);
  const left = commit('left', first);
  const right = commit('right', first);
  const merge = commit('merge', left, right);
  const assigned = assignVersions(root);
  expect(assigned.map(v => v.version)).toEqual(['0.9.0.1', '0.9.0.2', '0.9.0.3', '0.9.0.4']);
  expect(new Set(assigned.slice(1, 3).map(v => v.commit))).toEqual(new Set([left, right]));
  expect(assignVersions(root)).toEqual([]);
  expect(git('rev-parse', 'v0.8.5')).toBe(first);
  series('0.9.1');
  const next = commit('patch', merge);
  expect(gitVersion(root)).toMatchObject({ version: '0.9.1.5', commit: next, tagged: false });
  assignVersions(root);
  expect(gitVersion(root, merge)).toMatchObject({ version: '0.9.0.4', tagged: true });
  expect(gitVersion(root)).toMatchObject({ version: '0.9.1.5', tagged: true });
  series('0.9.0');
  commit('late branch', first);
  expect(versionPlan(root).pending.map(v => v.version)).toEqual(['0.9.1.6']);
}, 30000);

it('rejects conflicting tags instead of renumbering published commits', context => {
  const { root, git, commit } = fixture(context);
  const parent = commit('start');
  const child = commit('next', parent);
  git('tag', '0.9.0.1', child);
  expect(() => assignVersions(root)).toThrow(/increase after every parent/);
  git('tag', '0.9.1.1', parent);
  expect(() => assignVersions(root)).toThrow(/Ambiguous/);
  expect(git('rev-parse', '0.9.0.1')).toBe(child);
}, 20000);

it('publishes a complete batch to a local Git remote and checks the packaged web revision', context => {
  const { root, git, commit } = fixture(context);
  const first = commit('start');
  const second = commit('next', first);
  git('init', '--bare', '-q', 'remote.git');
  git('remote', 'add', 'origin', './remote.git');
  const refs = ['HEAD', '--remotes=origin'];
  expect(assignVersions(root, refs, { publish: true })).toHaveLength(2);
  expect(assignVersions(root, refs, { publish: true })).toHaveLength(0);
  expect(git('ls-remote', '--tags', 'origin').split('\n')).toEqual([
    first + '\trefs/tags/0.9.0.1', second + '\trefs/tags/0.9.0.2',
  ]);
  const build = buildInfo(root);
  expect(build).toMatchObject({ version: '0.9.0.2', commit: second, androidVersionCode: 30904 });
  mkdirSync(path.join(root, 'dist'));
  writeFileSync(path.join(root, 'dist/version.json'), JSON.stringify(build));
  expect(packagedVersion(root)).toEqual(build);
  commit('new build', second);
  expect(() => packagedVersion(root)).toThrow(/Rebuild the web assets/);
}, 30000);
