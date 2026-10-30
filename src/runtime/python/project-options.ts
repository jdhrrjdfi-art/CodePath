import { projectPath } from '../../learning/projects';
export interface PythonRunOptions { files?: Record<string, string>; folders?: string[]; stdin?: string; filename?: string; internalAsync?: boolean }
export function pythonRunOptions(options: PythonRunOptions): PythonRunOptions {
  const files = options.files ?? {}, folders = options.folders ?? [], stdin = options.stdin ?? '', filename = projectPath(options.filename ?? 'main.py');
  if (!Array.isArray(folders) || folders.length > 80 || Object.keys(files).length > 80 || typeof stdin !== 'string' || stdin.length > 16000 || Object.entries(files).some(([path, source]) => !projectPath(path) || typeof source !== 'string' || source.length > 100000) || Object.values(files).reduce((sum, source) => sum + source.length, 0) > 500000) throw new Error('Превышен размер входных данных Python.');
  folders.forEach(projectPath);
  return { files, folders, stdin, filename, ...(options.internalAsync === true ? {internalAsync:true} : {}) };
}
