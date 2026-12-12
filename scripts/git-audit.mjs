import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { excludedReason, isWorkerMigration, ROOT_FILES, scanSecrets, SOURCE_DIRS } from './snapshots/policy.mjs';

export function auditFile(relative, bytes, mode = '100644') {
  const normalized = relative.replaceAll('\\', '/');
  if (normalized.startsWith('/') || normalized.split('/').some(part => part === '..' || !part)) return ['unsafe_path'];
  if (!['100644', '100755'].includes(mode)) return ['unsupported_git_entry'];
  const blocked = excludedReason(normalized);
  if (blocked) return [blocked];
  if (/\.(?:safetensors|onnx|pt|pth|tmp)$/i.test(normalized) || /(^|\/)(?:motion-target-results|[^/]*-target-results|\.cxx)(\/|$)/i.test(normalized)) return ['generated_or_model_file'];
  if (!ROOT_FILES.includes(normalized) && !SOURCE_DIRS.includes(normalized.split('/')[0])) return ['unreviewed_source_root'];
  const extension = path.extname(normalized).toLowerCase();
  const asset = /\.(?:png|jpe?g|webp|gif|ico|woff2?|ttf)$/i.test(normalized);
  const text = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.html', '.svg', '.json', '.md', '.txt', '.yaml', '.yml', '.toml', '.ps1', '.bat', '.sh', '.py', '.gradle', '.properties', '.java', '.cs', '.xml', '.cpp', '.h'].includes(extension);
  if ((!ROOT_FILES.includes(normalized) && !text && !asset && !isWorkerMigration(normalized) && normalized !== 'public/_headers' && path.basename(normalized) !== '.gitignore') || (asset && !normalized.startsWith('public/'))) return ['unreviewed_file_type'];
  if (bytes.length > 10 * 1024 * 1024) return ['file_too_large'];
  return scanSecrets(bytes);
}

export function auditIndex(root, staged = false) {
  function git(parameters) {
    const result = spawnSync('git', parameters, { cwd: root, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
    if (result.error || result.status !== 0) throw new Error('Git audit could not read the index. No file contents are printed.');
    return result.stdout;
  }
  const top = git(['rev-parse', '--show-toplevel']).toString().trim();
  const normalizedTop = path.resolve(top);
  const normalizedRoot = path.resolve(root);
  if ((process.platform === 'win32' ? normalizedTop.toLowerCase() !== normalizedRoot.toLowerCase() : normalizedTop !== normalizedRoot)) throw new Error('Run audit in the project repository root.');
  const entries = git(['ls-files', '--stage', '-z']).toString('utf8').split('\0').filter(Boolean);
  if (!entries.length) throw new Error('The index is empty; stage reviewed sources before auditing.');
  const findings = [];
  let totalBytes = 0;
  for (const entry of entries) {
    const match = /^(\d+) ([a-f0-9]+) (\d)\t([\s\S]+)$/.exec(entry);
    if (!match) throw new Error('Unexpected Git index entry.');
    const [, mode, objectId, stage, relative] = match;
    if (stage !== '0') { findings.push({ path: relative, categories: ['unmerged_entry'] }); continue; }
    const data = git(['cat-file', 'blob', objectId]);
    totalBytes += data.length;
    const categories = auditFile(relative, data, mode);
    if (categories.length) findings.push({ path: relative, categories });
  }
  if (totalBytes > 100 * 1024 * 1024) findings.push({ path: '<index>', categories: ['source_budget_exceeded'] });
  return { scope: staged ? 'staged-index' : 'tracked-index', files: entries.length, bytes: totalBytes, status: findings.length ? 'blocked' : 'passed', findings };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.slice(2).some(argument => argument !== '--staged')) throw new Error('Use node scripts/git-audit.mjs [--staged].');
    const report = auditIndex(process.cwd(), process.argv.includes('--staged'));
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.status === 'passed' ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
