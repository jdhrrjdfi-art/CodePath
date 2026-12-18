import {ContinueLearning} from '../components/ContinueLearning';
import {nextPersonalNodeId} from '../learning/navigation';
import { originalCourseSuffix } from '../learning/original-course-navigation';
import { interfaceLanguage, t, useInterfaceLanguage } from "../i18n/locale";
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { generationPending, generationTargetKey } from '../ai/generation-jobs';
import { useGeneration } from '../state/generation-context';
import { GenerationProgress } from '../components/GenerationProgress';
import { watchTutorStatus } from '../ai/client';
import type { TutorStatus } from '../ai/contracts';
import { modelLabel } from '../components/AiConnection';
import { AiConsentControl } from '../components/TutorPanel';
import { Button } from '../components/ui';
import { languages } from '../content/catalog';
import { normalizedLanguage } from '../content/execution-contract.mjs';
import { groupProgramSeed } from '../content/language-groups';
import { studyDomains } from '../content/study-domains';
import { learningSubject, planContext } from '../learning/learning-request';
import { validateCurriculum, validateLearningRequest } from '../content/dynamic-contract.mjs';
import type { Curriculum, DynamicProgram, LearningRequest } from '../domain/dynamic';
import { dynamicMaterial, dynamicProgress, dynamicReady, emptyDynamic, topicFacts } from '../learning/dynamic';
import { useLearning } from '../state/learning-context';
import { DynamicStudy } from './DynamicStudy';
import {PreparedCourse} from './PreparedCourse';
import {preparedCourseId} from '../content/prepared/catalog';
import { studyFacts } from '../learning/dynamic-memory';
import { GuidedCourseStatus } from '../components/GuidedLearning';
import '../styles/study-flow.css';

