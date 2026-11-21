import { test } from 'vitest';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { workspaceDirectory } from '../scripts/workspace-paths.mjs';

test('moved workspace uses existing resources and snapshots without copying data', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'codepath-paths-'));
  try {
    const project = path.join(root, 'renamed project');
    mkdirSync(project);
    for (const name of ['native-resources', 'snapshots', 'builds']) mkdirSync(path.join(root, name));
    assert.equal(workspaceDirectory(project, 'resources', {}), path.join(root, 'native-resources'));
    assert.equal(workspaceDirectory(project, 'snapshots', {}), path.join(root, 'snapshots'));
    assert.equal(workspaceDirectory(project, 'builds', {}), path.join(root, 'builds'));
    mkdirSync(path.join(root, 'CodePathAI-native-resources'));
    assert.equal(workspaceDirectory(project, 'resources', {}), path.join(root, 'CodePathAI-native-resources'));
    assert.equal(workspaceDirectory(project, 'resources', { CODEPATH_NATIVE_RESOURCES: '../explicit' }), path.join(root, 'explicit'));
    assert.equal(workspaceDirectory(project, 'snapshots', { CODEPATH_SNAPSHOT_ROOT: '../archives' }), path.join(root, 'archives'));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

