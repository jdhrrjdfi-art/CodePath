import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { collectSources, REQUIRED_SNAPSHOT_TOOLS, ROOT_FILES, scanSecrets, SOURCE_DIRS } from './policy.mjs';
import { createZip, readZip } from './zip.mjs';
import { runChecks } from './checks.mjs';
import { workspaceDirectory } from '../workspace-paths.mjs';

export const CONTEXT_FIELDS = ['stage', 'implemented', 'changes', 'decisions', 'working', 'notWorking', 'bugs', 'limitations', 'validationNotes', 'nextSteps', 'handoff'];
export const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const json = (value) => Buffer.from(JSON.stringify(value, null, 2) + '\n');

export function validateContext(context) {
  if (!context || typeof context !== 'object' || typeof context.stage !== 'string' || !context.stage.trim()) throw new Error('Context needs a non-empty stage.');
  for (const key of CONTEXT_FIELDS.filter((field) => field !== 'stage')) {
    if (!Array.isArray(context[key]) || !context[key].length || context[key].some((value) => typeof value !== 'string' || !value.trim())) throw new Error('Context needs a non-empty string array: ' + key);
  }
  const findings = scanSecrets(json(context));
  if (findings.length) throw new Error('Context contains possible credentials; values are not printed.');
}

function isWithin(parent, target) {
  const relative = path.relative(parent, target);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

function resolvePhysical(target) {
  if (existsSync(target)) return realpathSync(target);
  const parent = path.dirname(target);
  if (parent === target) throw new Error('Cannot resolve output root.');
  return path.join(resolvePhysical(parent), path.basename(target));
}

function gitMetadata(projectRoot) {
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: projectRoot, encoding: 'utf8', windowsHide: true });
  const normalizedTop = path.resolve(top.stdout.trim());
  const matchesRoot = process.platform === 'win32' ? normalizedTop.toLowerCase() === projectRoot.toLowerCase() : normalizedTop === projectRoot;
  if (top.status !== 0 || !matchesRoot) return { available: false, branch: null, commit: null, reason: 'Project is not an independent Git repository.' };
  const value = (args) => spawnSync('git', args, { cwd: projectRoot, encoding: 'utf8', windowsHide: true }).stdout.trim();
  return { available: true, branch: value(['branch', '--show-current']), commit: value(['rev-parse', '--verify', 'HEAD']) || null, status: value(['status', '--porcelain', '--untracked-files=normal']) };
}

