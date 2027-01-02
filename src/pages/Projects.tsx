import { MotionList } from '../components/MotionList';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { t, useInterfaceLanguage } from '../i18n/locale';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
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
import { executionLanguages } from '../content/execution-contract.mjs';
import { isWasiLanguage } from '../runtime/wasi-runner';
import { useScriptExecution } from '../runtime/useScriptExecution';
import { useServerExecution } from '../runtime/useServerExecution';
import { useProjectSync } from '../accounts/useProjectSync';
import { LiveDebuggerPanel } from '../components/LiveDebuggerPanel';
import {Select} from '../components/Select';
import {TutorPanel} from '../components/TutorPanel';
import {projectLanguage} from '../content/project-sync.mjs';
import {normalizedLanguage} from '../content/execution-contract.mjs';

const SourceEditor = lazy(() => import('../editor/CodeEditor').then(module => ({ default: module.SourceEditor })));
export function Projects() {
  const { profile } = useLearning();
  const scope = profile.settings.cloudSyncAccountId ? 'account:' + profile.settings.cloudSyncAccountId : 'guest';
  return <ProjectDesk key={scope} scope={scope} />;
}
function ProjectDesk({ scope }: { scope: string }) {
  const {profile}=useLearning();
  useInterfaceLanguage();
  const [library, setLibrary] = useState<ProjectLibrary | null>(null), [selected, setSelected] = useState(''), [file, setFile] = useState('main.py');
  const [name, setName] = useState(t('Мой проект')), [path, setPath] = useState(''), [destination, setDestination] = useState(''), [problem, setProblem] = useState(''), [status, setStatus] = useState(t('Открываем проекты…')), [blocked, setBlocked] = useState(false);
  const [readPercent, setReadPercent] = useState<number | null>(null);
  const reader = useRef<FileReader | null>(null);
  const [removal, setRemoval] = useState<({projectId:string; revision:number} & ({kind:'project'} | {kind:'path'; path:string})) | null>(null);
  const current = useRef<ProjectLibrary | null>(null), queue = useRef(Promise.resolve()), mounted = useRef(true), failed = useRef(false);
  const runtime = usePython(() => {});
  const initialLanguage=normalizedLanguage(new URLSearchParams(window.location.hash.split('?')[1]??'').get('language')??'python');
  const [newLanguage,setNewLanguage]=useState(initialLanguage.known?initialLanguage.id:'custom');
  const [customTitle,setCustomTitle]=useState(initialLanguage.known?'':initialLanguage.title),[creating,setCreating]=useState(false);
  useEffect(() => {
    mounted.current = true;
    void loadProjectLibrary(scope).then(saved => { if (mounted.current) { current.current = saved; setLibrary(saved); setSelected(saved.projects[0]?.id ?? ''); setStatus(t('Все изменения сохранены')); } }).catch(error => { if (mounted.current) { setProblem(error.message); setBlocked(true); } });
    return () => { mounted.current = false; const reading=reader.current; reader.current=null; reading?.abort(); };
  }, [scope]);
  const project = library?.projects.find(item => item.id === selected);
  // Path operations belong to the project they were drafted in, even if file names match.
  useLayoutEffect(() => { setPath(''); setDestination(''); }, [selected]);
  const language = project?.language ?? 'python';
  const format = projectLanguage(project??{});
  const executionIdentity = scope + ':' + JSON.stringify(project);
  const invalidatePython = runtime.invalidate;
  useEffect(() => { invalidatePython(); }, [executionIdentity, invalidatePython]);
  const server = useServerExecution(executionIdentity);
  const {catalog,checked,remote:serverMode,browser,refreshCatalog,local}=useScriptExecution(language,project?.files[project.entry]??'',project?.stdin??'',scope+':'+selected+':'+project?.entry);
  const cannotRun=language!=='python'&&!serverMode&&!browser;
  const consoleRun=browser?local:server;
  const output=consoleRun.result;
  const outputText=output && (output.stdout+output.stderr+(output.status==='timeout'?t('Превышено время выполнения'):output.status==='output-limit'?t('Превышен лимит вывода'):output.status==='error'&&!output.stderr?t('Ошибка программы'):''));
  const [debugging,setDebugging]=useState(false);
  const executionBusy = runtime.busy || server.busy || local.busy;
  const busy = executionBusy || debugging || creating || readPercent !== null;
  const pathExists = Boolean(path && project && (Object.hasOwn(project.files,path) || project.folders.includes(path)
    || [...Object.keys(project.files), ...project.folders].some(entry => entry.startsWith(path + '/'))));
  const pendingRemoval = removal && removal.projectId === project?.id && removal.revision === library?.revision ? removal : null;
  const cloud = useProjectSync(scope, library, async (next, expectedRevision) => {
    let applied = false;
    queue.current = queue.current.then(async () => {
      if (failed.current || !mounted.current || current.current?.revision !== expectedRevision) return;
      current.current = next; setLibrary(next);
      setSelected(id => next.projects.some(project => project.id === id) ? id : next.projects[0]?.id ?? '');
      try { await saveProjectLibrary(next, expectedRevision, scope); applied = true; }
      catch (error) { failed.current = true; setBlocked(true); setProblem((error as Error).message); throw error; }
    });
    return queue.current.then(() => applied);
  });
  const syntax = usePythonDiagnostics(project?.files ?? {});
  const activeFile = project && Object.hasOwn(project.files, file) ? file : project?.entry ?? 'main.py';
  function commit(projects: CodeProject[]) {
    if (!current.current || failed.current || blocked) return;
    const previous = current.current.revision;
    const next = validateProjectLibrary({ version: 1, revision: previous + 1, projects });
    current.current = next; setLibrary(next); setStatus(t('Сохраняем…'));
    queue.current = queue.current.then(async () => {
      if (failed.current) return;
      try { await saveProjectLibrary(next, previous, scope); if (mounted.current && current.current?.revision === next.revision) setStatus(t('Все изменения сохранены')); }
      catch (error) { failed.current = true; if (mounted.current) { setBlocked(true); setStatus(t('Изменения не сохранены')); setProblem((error as Error).message + t(' Текущий код доступен для экспорта.')); } }
    });
  }
  function attempt(action: () => void) { try { setProblem(''); action(); } catch (error) { setProblem((error as Error).message); } }
  function update(next: CodeProject) {
    const valid = validateProject(next);
    runtime.invalidate(); server.invalidate(); commit(current.current!.projects.map(item => item.id === valid.id ? valid : item));
  }
  async function create() {
    if(creating||!current.current)return;setCreating(true);
    try{
      const choice=normalizedLanguage(newLanguage==='custom'?customTitle:newLanguage);
      if(!choice.title)throw Error(t('Выбери язык проекта'));
      const languageId=choice.known?choice.id:'custom:'+choice.id;
      const next=createProject(name,languageId,choice.known?undefined:choice.title);
      if(!mounted.current||failed.current||blocked)return;
      attempt(()=>{commit([...current.current!.projects,next]);setSelected(next.id);setFile(next.entry);});
    }catch(error){if(mounted.current)setProblem((error as Error).message);}
    finally{if(mounted.current)setCreating(false);}
  }
  async function importFile(input: HTMLInputElement) {
    const upload = input.files?.[0]; if (!upload) return;
    input.value = '';
    if (reader.current || busy || blocked) return;
    setProblem('');
    let reading: FileReader | null = null;
    try {
      if (upload.size > 2000000) throw new Error(t('Файл больше 2 МБ.'));
      if (!/\.json$/i.test(upload.name)) throw new Error(t('Выбери файл проекта CodePath в формате JSON.'));
      const fileReader = new FileReader();
      reading = reader.current = fileReader;
      setReadPercent(0);
      const content = await new Promise<string | null>((resolve, reject) => {
        fileReader.onprogress = event => {
          if (mounted.current && reader.current === fileReader && event.lengthComputable && event.total) setReadPercent(Math.floor(100 * event.loaded / event.total));
        };
        fileReader.onload = () => resolve(String(fileReader.result));
        fileReader.onabort = () => resolve(null);
        fileReader.onerror = () => reject(new Error(t('Не удалось прочитать файл. Выбери его ещё раз.')));
        fileReader.readAsText(upload);
      });
      // A just-finished read may have queued its onload before the user cancelled.
      if (content === null || reader.current !== fileReader || !mounted.current || failed.current) return;
      let value: unknown;
      try { value = JSON.parse(content); }
      catch { throw new Error(t('Файл повреждён или содержит неверный JSON.')); }
      if (!mounted.current || blocked || failed.current) return;
      const imported = validateProject(value);
      const next = { ...imported, id: crypto.randomUUID() };
      commit([...current.current!.projects, next]); setSelected(next.id); setFile(next.entry);
    } catch (error) { if (mounted.current && reader.current === reading) setProblem(t('Импорт отклонён: ') + (error as Error).message); }
    finally { if (reading && reader.current === reading) { reader.current = null; if (mounted.current) setReadPercent(null); } }
  }
  function cancelImport() {
    const reading=reader.current;
    if (!reading) return;
    reader.current=null;
    reading.abort();
    setReadPercent(null);
  }
  function run() {
    if (!project || busy || reader.current) return;
    if (serverMode) { void server.run({ language, files: project.files, folders: project.folders, entry: project.entry, stdin: project.stdin }); return; }
    if (browser) { void local.run(); return; }
    if (language !== 'python') return;
    void runtime.run(project.files[project.entry], [], { files: project.files, folders: project.folders, stdin: project.stdin, filename: project.entry });
  }
  function remove() {
    if (!project || !pendingRemoval || blocked || busy || current.current?.revision !== pendingRemoval.revision) { setRemoval(null); return; }
    attempt(() => {
      if (pendingRemoval.kind === 'project') { commit(current.current!.projects.filter(item => item.id !== project.id)); setSelected(''); }
      else {
        const keep = (path: string) => path !== pendingRemoval.path && !path.startsWith(pendingRemoval.path + '/');
        if (!keep(project.entry)) throw new Error(t('Сначала выбери другой входной файл.'));
        update({ ...project, files: Object.fromEntries(Object.entries(project.files).filter(([path]) => keep(path))), folders: project.folders.filter(keep) }); setFile(project.entry);
      }
      setRemoval(null);
    });
  }
  return <div className="projects-page">
    <header className="page-intro"><p className="eyebrow">{t("СРЕДА ПРОГРАММИРОВАНИЯ")}</p><h1>{t("Мои проекты")}</h1><p>{t("Проекты для 20 языков. Доступность запуска зависит от установленного исполнителя.")}</p><a href="#/playground">{t("Все песочницы")}</a></header>
    {problem && <p role="alert">{problem}</p>}
    {scope !== 'guest' && <p role="status">{t(cloud.status)}</p>}
    {scope !== 'guest' && cloud.history.length > 0 && <details><summary>{t('Версии проектов на сервере')}</summary><p>{t('Хранятся последние 5 версий. Восстановление добавляет копии и сохраняет текущую работу')}</p>{cloud.history.map(version => <Button key={version.revision} variant="secondary" disabled={blocked || busy} onClick={() => void cloud.readVersion(version.revision).then(reply => {
      if (!mounted.current || failed.current || !current.current) return;
      const suffix = ' (v'+version.revision+')';
      const copies = reply.library.projects.map(project => {
        let prefix = '';
        for (const character of project.name) {
          if (prefix.length + character.length + suffix.length > 80) break;
          prefix += character;
        }
        return {...project,id:crypto.randomUUID(),name:prefix.trimEnd()+suffix};
      });
      attempt(() => commit([...current.current!.projects,...copies]));
    }).catch(error => setProblem(error.message))}>{t('Восстановить копии версии')} {version.revision}</Button>)}</details>}
    <div className="project-library-toolbar"><Select label={t('Язык проекта')} value={newLanguage} onChange={setNewLanguage} options={[...executionLanguages.map(item=>({value:item.id,label:item.title})),{value:'custom',label:t('Другой язык')}]}/>{newLanguage==='custom'&&<label>{t('Название языка программирования')}<input maxLength={150} value={customTitle} onChange={event=>setCustomTitle(event.target.value)}/></label>}<label>{t("Название нового проекта")}<input maxLength={80} value={name} onChange={event => setName(event.target.value)} /></label><Button disabled={!library || blocked || busy || newLanguage==='custom'&&!customTitle.trim()} onClick={()=>void create()}>{t("Создать проект")}</Button><label className="button button-secondary">{t("Выберите файл")}<input className="sr-only" aria-label={t("Выберите файл")} type="file" accept=".json,application/json" disabled={!library || blocked || busy} onChange={event => void importFile(event.target)} /></label></div>
    {readPercent === null ? <p role="status">{status}</p> :
      <div className="workspace-actions"><label role="status">{t('Читаем проект…')} <progress max={100} value={readPercent}/> {readPercent}%</label><Button variant="secondary" onClick={cancelImport}>{t('Отмена')}</Button></div>}
    {library && <MotionList as="nav" className="project-list" aria-label={t("Сохранённые проекты")}>{library.projects.map(item => <button className="button button-secondary" aria-current={selected === item.id ? 'page' : undefined} key={item.id} onClick={() => { runtime.invalidate(); server.invalidate(); setSelected(item.id); setFile(item.entry); setProblem(''); setRemoval(null); }}>{item.name}</button>)}</MotionList>}
    {project && <>
      <div className="project-heading"><h2>{project.name}</h2><Button variant="secondary" onClick={() => downloadJson('codepath-project-' + project.id + '.json', project)}>{t("Экспорт проекта")}</Button><Button variant="secondary" disabled={blocked || busy} onClick={() => setRemoval({kind:'project',projectId:project.id,revision:library!.revision})}>{t("Удалить проект")}</Button></div>
      <div className="project-grid"><aside className="project-files">
        <h3>{t("Файлы и папки")}</h3>
        <ul>{[...new Set([...project.folders, ...Object.keys(project.files).flatMap(path => path.split('/').slice(0, -1).map((_, i) => path.split('/').slice(0, i + 1).join('/')))])].sort().map(folder => <li key={'folder:' + folder}><span>▸ {folder}/</span></li>)}{Object.keys(project.files).sort().map(path => <li key={path}><button aria-pressed={activeFile === path} onClick={() => { setFile(path); setPath(path); }}>{path}{path === project.entry ? t(' · вход') : ''}</button></li>)}</ul>
        <fieldset disabled={blocked || busy}><legend>{t("Работа с путями")}</legend><label>{t("Путь файла или папки")}<input value={path} onChange={event => setPath(event.target.value)} placeholder="utils/math.py" /></label><div className="workspace-actions"><Button variant="secondary" onClick={() => attempt(() => { const key = projectPath(path); if (Object.hasOwn(project.files, key) || project.folders.includes(key)) throw new Error(t('Путь уже существует.')); update({ ...project, files: { ...project.files, [key]: '' } }); setFile(key); })}>{t("Новый файл")}</Button><Button variant="secondary" onClick={() => attempt(() => { const key = projectPath(path); update({ ...project, folders: [...project.folders, key] }); })}>{t("Новая папка")}</Button></div>
        <label>{t("Новый путь")}<input value={destination} onChange={event => setDestination(event.target.value)} placeholder="lib/math.py" /></label><Button variant="secondary" disabled={!pathExists || !destination} onClick={() => attempt(() => { const next = moveProjectPath(project, path, destination); update(next); if (activeFile === path || activeFile.startsWith(path + '/')) setFile(destination + activeFile.slice(path.length)); setPath(destination); })}>{t("Переименовать / переместить")}</Button><Button variant="secondary" onClick={() => setRemoval({kind:'path',path,projectId:project.id,revision:library!.revision})} disabled={!pathExists}>{t("Удалить путь")}</Button></fieldset>
        {language === "python" && <p>{t('Импорты используют пути Python: ')}<code>from utils.math import total</code>{t(". После переименования обнови импорты. Внешний pip и сеть недоступны; зависимости — свои модули и стандартная библиотека.")}</p>}
      </aside><section className="project-code" aria-label={t("Редактор проекта")}>
        <div className="editor-toolbar"><strong>{activeFile}</strong><EditorSettingsAccess /></div>
        <div className="project-monaco"><Suspense fallback={<Loading />}><SourceEditor key={project.id + activeFile} path={'projects/' + scope + '/' + project.id + '/' + activeFile} language={activeFile.endsWith('.json') ? 'json' : format.custom ? 'plaintext' : language === 'c' ? 'cpp' : language} value={project.files[activeFile]} onChange={source => attempt(() => update({ ...project, files: { ...project.files, [activeFile]: source } }))} onRun={run} readOnly={blocked} diagnostics={syntax.diagnostics.filter(item => item.file === activeFile)} /></Suspense></div>
        <Select label={t('Входной файл')} value={project.entry} disabled={blocked||busy} onChange={entry=>attempt(()=>update({...project,entry}))} options={Object.keys(project.files).filter(path=>!format.extension||path.endsWith('.'+format.extension)).map(path=>({value:path,label:path}))}/>
        <label>{t(language==='python'?"Строки для input()":"Ввод программы")}<textarea aria-label={t(language==='python'?"Строки для input()":"Ввод программы")} maxLength={16000} value={project.stdin} disabled={blocked || busy} onChange={event => attempt(() => update({ ...project, stdin: event.target.value }))} /></label>
        <div className="workspace-actions"><Button onClick={run} disabled={busy || cannotRun}>{t("Запустить проект")}</Button>{executionBusy && <Button variant="secondary" onClick={() => { if (runtime.busy) runtime.stop(); if (server.busy) server.stop(); if (local.busy) local.stop(); }}>{t("Остановить")}</Button>}</div>
        {browser&&<p>{t(isWasiLanguage(language)?'Запускается только основной файл':'В браузере запускается только основной файл. Ввод доступен в строке stdin.')}</p>}
        {checked&&cannotRun&&<div className="workspace-actions"><span role="status">{t('Запуск этого языка пока недоступен')}</span><Button variant="secondary" onClick={refreshCatalog}>{t('Проверить снова')}</Button></div>}
        <div className="project-output" role="log" aria-label={t("Консоль проекта")}><pre>{(serverMode || browser) ? output ? outputText : consoleRun.error || (consoleRun.busy ? t(server.state === 'queued' ? 'Ожидаем свободный исполнитель…' : 'Выполняем программу…') : t('Запусти проект, чтобы увидеть результат.')) : runtime.execution ? runtime.execution.stdout + runtime.execution.stderr + (runtime.execution.error ?? '') : runtime.busy ? t('Python выполняет программу…') : t('Запусти проект, чтобы увидеть результат.')}</pre></div>
        {catalog?.languages.find(item => item.id === language)?.debugger && <LiveDebuggerPanel project={{language,files:project.files,folders:project.folders,entry:project.entry,stdin:project.stdin}} onSelectFile={setFile} disabled={executionBusy || creating || readPercent !== null} onActiveChange={setDebugging}/>}
        {profile.aiSetup?.mode!=='none'&&<TutorPanel languageId="dynamic" dynamicStudy={{subject:{kind:'language',key:language.slice(0,100),title:format.title},nodeId:'project',title:project.name.slice(0,150)}} exercise={{lessonId:'project',exerciseId:project.id+':'+Object.keys(project.files).indexOf(activeFile),task:format.title,code:project.files[activeFile],stdout:output?.stdout??'',error:output?.stderr??'',helpLevel:0,solutionViewed:false}} compact/>}
        {language === 'python' && <PythonTracePanel source={project.files[activeFile]} options={{ files: project.files, folders: project.folders, stdin: project.stdin, filename: activeFile }} disabled={!activeFile.endsWith('.py') || busy} />}
        {language === 'python' && <div className="python-input"><Button variant="secondary" disabled={syntax.busy || busy} onClick={() => void syntax.check()}>{t("Проверить синтаксис проекта")}</Button><p role="status">{syntax.status}</p>{syntax.diagnostics.map(item => <button className="button button-secondary" key={item.file} onClick={() => setFile(item.file)}>{item.file}:{item.line}:{item.column} · {item.message}</button>)}</div>}
      </section></div>
    </>}
    {library && !library.projects.length && <p>{t("Создай первый проект или импортируй свой JSON-экспорт.")}</p>}
    <ConfirmDialog open={Boolean(pendingRemoval && project)} labelledBy="remove-project-title" onDismiss={() => setRemoval(null)}>
      {pendingRemoval && project && <><h2 id="remove-project-title">{pendingRemoval.kind === 'project' ? t('Удалить проект?') : t('Удалить путь и его содержимое?')}</h2><p><strong>{pendingRemoval.kind === 'project' ? project.name : pendingRemoval.path}</strong></p><p>{t("Действие удалит выбранный код. При необходимости сначала экспортируй проект.")}</p><Button variant="secondary" autoFocus onClick={() => setRemoval(null)}>{t("Отмена")}</Button><Button onClick={remove}>{t("Подтвердить удаление")}</Button></>}
    </ConfirmDialog>
  </div>;
}