export function DynamicLearning({ programId, nodeId, mode }: { programId?: string; nodeId?: string; mode?: string }) {
  const locale = useInterfaceLanguage();
  const query = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
  const { profile, dispatchDynamic } = useLearning();
  const requestedLanguage = languages.find(language => language.kind === 'programming' && language.id === query.get('language'));
  const requestedCustom = query.get('customLanguage')?.trim().slice(0,150);
  const savedGoal = requestedLanguage ? profile.languageLearning?.[requestedLanguage.id]?.goal : undefined;
  const groupSeed = groupProgramSeed(query.get('language'), query.get('group'));
  const goalTitles = { language: t("Изучить язык с нуля"), work: t("Использовать язык в работе"), projects: t("Создавать свои проекты"), skill: t("Освоить конкретный навык"), improve: t("Усовершенствовать знания"), custom: t("Своя цель"), unsure: t("Пока не определился") };
  const initial = requestedLanguage ? { languageId: requestedLanguage.id, groupId: groupSeed?.groupId ?? 'all', goal: [savedGoal ? savedGoal.description.trim() || goalTitles[savedGoal.kind] : '', groupSeed?.goal ?? ''].filter(Boolean).join('\n').slice(0, 600) } : requestedCustom ? {languageId:'custom-language',groupId:'all',goal:'',customLanguage:normalizedLanguage(requestedCustom).title} : groupSeed;
  const state = profile.dynamicLearning ?? emptyDynamic();
  const program = programId && Object.hasOwn(state.programs, programId) ? state.programs[programId] : undefined;
  const [status, setStatus] = useState<TutorStatus>({ available: false, session: null });
  const statusRequest = useRef<AbortController | null>(null);
  function refreshStatus() {
    statusRequest.current?.abort();
    const controller = new AbortController();
    statusRequest.current = controller;
    void watchTutorStatus(setStatus, controller.signal).catch(() => { if (!controller.signal.aborted) setError(t('Не удалось проверить подключение.')); });
  }
  const [error, setError] = useState('');
  const [revisionOf, setRevisionOf] = useState<DynamicProgram | null>(null);
  const generation = useGeneration();
  const target = { kind: 'plan' as const, parentId: revisionOf?.id };
  const busy = generation.jobs.some(job => generationPending(job) && generationTargetKey(job.target) === generationTargetKey(target));
  useEffect(() => {
    refreshStatus();
    return () => { statusRequest.current?.abort(); };
  }, []);
  useEffect(() => { setError(''); setRevisionOf(null); }, [programId, nodeId]);
  if(program?.providerKind==='prepared')return <PreparedCourse courseId={preparedCourseId} nodeId={nodeId} mode={mode}/>;
  if(program&&program.request.locale!==interfaceLanguage(profile.settings.interfaceLanguage)&&query.get('original')!=='1'){
    const original=new URLSearchParams(query);original.set('original','1');
    const originalHref=window.location.hash.split('?')[0]+'?'+original.toString();
    return <div className="course-page dynamic-page">
      <header className="page-intro"><h1>{t('Язык занятия')}</h1></header>
      <section className="panel">
        <p>{t('Этот материал сохранён на другом языке. Можно подготовить занятия на языке интерфейса или открыть оригинал')}</p>
        <ContinueLearning language={program.request.subject.key} title={program.request.subject.title}
          subjectKind={program.request.subject.kind==='language'?'language':'topic'} subjectKey={program.request.subject.key}/>
        <a className="button button-secondary" href={originalHref}>{t('Открыть оригинал')}</a>
      </section>
    </div>;
  }
  if (program && nodeId) return <DynamicStudy key={program.id + ':' + nodeId} program={program} nodeId={nodeId} status={status} mode={mode} />;

  async function generate(input: LearningRequest, note: string, includeProgress: boolean, guided: boolean) {
    if (!status.available || !status.session || !profile.aiConsent?.enabled || busy) return;
    const subject=learningSubject(input.subject);
    const adaptive=planContext(profile,subject);
    const facts = includeProgress && revisionOf ? Object.entries(revisionOf.progress).map(([id, progress]) => id + t(": вопрос=") + Boolean(progress.quizPassedAt) + t(", попыток=") + progress.attempts.length + t(", успешных=") + progress.attempts.filter(attempt => attempt.check.passed).length + t(", без помощи=") + progress.attempts.filter(attempt => attempt.check.passed && !attempt.assisted).length).join('; ') : '';
    try {
      await generation.start({ intent: 'curriculum-plan', planFormat:'ten-lessons-v1', request: validateLearningRequest({...input,subject,...(!revisionOf?{level:adaptive.level,style:adaptive.style,goal:input.goal.trim()||adaptive.goal}:{})}), curriculum: revisionOf?.accepted?.curriculum ?? null, nodeId: null,
        revisionNote: [note, revisionOf?facts:adaptive.revisionNote].filter(Boolean).join('\n').slice(0, 1000), lessonFormat: 'activities-v2', ...(includeProgress && revisionOf ? { studyFacts: studyFacts({ ...revisionOf, personalization: { enabled: true, at: '' } },profile.dynamicLearning) } : {}) }, { ...target, guided }, status.session);
    } catch (problem) { setError((problem as Error).message); }
  }
  return <div className="course-page dynamic-page animate-in">
    <header className="page-intro study-flow-intro">
      <h1>{t(program ? 'Твоя программа' : 'Начать обучение')}</h1>
      {!program && !programId && <p>{locale === 'en' ? 'Choose a subject and a goal. Your first lesson starts with a short explanation, then practice.' : 'Выбери тему и цель. В первом занятии будет короткая теория, затем практика.'}</p>}
    </header>
    {error && <p role="alert" className="error-banner">{error}</p>}
    {programId && !program && <p role="alert">{t("Программа не найдена. Ничего не заменено другим курсом.")}</p>}
    {program && !revisionOf ? <ProgramReview key={program.id} program={program} onAccept={curriculum => {
      try { dispatchDynamic({ kind: 'accept', programId: program.id, curriculum }); setError(''); } catch (problem) { setError((problem as Error).message); }
    }} onRevise={() => setRevisionOf(program)} /> : <>
      {!status.available&&<p role="status">{t("Помощник не подключён")} <a href="#/settings?section=ai">{t("Настройки ИИ")}</a></p>}
      <AiConsentControl />
      <ProgramRequest key={revisionOf?.id ?? 'new:' + (initial?.languageId ?? '') + ':' + (initial?.groupId ?? '') + ':' + (requestedCustom??'')} initial={initial} previous={revisionOf} busy={busy} available={Boolean(profile.aiConsent?.enabled && status.available && status.session)} onGenerate={generate} />
      <GenerationProgress target={target} />
      {revisionOf && !busy && <Button variant="ghost" onClick={() => setRevisionOf(null)}>{t("Вернуться к принятой версии")}</Button>}
    </>}
  </div>;
}

