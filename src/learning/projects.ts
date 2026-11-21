import { executionLanguages } from '../content/execution-contract.mjs';
import { executionExamples } from '../content/execution-examples.mjs';
import {projectLanguage} from '../content/project-sync.mjs';
export interface CodeProject {
  language?: string;
  languageTitle?: string;
  id: string;
  name: string;
  entry: string;
  files: Record<string, string>;
  folders: string[];
  stdin: string;
}
export interface ProjectLibrary { version: 1; revision: number; projects: CodeProject[] }
export const emptyProjectLibrary = (): ProjectLibrary => ({ version: 1, revision: 0, projects: [] });
export function projectPath(path: string): string {
  if (typeof path !== 'string' || path.length > 160 || !/^[a-zA-Z0-9_\-./]+$/.test(path) || path.split('/').some(part => !part || part === '.' || part === '..') || path.startsWith('/') || path.includes('\\')) throw new Error('Используй относительный путь без .. и пробелов, например utils/math.py.');
  return path;
}
export function validateProject(value: unknown): CodeProject {
  const p = value as CodeProject;
  if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(p.id) || typeof p.name !== 'string' || !p.name.trim() || p.name.length > 80 || typeof p.stdin !== 'string' || p.stdin.length > 16000 || !Array.isArray(p.folders) || p.folders.length > 80 || !p.files || typeof p.files !== 'object' || Array.isArray(p.files)) throw new Error('Недопустимый проект.');
  const entries = Object.entries(p.files);
  if (!entries.length || entries.length > 80 || entries.some(([path, source]) => !projectPath(path) || typeof source !== 'string' || source.length > 100000) || entries.reduce((sum, [, source]) => sum + source.length, 0) > 500000) throw new Error('Проект: до 80 файлов, 100 000 символов на файл и 500 000 всего.');
  p.folders.forEach(projectPath);
  if (new Set(p.folders).size !== p.folders.length) throw new Error('Папки не должны повторяться.');
  const paths = [...Object.keys(p.files), ...p.folders];
  for (const file of Object.keys(p.files)) if (p.folders.includes(file) || paths.some(path => path.startsWith(file + '/'))) throw new Error('Файл не может одновременно быть папкой.');
  const language = p.language ?? 'python';
  const format = projectLanguage(p);
  if (!projectPath(p.entry) || format.extension && !p.entry.endsWith('.' + format.extension) || !Object.hasOwn(p.files, p.entry)) throw new Error('Выбери существующий входной файл выбранного языка.');
  return { id: p.id, name: p.name.trim(), entry: p.entry, files: Object.fromEntries(entries), folders: [...p.folders], stdin: p.stdin, ...(p.language ? { language } : {}),...(format.custom?{languageTitle:format.title}:{}) };
}
export function validateProjectLibrary(value: unknown): ProjectLibrary {
  const library = value as ProjectLibrary;
  if (!library || library.version !== 1 || !Number.isSafeInteger(library.revision) || library.revision < 0 || !Array.isArray(library.projects) || library.projects.length > 20) throw new Error('Недопустимая библиотека проектов.');
  const projects = library.projects.map(validateProject);
  if (new Set(projects.map(project => project.id)).size !== projects.length || JSON.stringify(projects).length > 2000000) throw new Error('Повтор проекта или библиотека больше 2 МБ.');
  return { version: 1, revision: library.revision, projects };
}
export function createProject(name: string, language = 'python',languageTitle?:string): CodeProject {
  if(language.startsWith('custom:'))return validateProject({id:crypto.randomUUID(),name,language,languageTitle,entry:'main.txt',files:{'main.txt':''},folders:[],stdin:''});
  if (language !== 'python') {
    const format = executionLanguages.find(item => item.id === language);
    if (!format) throw new Error('Выбери язык проекта');
    return validateProject({id:crypto.randomUUID(),name,language,entry:format.entry,files:{[format.entry]:executionExamples[language as keyof typeof executionExamples]},folders:[],stdin:''});
  }
  return validateProject({ id: crypto.randomUUID(), name, entry: 'main.py', files: { 'main.py': 'from utils.greeting import greeting\n\nname = input("Как тебя зовут? ")\nprint(greeting(name))\n', 'utils/greeting.py': 'def greeting(name):\n    return f"Привет, {name}!"\n', 'utils/__init__.py': '' }, folders: ['utils'], stdin: 'Мир' });
}
export function moveProjectPath(project: CodeProject, from: string, to: string): CodeProject {
  projectPath(from); projectPath(to);
  if (from === to) return project;
  const folder = project.folders.includes(from) || Object.keys(project.files).some(path => path.startsWith(from + '/'));
  if (!folder && !Object.hasOwn(project.files, from)) throw new Error('Путь не найден.');
  if (to.startsWith(from + '/') || Object.hasOwn(project.files, to) || project.folders.includes(to) || Object.keys(project.files).some(path => path.startsWith(to + '/'))) throw new Error('Путь занят или папка перемещается внутрь себя.');
  const rename = (path: string) => path === from ? to : path.startsWith(from + '/') ? to + path.slice(from.length) : path;
  return validateProject({ ...project, entry: rename(project.entry), files: Object.fromEntries(Object.entries(project.files).map(([path, source]) => [rename(path), source])), folders: project.folders.map(rename) });
}
