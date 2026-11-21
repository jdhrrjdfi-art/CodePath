import { useEffect, useRef, useState } from 'react';
import type { LearningScreen, ScreenFacts, ScreenLibrary, ScreenSpec } from '../domain/ui-screen';
import type { TutorStatus } from '../ai/contracts';
import { watchTutorStatus } from '../ai/client';
import { tutorClientTimeoutMs } from '../ai/request-timeout';
import { generateScreen, type ScreenRequest } from '../ai/screen-client';
import { exampleScreen } from '../content/ui-screen-examples.mjs';
import { loadScreenLibrary, saveScreenLibrary } from '../storage/database';
import { changeLibrary, createLearningScreen, currentScreenRevision, reviseScreen, screenRevision } from '../learning/screen-library';
import { preflightScreen } from '../learning/screen-runtime';
import { useLearning } from '../state/learning-context';
import { AiConsentControl } from '../components/TutorPanel';
import { ScreenCanvas } from '../components/ScreenCanvas';
import { ScreenEditor, screenBlockLabel } from '../components/ScreenEditor';
import { Sheet } from '../components/Sheet';
import { Button, Loading } from '../components/ui';
import { downloadJson } from '../components/Workspace';
import { t } from '../i18n/locale';
import { playSound, prepareSound } from '../audio/interface-sounds';
import { appearanceSettings } from '../appearance/settings';