function ProgramRequest({ previous, initial, available, busy, onGenerate }: { previous: DynamicProgram | null; initial?: { languageId: string; groupId: string; goal: string; customLanguage?:string }; available: boolean; busy: boolean; onGenerate: (input: LearningRequest, note: string, progress: boolean, guided: boolean) => void }) {
  const { profile } = useLearning();
  const customInterests = (profile.learningPreferences?.interests ?? []).filter(interest => interest.kind === 'custom');
  const [subject, setSubject] = useState(previous ? previous.request.subject.kind === 'language' ? 'language:' + previous.request.subject.key : previous.request.subject.kind === 'discipline' ? 'discipline:' + previous.request.subject.key : 'topic' : initial ? initial.customLanguage ? 'custom-language' : 'language:' + initial.languageId : '');
  const [topic, setTopic] = useState(previous?.request.subject.kind === 'topic' ? previous.request.subject.title : initial?.customLanguage ?? '');
  const [goal, setGoal] = useState(previous?.request.goal ?? initial?.goal ?? '');
  const level:LearningRequest['level']=previous?.request.level ?? 'beginner';
  const style:LearningRequest['style']=previous?.request.style ?? 'examples';
  const locale:LearningRequest['locale']=interfaceLanguage(profile.settings.interfaceLanguage);
  const [note, setNote] = useState('');
  const progress=profile.aiSetup?.mode!=='none';
  const guided=true;
  const language = languages.find(item => subject === 'language:' + item.id);
  const discipline = studyDomains.find(item => subject === 'discipline:' + item.id);
  const custom = customInterests.find(interest => subject === 'custom:' + interest.id);
  const ownLanguage = normalizedLanguage(topic);
  const ambiguousLanguage = subject === 'custom-language' && /[,/]|\s(?:или|or)\s/i.test(ownLanguage.title);
  const selected = previous?.request.subject ?? (custom ? { kind: custom.subjectKind, key: 'custom-' + custom.id, title: custom.title } : language ? { kind: 'language' as const, key: language.id, title: language.title } : discipline ? { kind: 'discipline' as const, key: discipline.id, title: discipline.title } : topic.trim() && !ambiguousLanguage ? { kind: subject==='custom-language' ? 'language' as const : 'topic' as const, key: subject==='custom-language' ? ownLanguage.id.replace(/[^a-z0-9.-]/g,'-').slice(0,100)||'custom-language' : 'custom-topic', title: subject === 'custom-language' ? ownLanguage.title : topic.trim() } : null);
  return <form className="dynamic-form panel study-start-form" onSubmit={event => { event.preventDefault(); if (selected) onGenerate({ subject: selected, goal, level, style, locale }, note, progress, guided); }}>
    {ambiguousLanguage && <p role="alert">{t('Укажи один язык. Для нескольких языков создай отдельные программы')}</p>}
    {previous&&<h2>{t("Предложить новую версию")}</h2>}
    {previous ? <p>{t('Тема: ')}{previous.request.subject.title}{locale === 'en' ? '. The previous version, results and code will be kept.' : '. Прежняя версия, результаты и код сохранятся.'}</p> : <>
      <label>{t("Что изучать")}<select required value={subject} onChange={event => setSubject(event.target.value)}><option value="">{t("Выбери сам")}</option><optgroup label={t("Языки из существующего каталога")}>{languages.filter(item => item.kind === 'programming').map(item => <option key={item.id} value={'language:' + item.id}>{item.title}</option>)}</optgroup>{customInterests.length > 0 && <optgroup label={t("Твои направления")}>{customInterests.map(interest => <option key={interest.id} value={'custom:' + interest.id}>{interest.title}</option>)}</optgroup>}<optgroup label={t("Направления")}>{studyDomains.map(item => <option key={item.id} value={'discipline:' + item.id}>{item.title}</option>)}</optgroup><option value="custom-language">{t("Другой язык программирования")}</option><option value="topic">{t("Другая тема или специализация")}</option></select></label>
      {(subject === 'topic' || subject === 'custom-language') && <label>{t(subject==='custom-language'?"Название языка программирования":"Тема или специализация")}<input value={topic} maxLength={150} required onChange={event => setTopic(event.target.value)} placeholder={t(subject==='custom-language'?"Например, Zig, Lua или Elixir":"Например, освещение в WebGL")} /></label>}
    </>}
    <label>{t("Зачем тебе это? Необязательно")}<textarea maxLength={600} value={goal} onChange={event => setGoal(event.target.value)} placeholder={t("Что хочется уметь делать")} /></label>
    {previous && <label>{t("Что изменить")}<textarea maxLength={600} value={note} onChange={event => setNote(event.target.value)} /></label>}
    <Button type="submit" disabled={!available || !selected || busy}><Sparkles size={16} aria-hidden="true" />{busy ? t('Готовим программу') : previous ? (locale === 'en' ? 'Create a new version' : 'Создать новую версию') : t('Продолжить обучение')}</Button>
  </form>;
}

