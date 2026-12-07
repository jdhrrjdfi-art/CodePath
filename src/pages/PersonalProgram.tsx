import {revealNavigationTarget} from '../appearance/navigation-target';
import {LearningPreferencesSettings} from '../components/LearningPreferencesSettings';
import { dateLocale, t } from "../i18n/locale";
import { useEffect, useRef, useState } from 'react';
import { tutorApi, watchTutorStatus } from '../ai/client';
import type { TutorStatus } from '../ai/contracts';
import { modelLabel } from '../components/AiConnection';
import { AiConsentControl } from '../components/TutorPanel';
import { tutorClientTimeoutMs } from '../ai/request-timeout';
import { LanguageGoal } from '../components/LanguageGoal';
import { Button } from '../components/ui';
import { languages } from '../content/catalog';
import { activeProgram, programReviewReason, programSnapshot } from '../learning/programs';
import { chosenLanguageIds, languageSkills } from '../learning/skills';
import { useLearning } from '../state/learning-context';
import type { ProgramRevision } from '../domain/program';
import { programPreparedLessonIds, programStepHref, programStepProgress, programStepReady } from '../learning/program-practice';

const actionLabels = { learn: 'Изучить', practice: 'Попрактиковаться', review: 'Повторить', diagnose: 'Проверить знания' };
const styleLabels = { 'step-by-step': 'Пошаговые объяснения', examples: 'Больше примеров', concise: 'Краткие объяснения' };
const difficultyLabels = { get intro() { return t("Введение"); }, basic: 'Основы', transfer: 'Самостоятельная новая задача' };

