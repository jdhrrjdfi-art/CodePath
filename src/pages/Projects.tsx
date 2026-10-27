import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createProject, moveProjectPath, projectPath, validateProject, validateProjectLibrary, type CodeProject, type ProjectLibrary } from '../learning/projects';
import { loadProjectLibrary, saveProjectLibrary } from '../storage/database';
import { useLearning } from '../state/learning-context';
import { usePython } from '../runtime/python/usePython';
import { PythonTracePanel } from '../components/PythonTracePanel';
import { downloadJson } from '../components/Workspace';
import { EditorSettingsAccess } from '../components/EditorSettings';
import { usePythonDiagnostics } from '../editor/usePythonDiagnostics';
import { Button, Loading } from '../components/ui';
import '../appearance/projects.css';

const SourceEditor = lazy(() => import('../editor/CodeEditor').then(module => ({ default: module.SourceEditor })));
export function Projects() {
  const { profile } = useLearning();
  const scope = profile.settings.cloudSyncAccountId ? 'account:' + profile.settings.cloudSyncAccountId : 'guest';
  return <ProjectDesk key={scope} scope={scope} />;
}
function ProjectDesk({ scope }: { scope: string }) {
  const [library, setLibrary] = useState<ProjectLibrary | null>(null), [selected, setSelected] = useState(''), [file, setFile] = useState('main.py');
  const [name, setName] = useState('Мой проект'), [path, setPath] = useState(''), [destination, setDestination] = useState(''), [problem, setProblem] = useState(''), [status, setStatus] = useState('Открываем проекты…'), [blocked, setBlocked] = useState(false);
  const [removal, setRemoval] = useState<'project' | string | null>(null);
  const current = useRef<ProjectLibrary | null>(null), queue = useRef(Promise.resolve()), mounted = useRef(true), failed = useRef(false);
  const runtime = usePython(() => {});
  useEffect(() => {
    mounted.current = true;
    void loadProjectLibrary(scope).then(saved => { if (mounted.current) { current.current = saved; setLibrary(saved); setSelected(saved.projects[0]?.id ?? ''); setStatus('Все изменения сохранены'); } }).catch(error => { if (mounted.current) { setProblem(error.message); setBlocked(true); } });
    return () => { mounted.current = false; };
  }, [scope]);
  const project = library?.projects.find(item => item.id === selected);
  const syntax = usePythonDiagnostics(project?.files ?? {});
  const activeFile = project && Object.hasOwn(project.files, file) ? file : project?.entry ?? 'main.py';
  function commit(projects: CodeProject[]) {
    if (!current.current || failed.current || blocked) return;
    const previous = current.current.revision;
    const next = validateProjectLibrary({ version: 1, revision: previous + 1, projects });
    current.current = next; setLibrary(next); setStatus('Сохраняем…');
    queue.current = queue.current.then(async () => {
      if (failed.current) return;
      try { await saveProjectLibrary(next, previous, scope); if (mounted.current && current.current?.revision === next.revision) setStatus('Все изменения сохранены'); }
      catch (error) { failed.current = true; if (mounted.current) { setBlocked(true); setStatus('Изменения не сохранены'); setProblem((error as Error).message + ' Текущий код доступен для экспорта.'); } }
    });
  }
  function attempt(action: () => void) { try { setProblem(''); action(); } catch (error) { setProblem((error as Error).message); } }
  function update(next: CodeProject) {
    const valid = validateProject(next);
    runtime.invalidate(); commit(current.current!.projects.map(item => item.id === valid.id ? valid : item));
  }
  function create() {
    attempt(() => { const next = createProject(name); commit([...current.current!.projects, next]); setSelected(next.id); setFile(next.entry); });
  }
  async function importFile(input: HTMLInputElement) {
    const upload = input.files?.[0]; if (!upload) return;
    input.value = '';
    try {
      if (upload.size > 2000000) throw new Error('Файл больше 2 МБ.');
      const value = JSON.parse(await upload.text());
      if (!mounted.current || blocked || failed.current) return;
      const imported = validateProject(value);
      const next = { ...imported, id: crypto.randomUUID() };
      commit([...current.current!.projects, next]); setSelected(next.id); setFile(next.entry);
    } catch (error) { if (mounted.current) setProblem('Импорт отклонён: ' + (error as Error).message); }
  }
  function run() {
    if (!project || runtime.busy) return;
    void runtime.run(project.files[project.entry], [], { files: project.files, folders: project.folders, stdin: project.stdin, filename: project.entry });
  }
  function remove() {
    if (!project || !removal) return;
    attempt(() => {
      if (removal === '@project') { commit(current.current!.projects.filter(item => item.id !== project.id)); setSelected(''); }
      else {
        const keep = (path: string) => path !== removal && !path.startsWith(removal + '/');
        if (!keep(project.entry)) throw new Error('Сначала выбери другой входной файл.');
        update({ ...project, files: Object.fromEntries(Object.entries(project.files).filter(([path]) => keep(path))), folders: project.folders.filter(keep) }); setFile(project.entry);
      }
      setRemoval(null);
    });
  }
  return <div className="projects-page">
    <header className="page-intro"><p className="eyebrow">СРЕДА ПРОГРАММИРОВАНИЯ</p><h1>Мои проекты</h1><p>Python: файлы, папки, локальные модули и стандартная библиотека. Проекты сохраняются на устройстве отдельно для каждого профиля.</p><a href="#/playground">Все песочницы</a></header>
    {problem && <p role="alert">{problem}</p>}
    <div className="project-library-toolbar"><label>Название нового проекта<input maxLength={80} value={name} onChange={event => setName(event.target.value)} /></label><Button disabled={!library || blocked || runtime.busy} onClick={create}>Создать проект</Button><label className="button button-secondary">Импорт проекта<input type="file" accept=".json,application/json" disabled={!library || blocked || runtime.busy} onChange={event => void importFile(event.target)} /></label></div>
    <p role="status">{status}</p>
    {library && <nav className="project-list" aria-label="Сохранённые проекты">{library.projects.map(item => <button className="button button-secondary" aria-current={selected === item.id ? 'page' : undefined} key={item.id} onClick={() => { runtime.invalidate(); setSelected(item.id); setFile(item.entry); setProblem(''); setRemoval(null); }}>{item.name}</button>)}</nav>}
    {project && <>
      <div className="project-heading"><h2>{project.name}</h2><Button variant="secondary" onClick={() => downloadJson('codepath-project-' + project.id + '.json', project)}>Экспорт проекта</Button><Button variant="secondary" disabled={blocked || runtime.busy} onClick={() => setRemoval('@project')}>Удалить проект</Button></div>
      <div className="project-grid"><aside className="project-files">
        <h3>Файлы и папки</h3>
        <ul>{[...new Set([...project.folders, ...Object.keys(project.files).flatMap(path => path.split('/').slice(0, -1).map((_, i) => path.split('/').slice(0, i + 1).join('/')))])].sort().map(folder => <li key={'folder:' + folder}><span>▸ {folder}/</span></li>)}{Object.keys(project.files).sort().map(path => <li key={path}><button aria-pressed={activeFile === path} onClick={() => { setFile(path); setPath(path); }}>{path}{path === project.entry ? ' · вход' : ''}</button></li>)}</ul>
        <fieldset disabled={blocked || runtime.busy}><legend>Работа с путями</legend><label>Путь файла или папки<input value={path} onChange={event => setPath(event.target.value)} placeholder="utils/math.py" /></label><div className="workspace-actions"><Button variant="secondary" onClick={() => attempt(() => { const key = projectPath(path); if (Object.hasOwn(project.files, key) || project.folders.includes(key)) throw new Error('Путь уже существует.'); update({ ...project, files: { ...project.files, [key]: '' } }); setFile(key); })}>Новый файл</Button><Button variant="secondary" onClick={() => attempt(() => { const key = projectPath(path); update({ ...project, folders: [...project.folders, key] }); })}>Новая папка</Button></div>
        <label>Новый путь<input value={destination} onChange={event => setDestination(event.target.value)} placeholder="lib/math.py" /></label><Button variant="secondary" onClick={() => attempt(() => { const next = moveProjectPath(project, path, destination); update(next); if (activeFile === path || activeFile.startsWith(path + '/')) setFile(destination + activeFile.slice(path.length)); setPath(destination); })}>Переименовать / переместить</Button><Button variant="secondary" onClick={() => setRemoval(path)} disabled={!path}>Удалить путь</Button></fieldset>
        <p>Импорты используют пути Python: <code>from utils.math import total</code>. После переименования обнови импорты. Внешний pip и сеть недоступны; зависимости — свои модули и стандартная библиотека.</p>
      </aside><section className="project-code" aria-label="Редактор проекта">
        <div className="editor-toolbar"><strong>{activeFile}</strong><EditorSettingsAccess /></div>
        <div className="project-monaco"><Suspense fallback={<Loading />}><SourceEditor key={project.id + activeFile} path={'projects/' + scope + '/' + project.id + '/' + activeFile} language={activeFile.endsWith('.py') ? 'python' : activeFile.endsWith('.json') ? 'json' : 'plaintext'} value={project.files[activeFile]} onChange={source => attempt(() => update({ ...project, files: { ...project.files, [activeFile]: source } }))} onRun={run} readOnly={blocked} diagnostics={syntax.diagnostics.filter(item => item.file === activeFile)} /></Suspense></div>
        <label>Входной файл<select value={project.entry} disabled={blocked || runtime.busy} onChange={event => attempt(() => update({ ...project, entry: event.target.value }))}>{Object.keys(project.files).filter(path => path.endsWith('.py')).map(path => <option key={path}>{path}</option>)}</select></label>
        <label>Строки для input()<textarea aria-label="Строки для input()" maxLength={16000} value={project.stdin} disabled={blocked || runtime.busy} onChange={event => attempt(() => update({ ...project, stdin: event.target.value }))} /></label>
        <div className="workspace-actions"><Button onClick={run} disabled={runtime.busy}>Запустить проект</Button>{runtime.busy && <Button variant="secondary" onClick={runtime.stop}>Остановить</Button>}</div>
        <p>Каждый запуск начинается в чистом исполнителе. До 10 секунд выполнения; ввод читается построчно, затем — EOF.</p>
        <div className="project-output" role="log" aria-label="Консоль проекта"><pre>{runtime.execution ? runtime.execution.stdout + runtime.execution.stderr + (runtime.execution.error ?? '') : runtime.busy ? 'Python выполняет программу…' : 'Запусти проект, чтобы увидеть результат.'}</pre></div>
        <PythonTracePanel source={project.files[activeFile]} options={{ files: project.files, folders: project.folders, stdin: project.stdin, filename: activeFile }} disabled={!activeFile.endsWith('.py') || runtime.busy} />
        <div className="python-input"><Button variant="secondary" disabled={syntax.busy || runtime.busy} onClick={() => void syntax.check()}>Проверить синтаксис проекта</Button><p role="status">{syntax.status}</p>{syntax.diagnostics.map(item => <button className="button button-secondary" key={item.file} onClick={() => setFile(item.file)}>{item.file}:{item.line}:{item.column} · {item.message}</button>)}</div>
      </section></div>
    </>}
    {library && !library.projects.length && <p>Создай первый проект или импортируй свой JSON-экспорт.</p>}
    {removal && <div className="modal-backdrop"><div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="remove-project-title"><h2 id="remove-project-title">{removal === '@project' ? 'Удалить проект?' : 'Удалить путь и его содержимое?'}</h2><p>Действие удалит выбранный код. При необходимости сначала экспортируй проект.</p><Button variant="secondary" autoFocus onClick={() => setRemoval(null)}>Отмена</Button><Button onClick={remove}>Подтвердить удаление</Button></div></div>}
  </div>;
}
