import { expect, it } from 'vitest';
import { createProject, moveProjectPath, projectPath, validateProject, validateProjectLibrary } from './projects';
import { pythonRunOptions } from '../runtime/python/project-options';
import { decodeDiagnostics, pythonSyntaxSource } from '../runtime/python/diagnostics';

it('rejects traversal, nonportable paths and file/folder collisions before they reach the worker', () => {
  for (const path of ['../main.py', '/main.py', 'C:/main.py', 'a\\b.py', 'a//b.py', './main.py', 'a/../b.py', '']) expect(() => projectPath(path)).toThrow();
  const project = createProject('Тест');
  expect(() => validateProject({ ...project, files: { ...project.files, utils: '' } })).toThrow();
  expect(() => validateProject({ ...project, entry: 'absent.py' })).toThrow();
  expect(() => validateProject({ ...project, id: 123 })).toThrow();
  expect(() => pythonRunOptions({ files: { '../escape.py': 'pass' } })).toThrow();
  expect(() => pythonRunOptions({ stdin: 'x'.repeat(16001) })).toThrow();
});
it('moves nested files and entry paths without dropping source or overwriting occupied paths', () => {
  const project = createProject('Модули');
  const next = moveProjectPath(project, 'utils', 'lib');
  expect(next.files['lib/greeting.py']).toBe(project.files['utils/greeting.py']);
  expect(Object.keys(next.files)).not.toContain('utils/greeting.py');
  expect(next.folders).toEqual(['lib']);
  expect(moveProjectPath(project, 'main.py', 'app/start.py').entry).toBe('app/start.py');
  expect(() => moveProjectPath(project, 'utils', 'utils/nested')).toThrow();
  expect(() => moveProjectPath(project, 'main.py', 'utils/greeting.py')).toThrow();
  expect(() => moveProjectPath(project, 'missing', 'new')).toThrow();
});
it('validates imports and library bounds while retaining all project source and input', () => {
  const project = createProject('Импорт');
  expect(validateProject(JSON.parse(JSON.stringify(project)))).toEqual(project);
  expect(() => validateProjectLibrary({ version: 1, revision: 1, projects: [project, project] })).toThrow();
  expect(() => validateProjectLibrary({ version: 1, revision: -1, projects: [] })).toThrow();
  expect(() => validateProject({ ...project, files: { 'main.py': 'x'.repeat(100001) } })).toThrow();
  expect(pythonRunOptions({ files: project.files, folders: project.folders, stdin: project.stdin, filename: project.entry }).filename).toBe('main.py');
});
it('requires genuine bounded syntax locations in existing project files', () => {
  const files = { 'main.py': 'print(\n' }, row = { file: 'main.py', line: 1, column: 6, message: 'unclosed parenthesis' };
  expect(decodeDiagnostics(JSON.stringify([row]), files)).toEqual([row]);
  for (const changed of [{ file: '../outside.py' }, { line: 100 }, { column: 0 }, { message: 42 }]) expect(() => decodeDiagnostics(JSON.stringify([{ ...row, ...changed }]), files)).toThrow();
  expect(pythonSyntaxSource(['main.py'])).toContain('compile(source.read(), filename, "exec")');
});