interface ScreenProposal { spec: ScreenSpec; providerKind: 'local' | 'cloud'; targetId?: string; revisionId?: string; checked: number }
export function ScreenStudio({ screenId }: { screenId?: string }) {
  const { profile } = useLearning();
  const [library, setLibrary] = useState<ScreenLibrary | null>(null), [error, setError] = useState('');
  const [saving, setSaving] = useState(false), [editorOpen, setEditorOpen] = useState(false), [aiMode, setAiMode] = useState<ScreenRequest['mode'] | null>(null);
  const [prompt, setPrompt] = useState(''), [includeCode, setIncludeCode] = useState(false), [includeFacts, setIncludeFacts] = useState(false);
  const [status, setStatus] = useState<TutorStatus>({ available: false, session: null }), [busy, setBusy] = useState(false), [phase, setPhase] = useState('');
  const [proposal, setProposal] = useState<ScreenProposal | null>(null);
  const [styleReset, setStyleReset] = useState(0);
  const current = useRef<ScreenLibrary | null>(null), queue = useRef(Promise.resolve()), request = useRef<AbortController | null>(null), mounted = useRef(true);
  useEffect(() => {
    mounted.current = true; const controller = new AbortController();
    void loadScreenLibrary().then(value => { if (mounted.current) { current.current = value; setLibrary(value); } }).catch(problem => { if (mounted.current) setError((problem as Error).message); });
    void watchTutorStatus(value => { if (mounted.current) setStatus(value); }, controller.signal).catch(() => {});
    return () => { mounted.current = false; controller.abort(); request.current?.abort(); };
  }, []);
  useEffect(() => { if (!profile.aiConsent?.enabled) request.current?.abort(); }, [profile.aiConsent?.enabled]);
  const active = library?.screens.find(screen => screen.id === screenId);
  const revision = active ? currentScreenRevision(active) : null;

  function persist(mutate: (screens: LearningScreen[]) => LearningScreen[]) {
    const operation = queue.current.then(async () => {
      if (!mounted.current || !current.current) throw new Error(t('Библиотека экранов ещё не открыта.'));
      setSaving(true);
      const previous = current.current;
      try { const next = changeLibrary(previous, mutate); await saveScreenLibrary(next, previous.revision); current.current = next; if (mounted.current) setLibrary(next); }
      finally { if (mounted.current) setSaving(false); }
    });
    queue.current = operation.catch(() => {});
    return operation.catch(problem => { if (mounted.current) setError((problem as Error).message); throw problem; });
  }
  async function prepared() {
    try {
      const screen = createLearningScreen(exampleScreen() as ScreenSpec, 'prepared');
      await persist(screens => [...screens, screen]); window.location.hash = '/screens/' + screen.id;
    } catch { /* A storage failure is shown without replacing the library. */ }
  }
  async function saveManual(spec: ScreenSpec) {
    if (!active || request.current) return;
    const controller = new AbortController(); request.current = controller; setBusy(true); setError('');
    const expectedId = active.activeRevisionId, id = active.id;
    try {
      await preflightScreen(spec, controller.signal); controller.signal.throwIfAborted();
      const next = screenRevision(spec, 'manual');
      await persist(screens => { controller.signal.throwIfAborted(); return screens.map(screen => {
        if (screen.id !== id) return screen;
        if (screen.activeRevisionId !== expectedId) throw new Error(t('Версия экрана изменилась. Твои правки не перезаписали историю.'));
        return reviseScreen(screen, next);
      }); });
      if (mounted.current) setEditorOpen(false);
    } catch (problem) { if (mounted.current) setError(controller.signal.aborted ? t('Проверка отменена. Прежняя версия сохранена.') : (problem as Error).message); }
    finally { if (request.current === controller) request.current = null; if (mounted.current) setBusy(false); }
  }
  function fact(kind: keyof ScreenFacts, passed?: boolean) {
    if (!active) return;
    if (kind === 'checks' || kind === 'quizMatches') void prepareSound(appearanceSettings(profile.settings.appearance).sounds).then(() => playSound(kind === 'quizMatches' || passed ? 'exercise' : 'error'));
    const id = active.id;
    void persist(screens => screens.map(screen => {
      if (screen.id !== id) return screen;
      const facts = { ...screen.facts };
      if (kind === 'checks' && facts.checks < 10000) { facts.checks++; if (passed) facts.passed++; else facts.failed++; }
      else if (kind === 'quizMatches') facts.quizMatches = Math.min(10000, facts.quizMatches + 1);
      return { ...screen, facts };
    })).catch(() => {});
  }
  function startAi(mode: ScreenRequest['mode']) {
    setPrompt(mode === 'adapt' ? t('Перестрой объяснение и расположение под мои реальные результаты. Сохрани полезные блоки и рабочие проверки.') : '');
    setIncludeCode(false); setIncludeFacts(mode === 'adapt'); setProposal(null); setError(''); setAiMode(mode);
  }
  async function generate() {
    if (!aiMode || !prompt.trim() || !profile.aiConsent?.enabled || !status.available || !status.session || request.current) return;
    const controller = new AbortController(); request.current = controller; setBusy(true); setError(''); setPhase(t('ИИ собирает учебный экран…'));
    const timer = setTimeout(() => controller.abort(), tutorClientTimeoutMs(status.engine));
    const previous = active && ['edit','adapt'].includes(aiMode) ? currentScreenRevision(active).spec : null;
    try {
      const response = await generateScreen({ mode: aiMode, prompt, previous, includeCode, facts: active && includeFacts ? active.facts : null }, status.session, controller.signal);
      clearTimeout(timer); controller.signal.throwIfAborted(); setPhase(t('Проверяем эталоны настоящим Python…'));
      const checked = await preflightScreen(response.spec, controller.signal); controller.signal.throwIfAborted();
      if (mounted.current) setProposal({ ...response, checked: checked.checked, ...(previous && active ? { targetId: active.id, revisionId: active.activeRevisionId } : {}) });
    } catch (problem) { if (mounted.current) setError(controller.signal.aborted ? t('Запрос или проверка отменены. Прежняя работа сохранена.') : (problem as Error).message); }
    finally { clearTimeout(timer); if (request.current === controller) request.current = null; if (mounted.current) { setBusy(false); setPhase(''); } }
  }
  async function accept() {
    if (!proposal) return;
    try {
      if (proposal.targetId) {
        const proposed = screenRevision(proposal.spec, 'ai', proposal.providerKind);
        await persist(screens => screens.map(screen => {
          if (screen.id !== proposal.targetId) return screen;
          if (screen.activeRevisionId !== proposal.revisionId) throw new Error(t('Версия экрана изменилась. Предложение можно просмотреть, но оно не перезаписало историю.'));
          return reviseScreen(screen, proposed);
        }));
      } else {
        const screen = createLearningScreen(proposal.spec, 'ai', proposal.providerKind);
        await persist(screens => [...screens, screen]); window.location.hash = '/screens/' + screen.id;
      }
      if (mounted.current) { setAiMode(null); setProposal(null); }
    } catch { /* Keep the reviewed proposal available after a failed save. */ }
  }
  function restore(id: string) {
    if (!active) return;
    const target = active.id;
    void persist(screens => screens.map(screen => screen.id === target ? { ...screen, activeRevisionId: id } : screen)).catch(() => {});
  }
  const buttons = <>
    <Button className="screen-action" variant="secondary" disabled={saving || busy} onClick={() => { setError(''); setEditorOpen(true); }}>{t('Редактировать экран')}</Button>
    <Button className="screen-action" variant="secondary" disabled={saving || busy} onClick={() => startAi('edit')}>{t('Изменить с ИИ')}</Button>
    <Button className="screen-action" variant="ghost" disabled={saving || busy} onClick={() => startAi('adapt')}>{t('Подстроить под меня')}</Button>
  </>;
  return <div className="course-page screen-studio animate-in">
    <a className="subtle-link" href={active ? '#/screens' : '#/learn'}>{t(active ? 'К моим экранам' : 'К обучению')}</a>
    {!screenId && <header className="page-intro"><p className="eyebrow">{t('МАСТЕРСКАЯ ЭКРАНОВ')}</p><h1>{t('Учись в своём интерфейсе')}</h1><p>{t('Собирай экраны из работающих компонентов, меняй их вручную или с ИИ. Код и история сохраняются на этом устройстве.')}</p></header>}
    {error && <p className="screen-studio-error" role="alert">{error}</p>}
    {!library ? !error && <Loading /> : screenId && !active ? <section className="panel"><h1>{t('Экран не найден')}</h1><a href="#/screens">{t('Открыть мои экраны')}</a></section> : active && revision ? <>
      <div className="screen-version-bar"><label>{t('Версия экрана')}<select aria-label={t('Версия экрана')} disabled={saving || busy} value={active.activeRevisionId} onChange={event => restore(event.target.value)}>{active.revisions.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {item.origin === 'ai' ? t('ИИ') : item.origin === 'manual' ? t('Мои изменения') : t('Подготовленный пример')}{' · '}{new Date(item.at).toLocaleString(profile.settings.interfaceLanguage === 'en' ? 'en-GB' : 'ru-RU')}</option>)}</select></label><span role="status">{saving ? t('Сохраняем…') : t('Сохранено на этом устройстве')}</span><Button variant="ghost" onClick={() => downloadJson('codepath-screen-' + active.id + '.json', revision.spec)}>{t('Скачать структуру')}</Button></div>
      <p className="screen-facts">{t('Реальные проверки: ')}{active.facts.checks}{t(' · пройдено: ')}{active.facts.passed}{t(' · с ошибкой: ')}{active.facts.failed}{t(' · совпадений с ключом вопроса: ')}{active.facts.quizMatches}</p>
      {revision.origin === 'ai' && <p className="screen-save">{t('Экран создан настоящей моделью. Текст и ключи вопросов могут ошибаться; код проверяется настоящим исполнителем.')}</p>}
      <Button variant="ghost" onClick={() => setStyleReset(value => value + 1)}>{t('Сбросить учебный CSS')}</Button>
      <ScreenCanvas styleReset={styleReset} key={revision.id} spec={revision.spec} screenId={active.id} toolbar={buttons} onFact={fact} />
    </> : <>
      <div className="action-group screen-library-actions"><Button disabled={saving} onClick={() => void prepared()}>{t('Открыть пример без ИИ')}</Button><Button variant="secondary" onClick={() => startAi('create')}>{t('Создать экран с ИИ')}</Button><Button variant="secondary" onClick={() => startAi('miniapp')}>{t('Создать мини-приложение с ИИ')}</Button></div>
      <div className="screen-library">{library.screens.map(screen => { const item = currentScreenRevision(screen); return <a className="panel screen-library-card" data-motion-item key={screen.id} href={'#/screens/' + screen.id}><h2>{item.spec.title}</h2><p>{item.spec.summary}</p><span>{screen.revisions.length}{t(' версий · блоков: ')}{item.spec.blocks.length}</span></a>; })}</div>
      {!library.screens.length && <p>{t('Пока нет сохранённых экранов. Подготовленный пример доступен без ИИ и показывает все компоненты.')}</p>}
    </>}
    <Sheet open={editorOpen && Boolean(revision)} onClose={() => { request.current?.abort(); setEditorOpen(false); }} title={t('Редактировать экран')} className="screen-editor-sheet">
      {revision && <ScreenEditor key={revision.id} initial={revision.spec} busy={busy} onSave={spec => void saveManual(spec)} />}{busy && <Button variant="ghost" onClick={() => request.current?.abort()}>{t('Отменить проверку')}</Button>}{error && <p role="alert">{error}</p>}
    </Sheet>
    <Sheet open={aiMode !== null} onClose={() => { request.current?.abort(); setAiMode(null); }} title={t(aiMode === 'miniapp' ? 'Создать мини-приложение с ИИ' : aiMode === 'adapt' ? 'Подстроить под меня' : aiMode === 'edit' ? 'Изменить с ИИ' : 'Создать экран с ИИ')} className="screen-ai-sheet">
      {!status.available&&<p role="status">{t("Помощник не подключён")} <a href="#/settings?section=ai">{t("Настройки ИИ")}</a></p>}<AiConsentControl />
      {!proposal && <form onSubmit={event => { event.preventDefault(); void generate(); }}>
        <label>{t('Что нужно на экране?')}<textarea aria-label={t('Что нужно на экране?')} required maxLength={1000} disabled={busy} value={prompt} onChange={event => setPrompt(event.target.value)} placeholder={t('Например: объясни циклы через код, схему и пошаговое выполнение')} /></label>
        {active && (aiMode === 'edit' || aiMode === 'adapt') && <>
          <p>{t('ИИ получит структуру, тексты, учебные данные и твою команду. Отдельные черновики ученика не отправляются.')}</p>
          <label className="tutor-choice"><input type="checkbox" disabled={busy} checked={includeCode} onChange={event => setIncludeCode(event.target.checked)} />{t('Разрешить передачу исходников шаблонов этого экрана')}</label>
          <label className="tutor-choice"><input type="checkbox" disabled={busy || aiMode === 'adapt'} checked={includeFacts} onChange={event => setIncludeFacts(event.target.checked)} />{t('Передать счётчики моих реальных проверок и самопроверки')}</label>
        </>}
        <p>{t('Сначала увидишь предложение. Применение создаст отдельную версию; предыдущая останется в истории.')}</p>
        <Button type="submit" disabled={busy || !profile.aiConsent?.enabled || !status.available || !prompt.trim()}>{t(busy ? 'Готовим экран…' : 'Получить предложение')}</Button>
      </form>}
      {phase && <p role="status">{phase}</p>}{busy && <Button variant="ghost" onClick={() => request.current?.abort()}>{t('Отменить запрос')}</Button>}
      {proposal && <section className="screen-proposal"><h2>{proposal.spec.title}</h2><p>{proposal.spec.summary}</p><p>{t('Проверено эталонов настоящим Python: ')}{proposal.checked}</p><ol>{proposal.spec.blocks.map(block => <li key={block.id}>{block.title}{' · '}{screenBlockLabel(block.type)}</li>)}</ol><details><summary>{t('Посмотреть структуру и исходники предложения')}</summary><pre>{JSON.stringify(proposal.spec, null, 2)}</pre></details><div className="action-group"><Button disabled={saving} onClick={() => void accept()}>{t('Применить экран')}</Button><Button disabled={saving} variant="secondary" onClick={() => setProposal(null)}>{t('Вернуться к запросу')}</Button></div></section>}
      {error && <p role="alert">{error}</p>}
    </Sheet>
  </div>;
}