function moscowTime(date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'longOffset',
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}.${String(date.getUTCMilliseconds()).padStart(3, '0')}${parts.timeZoneName.replace('GMT', '')}`;
}

function section(title, values) {
  return '## ' + title + '\n\n' + values.map((value) => '- ' + value).join('\n') + '\n\n';
}

function stateDocument(context, metadata, checks) {
  let document = '# CodePath — состояние разработки\n\n';
  document += '- Этап: ' + context.stage + '\n- Версия: ' + metadata.project.version;
  document += '\n- Создан: ' + metadata.created_at_local + ' (Europe/Moscow)';
  document += '\n- UTC: ' + metadata.created_at_utc + '\n- Тип: ' + metadata.phase;
  document += '\n- Git: ' + (metadata.git.available ? metadata.git.branch + ' / ' + metadata.git.commit : 'не инициализирован; branch/commit отсутствуют') + '\n\n';
  const titles = {
    implemented: 'Что уже реализовано', changes: 'Изменённые файлы и компоненты',
    decisions: 'Принятые решения и причины', working: 'Что работает',
    notWorking: 'Что не реализовано или не работает', bugs: 'Известные баги',
    limitations: 'Ограничения и границы безопасности', validationNotes: 'Контекст проверок',
    nextSteps: 'Что делать дальше', handoff: 'Инструкции следующему ИИ',
  };
  for (const [key, title] of Object.entries(titles)) document += section(title, context[key]);
  document += '## Фактические проверки этого снапшота\n\n';
  document += checks.map((check) => '- ' + check.command + ': ' + check.status.toUpperCase() + '; ' + check.summary + '; ' + check.duration_ms + ' ms.').join('\n') + '\n\n';
  document += 'Полный перечень файлов и SHA-256 — MANIFEST.json. Содержимое исходников сохраняется побайтно, без замены строк. Среда браузера, IndexedDB, зависимости и секреты не входят в резервную копию.\n';
  return document;
}

export function verifySnapshot(archivePath) {
  const buffer = readFileSync(archivePath);
  const entries = readZip(buffer);
  const manifestData = entries.get('project_snapshot/MANIFEST.json');
  if (!manifestData) throw new Error('ZIP manifest is missing.');
  const manifest = JSON.parse(manifestData);
  const project = JSON.parse(entries.get('project_snapshot/package.json'));
  if (project.scripts?.snapshot === 'node scripts/snapshots/snapshot.mjs') {
    for (const name of REQUIRED_SNAPSHOT_TOOLS) if (!entries.has('project_snapshot/' + name)) throw new Error('Required snapshot tool is missing from ZIP: ' + name);
  }
  const actualNames = [...entries.keys()].filter((name) => name !== 'project_snapshot/MANIFEST.json').sort();
  const expectedNames = manifest.files.map((file) => 'project_snapshot/' + file.relative_path).sort();
  if (manifest.file_count !== manifest.files.length || JSON.stringify(actualNames) !== JSON.stringify(expectedNames)) throw new Error('Manifest file set mismatch.');
  for (const file of manifest.files) {
    const data = entries.get('project_snapshot/' + file.relative_path);
    if (data.length !== file.size || sha256(data) !== file.sha256) throw new Error('Manifest hash/size mismatch: ' + file.relative_path);
    if (scanSecrets(data).length || (file.category === 'source' && !file.source_unchanged)) throw new Error('Unsafe snapshot file: ' + file.relative_path);
  }
  return { status: 'passed', file_count: manifest.file_count, archive_sha256: sha256(buffer), archive_bytes: buffer.length, checked: ['ZIP central/local headers', 'safe relative names', 'CRC32', 'manifest file set', 'SHA-256', 'secret scan'] };
}

export function createSnapshot({ projectRoot, outputRoot, context, label, phase = 'after-stage', checkRunner = runChecks, now = new Date() }) {
  projectRoot = realpathSync(projectRoot);
  outputRoot = resolvePhysical(path.resolve(outputRoot ?? workspaceDirectory(projectRoot, 'snapshots')));
  if (isWithin(projectRoot, outputRoot) || isWithin(outputRoot, projectRoot)) throw new Error('Snapshots must use a separate directory outside and not above the source project.');
  if (!['after-stage', 'before-architecture'].includes(phase)) throw new Error('Unknown snapshot phase.');
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(label ?? '')) throw new Error('Use a short lowercase ASCII label, for example initial-mvp.');
  validateContext(context);
  const initial = collectSources(projectRoot);
  const project = JSON.parse(initial.files.get('package.json'));
  if (typeof project.version !== 'string' || !/^[\w.+-]+$/.test(project.version)) throw new Error('Invalid project version.');
  const checks = checkRunner(projectRoot);
  if (!Array.isArray(checks) || !checks.length || checks.some((check) => !['passed', 'failed', 'not_run'].includes(check.status) || typeof check.command !== 'string' || typeof check.summary !== 'string')) throw new Error('Invalid check report.');
  const final = collectSources(projectRoot);
  if (initial.files.size !== final.files.size || [...initial.files].some(([name, data]) => !final.files.get(name)?.equals(data))) throw new Error('Source files changed during checks. Finish changes and rebuild the snapshot.');
  const createdAt = new Date();
  const local = moscowTime(now);
  const snapshotId = local.slice(0, 23).replace('T', '_').replaceAll(':', '-') + '_MSK_v' + project.version + '_' + label + '_' + randomUUID().slice(0, 8);
  const metadata = {
    schema_version: 1, snapshot_id: snapshotId, phase,
    created_at_utc: now.toISOString(), created_at_local: local, timezone: 'Europe/Moscow',
    packaged_at_utc: createdAt.toISOString(), project: { name: project.name, version: project.version },
    git: gitMetadata(projectRoot), source_root: '<PROJECT_ROOT>', source_bytes_preserved: true,
    context_stage: context.stage, checks_passed: checks.every((check) => check.status === 'passed'),
    source_file_count: final.files.size,
  };
  const files = new Map(final.files);
  const generated = new Set();
  const add = (name, value) => { files.set(name, Buffer.isBuffer(value) ? value : Buffer.from(value)); generated.add(name); };
  add('SNAPSHOT_METADATA.json', json(metadata));
  add('CHECKS.json', json({ generated_at_utc: createdAt.toISOString(), checks, raw_output_included: false }));
  add('PROJECT_STATE.md', stateDocument(context, metadata, checks));
  add('README_FOR_CHATGPT.md', '# CodePath — передача контекста\n\nНачните с PROJECT_STATE.md: он самодостаточен и содержит состояние, решения, ограничения, проверки и инструкции следующему ИИ.\n\nВерсия: ' + project.version + '. Создан: ' + local + '.\n\nВ ZIP лежит project_snapshot/ с исходниками, lockfile, тестами и документами. Это восстанавливаемая копия исходников, но не резервная копия пользовательского IndexedDB.\n\nСначала прочитайте AGENTS.md, PROJECT_STATE.md, README.md, SNAPSHOT_METADATA.json, CHECKS.json и MANIFEST.json. Правила снапшотов — docs/SNAPSHOTS.md. Не заменяйте существующий рабочий проект поверх его изменений: распаковывайте в новую пустую папку.\n\nДо открытия проекта проверьте SHA256SUMS.txt. После распаковки выполните node scripts/snapshots/verify.mjs /путь/к/project_snapshot.zip. Затем npm ci и проверки из REPRO_STEPS.md. Скрипты пакета проверены для этого снапшота; перед запуском незнакомой копии изучите их.\n');
  add('REPRO_STEPS.md', '# Восстановление и проверка\n\n1. Сверьте SHA-256 ZIP с SHA256SUMS.txt (PowerShell: Get-FileHash -Algorithm SHA256).\n2. Распакуйте ZIP в новую пустую директорию. Исходники находятся в project_snapshot/.\n3. Прочитайте AGENTS.md и PROJECT_STATE.md, затем откройте терминал в project_snapshot/.\n4. Требуется Node.js >=22.12 и npm. Выполните npm ci.\n5. Выполните npm run typecheck, npm test, npm run build, npm run test:e2e, npm run test:snapshots.\n6. Для e2e нужен Google Chrome; fallback для Chromium описан в README.md.\n7. npm run dev открывает приложение на http://127.0.0.1:5173/. Порт 5173 должен быть свободен или обслуживать именно эту копию.\n8. Безопасная проверка ZIP не требует установки зависимостей: node scripts/snapshots/verify.mjs /полный/путь/к/project_snapshot.zip.\n\nДля npm ci нужен доступ к реестру npm. Ключи API не нужны. История браузера и IndexedDB исходного устройства не восстанавливаются.\n');
  add('SANITIZATION_REPORT.md', '# Политика отбора и секретов\n\nФормат основан на DZ: project_snapshot/, README_FOR_CHATGPT.md, SNAPSHOT_METADATA.json, MANIFEST.json, PROJECT_TREE.txt, REPRO_STEPS.md, SANITIZATION_REPORT.md и SECURITY_FINDINGS.md.\n\nВ отличие от обзорного DZ-экспорта, исходники здесь не переписываются: SHA-256 относится к оригинальным байтам. При подозрении на секрет сборка блокируется. Сначала положительный список путей, затем исключения и сканирование; симлинки и junction в выбранных исходниках запрещены. Автоскан — эвристика, не гарантия обнаружения любых персональных данных или обфусцированных секретов. Проверяйте новые разрешённые каталоги и бинарные ресурсы вручную перед добавлением.\n\nРазрешённые корневые файлы: ' + ROOT_FILES.join(', ') + '.\nРазрешённые каталоги: ' + SOURCE_DIRS.join(', ') + '.\n\nНе включаются node_modules, dist/build, кэши, артефакты тестов, .git, .env и его варианты (кроме проверенного .env.example), локальные базы, логи, ключи, архивы, учётные данные и пользовательские данные браузера. Корневые файлы вне allow-list не копируются.\n\nИсключения внутри разрешённых деревьев:\n' + (final.excluded.length ? final.excluded.map((entry) => '- ' + entry.path + ': ' + entry.reason).join('\n') : '- Не обнаружены.') + '\n');
  add('SECURITY_FINDINGS.md', '# Проверка секретов\n\nPASS: известных признаков секретов в выбранных исходниках и документах не обнаружено. Значения не печатаются в диагностике. При находке ZIP не создаётся. Это эвристическая проверка; её границы описаны в SANITIZATION_REPORT.md.\n');
  add('PROJECT_TREE.txt', [...files.keys(), 'PROJECT_TREE.txt', 'MANIFEST.json'].sort().join('\n') + '\n');
  const manifest = {
    schema_version: 1, created_at_utc: now.toISOString(), root: '<PROJECT_ROOT>', file_count: files.size,
    files: [...files].sort(([first], [second]) => first.localeCompare(second, 'en')).map(([name, data]) => ({
      relative_path: name, size: data.length, sha256: sha256(data),
      category: generated.has(name) ? 'snapshot_control_document' : 'source',
      source_unchanged: !generated.has(name),
    })),
  };
  add('MANIFEST.json', json(manifest));
  for (const [name, data] of files) if (scanSecrets(data).length) throw new Error('Snapshot control/source scan blocked: ' + name);
  const entries = new Map([...files].sort(([first], [second]) => first.localeCompare(second, 'en')).map(([name, data]) => ['project_snapshot/' + name, data]));
  const archive = createZip(entries, now);
  mkdirSync(outputRoot, { recursive: true });
  if (realpathSync(outputRoot) !== outputRoot || isWithin(projectRoot, realpathSync(outputRoot))) throw new Error('Output location changed during creation.');
  const directory = path.join(outputRoot, snapshotId);
  mkdirSync(directory);
  const archivePath = path.join(directory, 'project_snapshot.zip');
  writeFileSync(archivePath, archive, { flag: 'wx' });
  const validation = verifySnapshot(archivePath);
  for (const name of generated) writeFileSync(path.join(directory, name), files.get(name), { flag: 'wx' });
  writeFileSync(path.join(directory, 'SHA256SUMS.txt'), validation.archive_sha256 + '  project_snapshot.zip\n', { flag: 'wx' });
  writeFileSync(path.join(directory, 'MANIFEST_VALIDATION_REPORT.json'), json(validation), { flag: 'wx' });
  writeFileSync(path.join(directory, 'COMPLETE.json'), json({ snapshot_id: snapshotId, completed_at_utc: new Date().toISOString(), archive_sha256: validation.archive_sha256 }), { flag: 'wx' });
  const latestTemporary = path.join(outputRoot, '.LATEST-' + randomUUID() + '.json');
  writeFileSync(latestTemporary, json({ snapshot_id: snapshotId, directory, archive: archivePath, archive_sha256: validation.archive_sha256 }), { flag: 'wx' });
  renameSync(latestTemporary, path.join(outputRoot, 'LATEST.json'));
  return { directory, archive: archivePath, metadata, validation };
}

function main() {
  const args = process.argv.slice(2);
  if (args.length % 2 !== 0) throw new Error('Options use --label value, --phase value and --context relative-path.');
  const options = Object.fromEntries(Array.from({ length: args.length / 2 }, (_, index) => [args[index * 2], args[index * 2 + 1]]));
  if (Object.keys(options).some((key) => !['--label', '--phase', '--context'].includes(key))) throw new Error('Unknown snapshot option.');
  const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const contextPath = path.resolve(projectRoot, options['--context'] ?? 'docs/SNAPSHOT_CONTEXT.json');
  if (!isWithin(projectRoot, contextPath) || !isWithin(realpathSync(projectRoot), realpathSync(contextPath)) || !lstatSync(contextPath).isFile() || lstatSync(contextPath).isSymbolicLink()) throw new Error('Context must be a regular project file.');
  const context = JSON.parse(readFileSync(contextPath, 'utf8'));
  const result = createSnapshot({ projectRoot, context, label: options['--label'], phase: options['--phase'] });
  console.log(JSON.stringify({ directory: result.directory, archive: result.archive, sha256: result.validation.archive_sha256, checks_passed: result.metadata.checks_passed }, null, 2));
  if (!result.metadata.checks_passed) process.exitCode = 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error('Snapshot failed: ' + error.message); process.exitCode = 1; }
}
