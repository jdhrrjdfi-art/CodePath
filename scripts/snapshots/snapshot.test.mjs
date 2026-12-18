import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createSnapshot, sha256, verifySnapshot } from './snapshot.mjs';
import { collectSources, REQUIRED_SNAPSHOT_TOOLS, scanSecrets } from './policy.mjs';
import { createZip, readZip } from './zip.mjs';

function fixture() {
  const temporary = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'codepath-snapshot-test-')));
  after(() => {
    const relative = path.relative(realpathSync(os.tmpdir()), temporary);
    assert.ok(relative.startsWith('codepath-snapshot-test-') && !relative.includes(path.sep));
    rmSync(temporary, { recursive: true, force: true });
  });
  const projectRoot = path.join(temporary, 'project');
  const outputRoot = path.join(temporary, 'snapshots');
  mkdirSync(path.join(projectRoot, 'src'), { recursive: true });
  writeFileSync(path.join(projectRoot, 'package.json'), JSON.stringify({ name: 'fixture', version: '0.1.0' }));
  writeFileSync(path.join(projectRoot, 'package-lock.json'), '{}');
  writeFileSync(path.join(projectRoot, 'src', 'main.ts'), 'export const title = "Привет";\r\n');
  const context = {
    stage: 'Synthetic snapshot test',
    implemented: ['Minimal fixture'], changes: ['src/main.ts'], decisions: ['Preserve original bytes for restoration'],
    working: ['Fixture'], notWorking: ['No real app in fixture'], bugs: ['None known'],
    limitations: ['Synthetic test only'], validationNotes: ['Injected test report, not real app checks'],
    nextSteps: ['Inspect archive'], handoff: ['Read state and manifest first'],
  };
  const options = {
    projectRoot, outputRoot, context, label: 'test', now: new Date('2026-10-18T09:10:11.123Z'),
    checkRunner: () => [{ command: 'synthetic test', status: 'passed', duration_ms: 1, summary: 'Fixture only; app checks not executed' }],
  };
  return { ...options, options };
}

test('ZIP restores exact source bytes, self-contained context and all manifest hashes', () => {
  const { options, projectRoot } = fixture();
  const result = createSnapshot(options);
  const entries = readZip(readFileSync(result.archive));
  assert.deepEqual(entries.get('project_snapshot/src/main.ts'), readFileSync(path.join(projectRoot, 'src/main.ts')));
  assert.equal(verifySnapshot(result.archive).status, 'passed');
  for (const name of ['PROJECT_STATE.md', 'README_FOR_CHATGPT.md', 'REPRO_STEPS.md', 'SNAPSHOT_METADATA.json', 'CHECKS.json', 'MANIFEST.json', 'PROJECT_TREE.txt']) {
    assert.ok(entries.has('project_snapshot/' + name));
    assert.ok(existsSync(path.join(result.directory, name)));
  }
  const metadata = JSON.parse(entries.get('project_snapshot/SNAPSHOT_METADATA.json'));
  assert.equal(metadata.created_at_local, '2026-10-18T12:10:11.123+03:00');
  assert.equal(metadata.project.version, '0.1.0');
});

test('private/generated files and existing snapshots never enter a later archive', () => {
  const { options, projectRoot } = fixture();
  for (const name of ['.env', 'src/.env.local', 'src/private.key', 'src/cache.tsbuildinfo', 'src/nested/node_modules/extra.js', 'dist/app.js', 'node_modules/lib.js']) {
    const target = path.join(projectRoot, name);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, 'private material excluded by path');
  }
  const first = createSnapshot(options);
  const firstHash = sha256(readFileSync(first.archive));
  const second = createSnapshot(options);
  assert.notEqual(first.directory, second.directory);
  assert.equal(sha256(readFileSync(first.archive)), firstHash);
  const names = [...readZip(readFileSync(second.archive)).keys()];
  assert.ok(!names.some((name) => /\.env|node_modules|dist\/|\.zip$|\.key$|tsbuildinfo/.test(name)));
  assert.equal(JSON.parse(readFileSync(path.join(options.outputRoot, 'LATEST.json'))).directory, second.directory);
});

test('a newly initialized main records an unborn commit honestly and retains Git attributes', () => {
  const { options, projectRoot } = fixture();
  assert.equal(spawnSync('git', ['init', '--initial-branch=main'], { cwd: projectRoot, windowsHide: true }).status, 0);
  writeFileSync(path.join(projectRoot, '.gitattributes'), '* text=auto eol=lf\n');
  const snapshot = createSnapshot(options);
  const entries = readZip(readFileSync(snapshot.archive));
  const metadata = JSON.parse(entries.get('project_snapshot/SNAPSHOT_METADATA.json'));
  assert.equal(metadata.git.available, true);
  assert.equal(metadata.git.branch, 'main');
  assert.equal(metadata.git.commit, null);
  assert.equal(entries.get('project_snapshot/.gitattributes').toString(), '* text=auto eol=lf\n');
});

