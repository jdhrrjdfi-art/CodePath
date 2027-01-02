import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const ROOT_FILES = [
  'package.json', 'package-lock.json', 'index.html', 'tsconfig.json',
  'vite.config.ts', 'vitest.config.ts', 'playwright.config.ts',
  'README.md', 'CONTRIBUTING.md', 'LICENSE', 'AGENTS.md', 'BUGS.md', '.gitignore', '.gitattributes', '.env.example',
];
export const SOURCE_DIRS = ['src', 'public', 'tests', 'scripts', 'docs', 'server', 'workers', '.github', 'android', '.agents', '.specify'];
export const REQUIRED_SNAPSHOT_TOOLS = ['snapshot.mjs', 'policy.mjs', 'zip.mjs', 'checks.mjs', 'verify.mjs', 'snapshot.test.mjs'].map((name) => 'scripts/snapshots/' + name);
const excludedDirectories = new Set([
  'node_modules', 'dist', 'build', 'coverage', '.git', '.cache', '.vite',
  'test-results', 'playwright-report', 'snapshots', 'forchatgpt',
  'codepathai-snapshots', 'data', 'logs', 'backups', 'artifacts', '.secrets', '.gradle', '.idea', 'captures',
]);
const privateName = /(^|[._-])(credentials?|secrets?|passwords?|tokens?|auth[-_]?state|storage[-_]?state)([._-]|$)/i;
const excludedSuffix = /\.(zip|7z|tar|gz|log|local|tsbuildinfo|map|db|sqlite3?|pem|key|p12|pfx|exe|dll|bak|apk|aab|aar|dex|class|jks|keystore|gguf|so|o|a)$/i;
const binaryAssets = /\.(png|jpe?g|webp|gif|ico|woff2?|ttf)$/i;
const textExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.html', '.svg', '.json', '.md', '.txt', '.yaml', '.yml', '.toml', '.ps1', '.bat', '.sh', '.py', '.gradle', '.properties', '.java', '.cs', '.xml', '.cpp', '.h']);
const secretPatterns = [
  ['private_key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ['provider_key', /\bsk-[A-Za-z0-9_-]{20,}\b/],
  ['github_token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/],
  ['telegram_token', /\b\d{8,12}:[A-Za-z0-9_-]{30,}\b/],
  ['cloud_access_key', /\bAKIA[A-Z0-9]{16}\b/],
  ['url_credentials', /[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/i],
  ['bearer_value', /\bBearer\s+[A-Za-z0-9._~-]{16,}/i],
];

export function scanSecrets(data) {
  const text = data.toString('utf8');
  const findings = secretPatterns.filter(([, pattern]) => pattern.test(text)).map(([category]) => category);
  const assignments = /\b([\w-]*(?:api[_-]?key|access[_-]?token|token|password|passwd|client[_-]?secret|secret))["']?\s*[:=]\s*["']([^"'\r\n]{4,})["']/gi;
  for (const match of text.matchAll(assignments)) {
    const value = match[2];
    // A ternary between the two OAuth token endpoints contains no assignment.
    if (match[1] === 'access_token' && value === 'https://discord.com/api/oauth2/token' &&
        text.slice(0, match.index).endsWith("'https://github.com/login/oauth/")) continue;
    if (match[1].toLowerCase() === 'token' && value.length < 20) continue;
    // These public Monaco lexer names describe CSS highlighting, not authentication.
    // Require the adjacent foreground property; other assignments remain blocked.
    if (match[1].toLowerCase() === 'token' && ['attribute.value.number','attribute.value.unit'].includes(value) &&
        /^\s*,\s*["']?foreground["']?\s*:\s*["'][0-9a-f]{6}["']/i.test(text.slice(match.index + match[0].length))) continue;
    if (!/^(?:<[^>]+>|YOUR[_ -].*|REPLACE[_ -].*|CHANGEME|example|placeholder|\$\{[^}]+\})$/i.test(value)) findings.push('credential_assignment');
  }
  return [...new Set(findings)];
}

export function excludedReason(relative) {
  const parts = relative.replaceAll('\\', '/').split('/');
  if (parts.some((part, index) => excludedDirectories.has(part.toLowerCase()) && !(part === 'snapshots' && index === 1 && parts[0] === 'scripts'))) return 'generated_or_private_directory';
  const name = parts.at(-1);
  if (/^\.env(?:\.|$)/i.test(name) && name !== '.env.example') return 'environment_file';
  if (['local.properties', 'keystore.properties', 'signing.properties'].includes(name.toLowerCase())) return 'environment_or_signing_file';
  if ((privateName.test(name) && relative !== 'workers/migrations/0003_account_ai_credentials.sql') || ['.npmrc', '.pypirc', '.netrc', 'id_rsa', 'id_ed25519'].includes(name.toLowerCase())) return 'credential_file';
  if (excludedSuffix.test(name)) return 'generated_or_private_file';
  return null;
}

export function isWorkerMigration(relative) {
  return /^workers\/migrations\/\d{4}_[a-z_]+\.sql$/.test(relative);
}

export function collectSources(projectRoot) {
  const files = new Map();
  const excluded = [];
  let totalBytes = 0;
  function visit(relative, required = false) {
    const reason = excludedReason(relative);
    if (reason) { excluded.push({ path: relative, reason }); return; }
    const fullPath = path.join(projectRoot, relative);
    let info;
    try { info = lstatSync(fullPath); }
    catch (error) { if (error.code === 'ENOENT' && !required) return; throw error; }
    if (info.isSymbolicLink()) throw new Error('Symlinks/junctions are not allowed in snapshot sources: ' + relative);
    if (info.isDirectory()) {
      for (const name of readdirSync(fullPath).sort()) visit(relative + '/' + name);
      return;
    }
    if (!info.isFile()) throw new Error('Unsupported source entry: ' + relative);
    const isBinary = binaryAssets.test(relative);
    if (!ROOT_FILES.includes(relative) && relative !== 'public/_headers' && !isWorkerMigration(relative) && !textExtensions.has(path.extname(relative).toLowerCase()) && !isBinary && path.basename(relative) !== '.gitignore') {
      throw new Error('Unreviewed source file type; update the snapshot allow-list explicitly: ' + relative);
    }
    if (isBinary && !relative.startsWith('public/')) throw new Error('Binary assets are allowed only in public/: ' + relative);
    if (info.size > 10 * 1024 * 1024) throw new Error('Source exceeds the 10 MiB limit: ' + relative);
    const data = readFileSync(fullPath);
    const findings = scanSecrets(data);
    if (findings.length) throw new Error('Snapshot blocked: ' + relative + ' (' + findings.join(', ') + '). Values are not printed.');
    totalBytes += data.length;
    if (totalBytes > 100 * 1024 * 1024) throw new Error('Snapshot exceeds the 100 MiB source limit.');
    files.set(relative, data);
  }
  for (const name of ROOT_FILES) visit(name, name === 'package.json' || name === 'package-lock.json');
  for (const directory of SOURCE_DIRS) visit(directory, directory === 'src');
  const project = JSON.parse(files.get('package.json'));
  if (project.scripts?.snapshot === 'node scripts/snapshots/snapshot.mjs') {
    for (const name of REQUIRED_SNAPSHOT_TOOLS) if (!files.has(name)) throw new Error('Required snapshot tool is missing from sources: ' + name);
  }
  return { files: new Map([...files].sort(([first], [second]) => first.localeCompare(second, 'en'))), excluded };
}
