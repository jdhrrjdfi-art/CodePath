import path from 'node:path';
import { statSync } from 'node:fs';

// A moved checkout keeps the same external data; explicit overrides always win.
export function workspaceDirectory(projectRoot, kind, environment = process.env) {
  const definitions = {
    resources: ['CODEPATH_NATIVE_RESOURCES', 'native-resources', 'CodePathAI-native-resources'],
    snapshots: ['CODEPATH_SNAPSHOT_ROOT', 'snapshots', 'CodePathAI-snapshots'],
    builds: ['CODEPATH_BUILD_ROOT', 'builds', 'CodePathAI-builds'],
  };
  const definition = definitions[kind];
  if (!definition) throw new Error('Unknown workspace directory');
  const [variable, modern, legacy] = definition;
  if (environment[variable]?.trim()) return path.resolve(projectRoot, environment[variable]);
  const parent = path.dirname(path.resolve(projectRoot));
  const candidates = [legacy, modern].map(name => path.join(parent, name));
  return candidates.find(directory => {
    try { return statSync(directory).isDirectory(); } catch { return false; }
  }) ?? candidates[0];
}