test('credential findings abort before writing an archive without leaking values in errors', () => {
  for (const content of [
    ['sk-', 'a'.repeat(28)].join(''),
    JSON.stringify({ ['pass' + 'word']: 'sensitive' + 'value' }),
  ]) {
    const { options, projectRoot, outputRoot } = fixture();
    writeFileSync(path.join(projectRoot, 'src/leak.ts'), content);
    assert.throws(() => createSnapshot(options), (error) => error.message.includes('Snapshot blocked') && !error.message.includes(content));
    assert.ok(!existsSync(outputRoot));
  }
});

test('lexer token identifiers do not masquerade as credentials but long token values are blocked', () => {
  assert.deepEqual(scanSecrets(Buffer.from(JSON.stringify({ token: 'attribute.value', foreground: 'b2ce95' }))), []);
  for (const name of ['attribute.value.number', 'attribute.value.unit']) {
    assert.deepEqual(scanSecrets(Buffer.from(JSON.stringify({ token: name, foreground: '086640' }))), []);
    assert.deepEqual(scanSecrets(Buffer.from(JSON.stringify({ token: name }))), ['credential_assignment']);
  }
  assert.deepEqual(scanSecrets(Buffer.from(JSON.stringify({ ['to' + 'ken']: 'a'.repeat(32), foreground: '086640' }))), ['credential_assignment']);
  assert.deepEqual(scanSecrets(Buffer.from(JSON.stringify({ ['to' + 'ken']: 'a'.repeat(32) }))), ['credential_assignment']);
});

test('rejects internal or ancestor output directories and incomplete handoff context', () => {
  const { options, projectRoot } = fixture();
  assert.throws(() => createSnapshot({ ...options, outputRoot: path.join(projectRoot, 'snapshots') }), /separate directory/);
  assert.throws(() => createSnapshot({ ...options, outputRoot: path.dirname(projectRoot) }), /separate directory/);
  assert.throws(() => createSnapshot({ ...options, context: { stage: 'missing details' } }), /non-empty string array/);
});