export function PersonalProgram({ languageId }: { languageId: string }) {
  const { profile, updateLanguage, proposeProgram, decideProgram } = useLearning();
  const [status, setStatus] = useState<TutorStatus>({ available: false, session: null });
  const statusRequest = useRef<AbortController | null>(null);
  function refreshStatus() {
    statusRequest.current?.abort();
    const controller = new AbortController();
    statusRequest.current = controller;
    void watchTutorStatus(setStatus, controller.signal).catch(() => { if (!controller.signal.aborted) setStatus({ available: false, session: null }); });
  }
  const [includeFacts, setIncludeFacts] = useState(false);
  const [includeGoal, setIncludeGoal] = useState(false);
  const [includePrevious, setIncludePrevious] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [question, setQuestion] = useState('');
  const request = useRef<AbortController | null>(null);
  const goalRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLElement>(null);
  const skills = languageSkills(languageId);
  const language = profile.languageLearning?.[languageId];
  const state = language?.program;
  const active = activeProgram(profile, languageId);
  const pending = state?.revisions.filter(revision => !state.decisions.some(decision => decision.revisionId === revision.id)).at(-1);
  const snapshot = programSnapshot(profile, languageId);
  const reason = programReviewReason(profile, languageId);
  const startingPoint = state?.startingPoint ?? 'evidence';
  useEffect(() => {
    refreshStatus();
    return () => { statusRequest.current?.abort(); request.current?.abort(); };
  }, [languageId]);
  useEffect(() => { if (!profile.aiConsent?.enabled) request.current?.abort(); }, [profile.aiConsent?.enabled]);
  if (!chosenLanguageIds(profile).includes(languageId)) return <div className="course-page"><h1>{t("Сначала выбери язык")}</h1><p>{t("Программа не добавляет языки за тебя. Старая история остаётся на месте.")}</p><LearningPreferencesSettings label="Изменить предпочтения"/></div>;

  function startPreference(value: 'zero' | 'evidence') {
    updateLanguage(languageId, { program: { ...state, schemaVersion: 1, revisions: state?.revisions ?? [], decisions: state?.decisions ?? [], startingPoint: value } });
  }
  async function generate() {
    if (!profile.aiConsent?.enabled || !status.session || busy || !skills.length) return;
    const controller = new AbortController(); request.current = controller;
    const timer = setTimeout(() => controller.abort(), tutorClientTimeoutMs(status.engine));
    setBusy(true); setError('');
    try {
      const output = await tutorApi.generateProgram({
        consent: true, languageId, question: question.trim() || (active ? t("Пересмотри будущие шаги по новым результатам, сохрани историю.") : t("Предложи подходящую программу внутри этого языка.")),
        startingPoint, completedLessonIds: includeFacts ? skills.flatMap(skill => skill.lessonId && profile.completed[skill.lessonId] ? [skill.lessonId] : []) : [],
        facts: [], programFacts: includeFacts ? snapshot.facts : [], preparedLessonIds: includeFacts ? programPreparedLessonIds(profile, languageId) : [],
        goal: includeGoal && language?.goal ? language.goal.kind + ': ' + language.goal.description : undefined,
        previousProgram: includePrevious ? active?.proposal : undefined,
      }, skills, status.session, controller.signal);
      if (controller.signal.aborted) return;
      proposeProgram(languageId, output.proposal, output.providerKind, snapshot);
    } catch (problem) { setError(controller.signal.aborted ? t("Запрос отменён. Текущая программа и код не изменены.") : problem instanceof Error ? problem.message : t("Не удалось сохранить предложение")); }
    finally { clearTimeout(timer); setBusy(false); request.current = null; }
  }
  function decide(revision: ProgramRevision, accept: boolean) {
    try { decideProgram(languageId, revision.id, accept); setError(''); }
    catch (problem) { setError(problem instanceof Error ? problem.message : t("Не удалось сохранить выбор")); }
  }
  function openGoal() {
    const details = goalRef.current?.querySelector('details');
    if (details) { details.open = true; revealNavigationTarget(details); }
  }
  function steps(revision: ProgramRevision) {
    return <ol className="program-steps">{revision.proposal.steps.map((step, index) => {
      const skill = skills.find(item => item.id === step.skillId)!;
      const reference = { languageId, revisionId: revision.id, stepIndex: index };
      const accepted = state?.decisions.some(decision => decision.revisionId === revision.id && decision.action === 'accepted');
      const progress = accepted ? programStepProgress(profile, reference) : undefined;
      return <li key={index}>
        <div><span className="eyebrow">{index + 1}. {actionLabels[step.action]} · {difficultyLabels[step.difficulty]}</span><h3>{skill.title}</h3></div>
        <p>{step.reason}</p><p>{t("Цель шага: ")}{step.practiceCount}{t(" разных проверенных заданий. ")}{progress ? t("Готово ") + progress.completed + t(" из ") + progress.total + t(". Без подсказок: ") + progress.independent + '.' : t("Пока это предложение, а не выполненные задания.")} {profile.completed[skill.lessonId!] ? t("Авторский урок завершён; это не оценка владения всем навыком.") : t("Авторский урок ещё не завершён, его результат считается отдельно.")}</p>
        <details className="program-evidence"><summary>{t("На чём основан шаг?")}</summary><p>{step.evidenceIds.length ? step.evidenceIds.join(', ') : t("Стартовая последовательность, без заявления о твоих знаниях.")}</p></details>
        {accepted && (programStepReady(profile, reference) ? <Button variant="secondary" onClick={() => {
          updateLanguage(languageId, { path: { skillIds: [...new Set([...(language?.path.skillIds ?? []), skill.id])], currentSkillId: skill.id } });
          window.location.hash = programStepHref(reference) + '/practice';
        }}>{step.action === 'learn' ? t("Изучить шаг") : t("Открыть практику шага")}</Button> : <p>{t("Сначала пройди подготовку в уроке или программе: ")}{skill.prerequisites.map(dependency => skills.find(parent => parent.id === dependency.skillId)?.title).join(', ')}.</p>)}
      </li>;
    })}</ol>;
  }
  function target(revision: ProgramRevision) {
    const skill = skills.find(item => item.id === revision.proposal.targetSkillId);
    return skill && <p>{t("Дальняя цель: ")}{skill.title}.{skill.availability !== 'verified' && t(" Материал пока готовится. Готового урока и кнопки запуска нет.")}</p>;
  }
  return <div className="course-page personal-program">
    <header className="page-intro"><p className="eyebrow">{t("ТОЛЬКО ВНУТРИ ВЫБРАННОГО ЯЗЫКА")}</p><h1>{t("Моя программа · ")}{languages.find(item => item.id === languageId)?.title ?? languageId}</h1><p>{t("Модель предлагает будущие шаги. Только ты решаешь, принимать ли их; код и прежние результаты не переписываются.")}</p></header>
    <div className="skill-actions"><Button variant="secondary" onClick={() => revealNavigationTarget(formRef.current)}>{t("Что изучать дальше?")}</Button><Button variant="ghost" onClick={openGoal}>{t("Изменить цель")}</Button><a className="button button-secondary" href={'#/skills/' + languageId}>{t("Другой путь")}</a><a className="subtle-link" href="#/knowledge">{t("Мои знания")}</a></div>
    <div ref={goalRef}><LanguageGoal key={languageId} languageId={languageId} /></div>
    <section className="settings-section"><h2>{t("На что опираемся")}</h2><p>{t("Текущий выбор: ")}{skills.find(skill => skill.id === language?.path.currentSkillId)?.title ?? t("тема ещё не выбрана")}.</p>
      <p>{snapshot.facts.some(fact => fact.independent >= 3 && fact.transfer >= 1) ? t("Есть несколько самостоятельных решений и проверка в другой задаче. Это основания для следующего шага, не оценка знания всего языка.") : t("Для оценки самостоятельности пока недостаточно новых проверок. Пройденные уроки сохранены.")}</p>
      <details><summary>{t("Посмотреть фактические результаты")}</summary>{snapshot.facts.filter(fact => fact.evidenceIds.length || fact.theory).map(fact => <p key={fact.skillId}><strong>{skills.find(skill => skill.id === fact.skillId)?.title}</strong>{t(": самостоятельно с актуальной проверкой ")}{fact.independent}{t(", в другой задаче ")}{fact.transfer}{t(", с помощью ")}{fact.assisted}{t(", затруднений ")}{fact.difficulties}.{fact.historical && t(" Есть историческое завершение урока.")}</p>)}<p>{t("Теория, выбранная цель и старый результат без новой проверки не доказывают самостоятельное владение. Подробная история сохранена в «Мои знания».")}</p></details>
    </section>
    {active ? <section className="settings-section" aria-label={t("Принятая программа")}><h2>{t("Твоя программа · версия ")}{active.version} · {active.proposal.steps.length} {t("уроков")}</h2><p>{active.proposal.summary}</p><p>{t("Стиль в предложении: ")}{styleLabels[active.proposal.explanationStyle]} · {modelLabel(active.providerKind)}.</p>{target(active)}{steps(active)}</section>
      : <section className="settings-section"><h2>{t("Программа ещё не выбрана")}</h2><p>{t("Можно учиться через дерево навыков без ИИ. Для персонального AI-предложения нужен подключённый провайдер и отдельный запрос.")}</p><a className="button button-secondary" href={'#/skills/' + languageId}>{t("Выбрать навыки самому")}</a></section>}
    {reason && <p role="status">{reason}</p>}
    {pending && <section className="settings-section program-proposal" aria-label={t("Предложение программы")}><h2>{t("Предложение ИИ · версия ")}{pending.version}</h2><p>{pending.proposal.summary}</p>{target(pending)}{steps(pending)}<p>{t("Это ещё не твой маршрут. Принятие не завершает уроки и не запускает код.")}</p><div className="skill-actions"><Button onClick={() => decide(pending, true)}>{t("Принять программу")}</Button><Button variant="ghost" onClick={() => decide(pending, false)}>{t("Оставить без изменений")}</Button></div></section>}
    <section ref={formRef} className="settings-section" aria-label={t("Запрос программы")}><h2>{active ? t("Пересмотреть программу") : t("Предложение AI Learning Architect")}</h2>{!status.available&&<p role="status">{t("Помощник не подключён")} <a href="#/settings?section=ai">{t("Настройки ИИ")}</a></p>}
      <p>{t("Смена цели или новые результаты не запускают генерацию автоматически. Принятые шаги открывают отдельные серии: количество и сложность реально управляют практикой, изучение включает теорию, повторение позволяет попробовать самому. Персональные объяснения и короткая диагностика ещё в работе; стиль пока только предложение. Сейчас доступны три навыка Python.")}</p>
      <label>{t("Как начать?")}<select value={startingPoint} onChange={event => startPreference(event.target.value as 'zero' | 'evidence')}><option value="zero">{t("С самого начала")}</option><option value="evidence">{t("Учесть переданные результаты")}</option></select></label>
      <p>{t("Это предпочтение, а не подтверждение знаний. Короткая практическая диагностика пока не зарегистрирована.")}</p>
      <label>{t("Пожелание, если хочешь")}<textarea maxLength={1000} value={question} onChange={event => setQuestion(event.target.value)} /></label>
      <AiConsentControl /><p>{t("Всегда отправляются язык, выбранное начало и пожелание. Код и полный профиль не отправляются. Отдельно можно добавить:")}</p>
      <label className="tutor-choice"><input type="checkbox" checked={includeGoal} onChange={event => setIncludeGoal(event.target.checked)} />{t("Отправить цель этого языка")}</label>
      <label className="tutor-choice"><input type="checkbox" checked={includeFacts} onChange={event => setIncludeFacts(event.target.checked)} />{t("Отправить сводку подтверждённых проверок и исторических результатов")}</label>
      {active && <label className="tutor-choice"><input type="checkbox" checked={includePrevious} onChange={event => setIncludePrevious(event.target.checked)} />{t("Отправить действующую программу для пересмотра")}</label>}
      <Button disabled={!status.available || !profile.aiConsent?.enabled || !skills.length || busy} onClick={() => void generate()}>{busy ? t("Готовлю предложение…") : active ? t("Запросить пересмотр") : t("Запросить программу у ИИ")}</Button>
      {busy && <Button variant="ghost" onClick={() => request.current?.abort()}>{t("Отменить запрос")}</Button>}
      {!skills.length && <p>{t("Проверенных уроков этого языка пока нет. Другой язык не будет добавлен вместо него.")}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
    {state && state.revisions.length > 0 && <details className="settings-section"><summary>{t("История версий программы (")}{state.revisions.length})</summary>{state.revisions.map(revision => <article key={revision.id}><h3>{t("Версия ")}{revision.version}</h3><time dateTime={revision.createdAt}>{new Date(revision.createdAt).toLocaleString(dateLocale())}</time><p>{revision.proposal.summary}</p><p>{state.decisions.find(decision => decision.revisionId === revision.id)?.action === 'accepted' ? t("Принята пользователем") : state.decisions.some(decision => decision.revisionId === revision.id) ? t("Отклонена, маршрут не менялся") : t("Не принята")} · {modelLabel(revision.providerKind)}</p>{revision.id !== active?.id && state.decisions.some(decision => decision.revisionId === revision.id && decision.action === 'accepted') && steps(revision)}</article>)}</details>}
  </div>;
}
