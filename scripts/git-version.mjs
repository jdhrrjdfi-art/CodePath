import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const numericTag = /^((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))\.([1-9]\d*)$/;
const git = (root, args, input) => execFileSync('git', args, {
  cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024, input,
}).trim();

// The fourth number is shared across branches and releases. Never count just
// the parents of HEAD: two parallel commits can have the same ancestor count.
function readTags(root) {
  const byCommit = new Map(), builds = new Set();
  const lines = git(root, ['for-each-ref', '--format=%(refname:strip=2) %(objectname) %(*objectname)', 'refs/tags']);
  let latest = 0, series = '0.0.0';
  for (const line of lines.split('\n')) {
    const [version, object, peeled] = line.trim().split(' ');
    const match = version.match(numericTag);
    if (!match) continue; // Keep existing releases and Android tags independent.
    const build = Number(match[2]), commit = peeled || object;
    if (!Number.isSafeInteger(build) || builds.has(build) || byCommit.has(commit)) {
      throw new Error('Ambiguous CodePath version tag: ' + version);
    }
    builds.add(build);
    if (build > latest) { latest = build; series = match[1]; }
    byCommit.set(commit, { version, commit, build, tagged: true });
  }
  return { byCommit, latest, series };
}

export function versionPlan(root, revisions = ['HEAD']) {
  if (git(root, ['rev-parse', '--is-shallow-repository']) === 'true') {
    throw new Error('Use a full Git history: git fetch --unshallow --tags origin');
  }
  const { byCommit, latest, series } = readTags(root);
  const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  if (!numericTag.test(version + '.1')) throw new Error('Expected major.minor.patch in package.json');
  // A late push from a maintenance branch cannot roll the shared sequence back.
  const base = version.localeCompare(series, 'en', { numeric: true }) < 0 ? series : version;
  const history = git(root, ['rev-list', '--reverse', '--date-order', '--parents', ...revisions]);
  const pending = [];
  for (const line of history.split('\n')) {
    const [commit, ...parents] = line.trim().split(' ');
    let entry = byCommit.get(commit);
    if (!entry) {
      const build = latest + pending.length + 1;
      if (!Number.isSafeInteger(build)) throw new Error('Version counter overflow');
      entry = { version: base + '.' + build, commit, build, tagged: false };
      byCommit.set(commit, entry);
      pending.push(entry);
    }
    if (parents.some(parent => !byCommit.has(parent) || byCommit.get(parent).build >= entry.build)) {
      throw new Error('The version must increase after every parent: ' + commit);
    }
  }
  return { byCommit, pending };
}

export function gitVersion(root = process.cwd(), ref = 'HEAD') {
  const sha = git(root, ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}']);
  const existing = readTags(root).byCommit.get(sha);
  const version = existing ?? versionPlan(root, [sha]).byCommit.get(sha);
  if (!version) throw new Error('No CodePath version for ' + sha);
  return version;
}

export function buildInfo(root = process.cwd()) {
  const source = gitVersion(root);
  const project = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  const androidVersionCode = project.androidVersionCodeBase + source.build;
  if (!Number.isSafeInteger(androidVersionCode) || androidVersionCode < 1 || androidVersionCode > 2100000000) {
    throw new Error('Invalid Android build number');
  }
  return { ...source, androidVersionCode };
}

// Native packaging must describe the same web bundle that actually ships.
export function packagedVersion(root) {
  const bundle = JSON.parse(readFileSync(path.join(root, 'dist', 'version.json'), 'utf8'));
  const source = buildInfo(root);
  if (bundle.version !== source.version || bundle.commit !== source.commit || bundle.androidVersionCode !== source.androidVersionCode) {
    throw new Error('Git revision or version changed during packaging. Rebuild the web assets.');
  }
  return source;
}

export function assignVersions(root, revisions = ['HEAD'], { publish = false } = {}) {
  const { pending } = versionPlan(root, revisions);
  // A transaction of create-only operations cannot move an existing tag.
  if (pending.length) {
    // A rejected push must leave this checkout able to retry the same batch.
    if (publish) {
      git(root, ['push', '--atomic', 'origin', ...pending.map(({ commit, version }) =>
        commit + ':refs/tags/' + version)]);
    }
    git(root, ['update-ref', '--stdin'], pending.map(({ version, commit }) =>
      'create refs/tags/' + version + ' ' + commit + '\n').join(''));
  }
  return pending;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = process.cwd();
  const [arg, ...extra] = process.argv.slice(2);
  if (extra.length) throw new Error('Expected one Git reference or --tag / --publish / --list');
  if (arg === '--tag' || arg === '--publish') {
    if (git(root, ['status', '--porcelain', '--untracked-files=no'])) {
      throw new Error('Commit the working changes before assigning build numbers.');
    }
    const publish = arg === '--publish';
    const added = assignVersions(root, publish ? ['HEAD', '--remotes=origin'] : ['HEAD'], { publish });
    console.log('Assigned ' + added.length + ' commit versions.');
  } else if (arg === '--list') {
    for (const entry of [...readTags(root).byCommit.values()].sort((a, b) => b.build - a.build)) {
      console.log(entry.version + ' ' + entry.commit);
    }
  }
  if (arg !== '--list') {
    const current = gitVersion(root, arg === '--tag' || arg === '--publish' ? 'HEAD' : arg);
    console.log(current.version, current.commit, current.tagged ? '' : '(provisional)');
  }
}