function ProgramReview({ program, onAccept, onRevise }: { program: DynamicProgram; onAccept: (curriculum: Curriculum) => void; onRevise: () => void }) {
  const { profile } = useLearning();
  const state = profile.dynamicLearning ?? emptyDynamic();
  const [draft, setDraft] = useState(() => structuredClone(program.proposal));
  const [error, setError] = useState('');
  const curriculum = program.accepted?.curriculum ?? draft;
  const studied = Object.values(program.progress).filter(progress => topicFacts(progress).understood).length;
  const passed = Object.values(program.progress).flatMap(progress => [...progress.attempts, ...Object.values(progress.activities?.entries ?? {}).flatMap(entry => entry.attempts.filter(attempt => attempt.check).map(attempt => ({ ...attempt, check: attempt.check! })))]).filter(attempt => attempt.check.passed);
  const independent = passed.filter(attempt => !attempt.assisted);
  function modulePath(id: string): string {
    const module = curriculum.modules.find(item => item.id === id)!;
    return (module.parentId ? modulePath(module.parentId) + ' / ' : '') + module.title;
  }
  if (program.accepted) {
    const next = nextPersonalNodeId(program);
    const nextIndex = curriculum.nodes.findIndex(item => item.id === next);
    const nextNode = curriculum.nodes[nextIndex];
    return <section className="dynamic-program panel simple-program study-program-card" aria-label={t('Принятая динамическая программа')}>
      <h2>{t(curriculum.title)}</h2>
      {nextNode ? <div className="study-program-next">
        <p className="study-flow-kicker">{program.request.locale === 'en' ? 'Lesson' : 'Урок'} {nextIndex + 1} / {curriculum.nodes.length}</p>
        <p>{t(nextNode.title)}</p>
      </div> : <p role="status">{t('Программа пройдена')}</p>}
      <div className="action-group study-program-actions">
        {nextNode && <a className="button button-primary" href={'#/studio/' + program.id + '/' + nextNode.id + originalCourseSuffix(program.id)}>{t('Продолжить обучение')}<ArrowRight size={17} aria-hidden="true" /></a>}
        <Button variant="secondary" onClick={onRevise}>{t('Изменить программу')}</Button>
      </div>
    </section>;
  }
  return <section className="dynamic-program panel" aria-label={program.accepted ? t("Принятая динамическая программа") : t("Предложение динамической программы")}>
    <p className="eyebrow">{program.accepted ? t("ТВОЙ МАРШРУТ") : t("ПРЕДЛОЖЕНИЕ ИИ")} · {program.providerKind==='prepared'?t('Готовый курс'):modelLabel(program.providerKind)}</p>
    {program.accepted ? <h2>{curriculum.title}</h2> : <label>{t("Название программы")}<input aria-label={t("Название программы")} maxLength={150} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>}
    <p>{curriculum.summary}</p><p>{t("Тема: ")}{program.request.subject.title}{t(". Цель: ")}{program.request.goal || t("Не указана")}.</p>
    <GuidedCourseStatus program={program} />
    <p>{t("С разрешения отправляется краткая сводка только этой программы: попытки, трудности и помощь, без исходников и полного профиля. Материалы уже пройденных тем не переписываются. Отдельный авторазбор кода включается рядом с заданием.")}</p>
    {program.accepted && <p role="status">{t("Тем с проверкой понимания: ")}{studied}{t(" из ")}{curriculum.nodes.length}{t(". Успешных практических попыток: ")}{passed.length}{t(", без помощи: ")}{independent.length}{t(". Это не процент владения языком.")}</p>}
    <ol className="dynamic-nodes">{curriculum.nodes.map((node, index) => {
      const material = dynamicMaterial(state, program, node.id), progress = dynamicProgress(program, node.id);
      return <li key={node.id}><span className="eyebrow">{modulePath(node.moduleId)}</span>
        {program.accepted ? <h3>{index + 1}. {node.title}</h3> : <label>{t("Тема ")}{index + 1}<input value={node.title} maxLength={150} onChange={event => setDraft({ ...draft, nodes: draft.nodes.map(item => item.id === node.id ? { ...item, title: event.target.value } : item) })} /></label>}
        {program.accepted ? <p>{node.outcome}</p> : <label>{t("Чему учиться")}<textarea maxLength={400} value={node.outcome} onChange={event => setDraft({ ...draft, nodes: draft.nodes.map(item => item.id === node.id ? { ...item, outcome: event.target.value } : item) })} /></label>}
        {node.prerequisites.length > 0 && <small>{t("Подготовка: ")}{node.prerequisites.map(id => curriculum.nodes.find(item => item.id === id)?.title).join(', ')}{t(". В новых темах нужны все задания; прошлые результаты прежних версий сохранены.")}</small>}
        {program.accepted && <><p>{material?.content.activitySet ? t("Выполнено заданий: ") + material.content.activitySet.items.filter(item => progress.activities?.entries[item.id]?.attempts.some(attempt => attempt.passed)).length + t(" из ") + material.content.activitySet.items.length : material ? progress.attempts.some(attempt => attempt.check.passed) ? t("Есть успешная практическая проверка") : progress.quizPassedAt ? t("Проверка понимания пройдена") : t("Материал сохранён") : t("Материал ещё не сгенерирован")}</p>{dynamicReady(program, node.id) ? <a className="button button-secondary" href={'#/studio/' + program.id + '/' + node.id + originalCourseSuffix(program.id)}>{material ? t("Продолжить тему") : t("Открыть тему")}<ArrowRight size={15} /></a> : <p>{t("Сначала подготовься по указанным темам.")}</p>}</>}
      </li>;
    })}</ol>
    {error && <p role="alert">{error}</p>}
    {!program.accepted && <><p>{t("Можно изменить названия и цели тем")}</p><Button onClick={() => { try { onAccept(validateCurriculum(draft)); } catch (problem) { setError((problem as Error).message); } }}>{t("Принять программу")}</Button></>}
  </section>;
}