test('symlinks and junctions cannot pull files outside the project into the archive', () => {
  const { options, projectRoot, outputRoot } = fixture();
  const external = path.join(path.dirname(projectRoot), 'private');
  mkdirSync(external);
  writeFileSync(path.join(external, 'private.txt'), 'outside project');
  symlinkSync(external, path.join(projectRoot, 'src', 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => createSnapshot(options), /Symlinks\/junctions/);
  assert.ok(!existsSync(outputRoot));
});

test('corrupted ZIP content fails verification', () => {
  const { options } = fixture();
  const result = createSnapshot(options);
  const archive = readFileSync(result.archive);
  const dataStart = 30 + archive.readUInt16LE(26);
  archive[dataStart + 2] ^= 0xff;
  writeFileSync(result.archive, archive);
  assert.throws(() => verifySnapshot(result.archive));
});

test('source changes during validation abort and failed checks are recorded honestly', () => {
  const { options, projectRoot, outputRoot } = fixture();
  assert.throws(() => createSnapshot({
    ...options,
    checkRunner: () => { writeFileSync(path.join(projectRoot, 'src/main.ts'), 'changed'); return options.checkRunner(); },
  }), /Source files changed/);
  assert.ok(!existsSync(outputRoot));
  const result = createSnapshot({ ...options, checkRunner: () => [{ command: 'synthetic failure', status: 'failed', duration_ms: 1, summary: 'Deliberate test failure' }] });
  assert.equal(result.metadata.checks_passed, false);
  assert.match(readFileSync(path.join(result.directory, 'PROJECT_STATE.md'), 'utf8'), /FAILED/);
});

test('real source policy includes scripts and blocks unreviewed binary files', () => {
  const { projectRoot } = fixture();
  mkdirSync(path.join(projectRoot, 'scripts'));
  writeFileSync(path.join(projectRoot, 'scripts', 'task.mjs'), 'export const value = 1;');
  assert.ok(collectSources(projectRoot).files.has('scripts/task.mjs'));
  writeFileSync(path.join(projectRoot, 'src', 'opaque.bin'), Buffer.from([0, 1, 2]));
  assert.throws(() => collectSources(projectRoot), /Unreviewed source file type/);
});

test('Android sources restore while APKs, SDK paths, signing material and build caches stay out', () => {
  const { projectRoot } = fixture();
  for (const [relative, content] of Object.entries({
    'android/settings.gradle': "rootProject.name='Synthetic'",
    'android/app/src/main/AndroidManifest.xml': '<manifest/>',
    'android/app/src/main/java/Synthetic.java': 'class Synthetic {}',
    'android/gradle.properties': 'android.useAndroidX=true',
    'android/local.properties': 'sdk.dir=synthetic-local-sdk',
    'android/signing.properties': 'synthetic signing config',
    'android/debug.keystore': 'synthetic private binary',
    'android/app/build/outputs/app.apk': 'synthetic build',
    'android/app.apk': 'synthetic build',
    'android/.gradle/cache.txt': 'synthetic cache',
  })) {
    mkdirSync(path.dirname(path.join(projectRoot, relative)), { recursive: true });
    writeFileSync(path.join(projectRoot, relative), content);
  }
  const { files } = collectSources(projectRoot);
  for (const relative of ['settings.gradle', 'app/src/main/AndroidManifest.xml', 'app/src/main/java/Synthetic.java', 'gradle.properties']) assert.ok(files.has('android/' + relative));
  for (const relative of ['local.properties', 'signing.properties', 'debug.keystore', 'app/build/outputs/app.apk', 'app.apk', '.gradle/cache.txt']) assert.ok(!files.has('android/' + relative));
});

test('snapshot implementation is included while backup directories and archives stay excluded', () => {
  const { options, projectRoot } = fixture();
  const project = JSON.parse(readFileSync(path.join(projectRoot, 'package.json')));
  project.scripts = { snapshot: 'node scripts/snapshots/snapshot.mjs' };
  writeFileSync(path.join(projectRoot, 'package.json'), JSON.stringify(project));
  for (const name of REQUIRED_SNAPSHOT_TOOLS) {
    mkdirSync(path.dirname(path.join(projectRoot, name)), { recursive: true });
    writeFileSync(path.join(projectRoot, name), 'export const synthetic = true;');
  }
  mkdirSync(path.join(projectRoot, 'src/snapshots'), { recursive: true });
  writeFileSync(path.join(projectRoot, 'src/snapshots/old.json'), '{}');
  writeFileSync(path.join(projectRoot, 'scripts/snapshots/old.zip'), 'excluded backup');
  const result = createSnapshot(options);
  const entries = readZip(readFileSync(result.archive));
  for (const name of REQUIRED_SNAPSHOT_TOOLS) assert.ok(entries.has('project_snapshot/' + name));
  assert.ok(!entries.has('project_snapshot/src/snapshots/old.json'));
  assert.ok(!entries.has('project_snapshot/scripts/snapshots/old.zip'));
});

test('configured snapshot command cannot ship without its implementation', () => {
  const { options, projectRoot } = fixture();
  writeFileSync(path.join(projectRoot, 'package.json'), JSON.stringify({ version: '0.2.0', scripts: { snapshot: 'node scripts/snapshots/snapshot.mjs' } }));
  assert.throws(() => createSnapshot(options), /Required snapshot tool is missing/);
});

test('verification rejects a historically incomplete ZIP even with matching hashes', () => {
  const { options } = fixture();
  const result = createSnapshot(options);
  const entries = readZip(readFileSync(result.archive));
  const projectName = 'project_snapshot/package.json';
  const project = JSON.parse(entries.get(projectName));
  project.scripts = { snapshot: 'node scripts/snapshots/snapshot.mjs' };
  const data = Buffer.from(JSON.stringify(project));
  entries.set(projectName, data);
  const manifestName = 'project_snapshot/MANIFEST.json';
  const manifest = JSON.parse(entries.get(manifestName));
  Object.assign(manifest.files.find((file) => file.relative_path === 'package.json'), { size: data.length, sha256: sha256(data) });
  entries.set(manifestName, Buffer.from(JSON.stringify(manifest)));
  writeFileSync(result.archive, createZip(entries, options.now));
  assert.throws(() => verifySnapshot(result.archive), /Required snapshot tool is missing from ZIP/);
});

test('recognizes public OAuth endpoints while scanning neighboring assignments', () => {
  const github = 'https://github.com/login/oauth/' + 'access_token';
  const discord = 'https://discord.com/api/oauth2/token';
  const endpoints = `provider === 'github' ? '${github}' : '${discord}'`;
  assert.deepEqual(scanSecrets(Buffer.from(endpoints)), []);
  const assignment = ['client_secret', '='].join(' ') + JSON.stringify('arbitrary-test-value');
  assert.deepEqual(scanSecrets(Buffer.from(endpoints + '\n' + assignment)), ['credential_assignment']);
});
