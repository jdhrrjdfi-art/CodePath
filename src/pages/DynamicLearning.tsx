import { interfaceLanguage, t } from "../i18n/locale";
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Sparkles } from 'lucide-react';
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
import { validateCurriculum, validateLearningRequest } from '../content/dynamic-contract.mjs';
import type { Curriculum, DynamicProgram, LearningRequest } from '../domain/dynamic';
import { dynamicMaterial, dynamicProgress, dynamicReady, emptyDynamic, topicFacts } from '../learning/dynamic';
import { useLearning } from '../state/learning-context';
import { DynamicStudy } from './DynamicStudy';
import {PreparedCourse} from './PreparedCourse';
import {preparedCourseId} from '../content/prepared/catalog';
import { studyFacts } from '../learning/dynamic-memory';
import { GuidedCourseStatus } from '../components/GuidedLearning';

export function DynamicLearning({ programId, nodeId }: { programId?: string; nodeId?: string }) {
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
  if(program?.providerKind==='prepared')return <PreparedCourse courseId={preparedCourseId} nodeId={nodeId}/>;
  if (program && nodeId) return <DynamicStudy key={program.id + ':' + nodeId} program={program} nodeId={nodeId} status={status} />;

  async function generate(input: LearningRequest, note: string, includeProgress: boolean, guided: boolean) {
    if (!status.available || !status.session || !profile.aiConsent?.enabled || busy) return;
    const facts = includeProgress && revisionOf ? Object.entries(revisionOf.progress).map(([id, progress]) => id + t(": вопрос=") + Boolean(progress.quizPassedAt) + t(", попыток=") + progress.attempts.length + t(", успешных=") + progress.attempts.filter(attempt => attempt.check.passed).length + t(", без помощи=") + progress.attempts.filter(attempt => attempt.check.passed && !attempt.assisted).length).join('; ') : '';
    try {
      await generation.start({ intent: 'curriculum-plan', planFormat:'ten-lessons-v1', request: validateLearningRequest(input), curriculum: revisionOf?.accepted?.curriculum ?? null, nodeId: null,
        revisionNote: [note, facts].filter(Boolean).join('\n').slice(0, 1000), lessonFormat: 'activities-v2', ...(includeProgress && revisionOf ? { studyFacts: studyFacts({ ...revisionOf, personalization: { enabled: true, at: '' } }) } : {}) }, { ...target, guided }, status.session);
    } catch (problem) { setError((problem as Error).message); }
  }
  return <div className="course-page dynamic-page animate-in">
    <header className="page-intro"><p className="eyebrow">{t("ПЕРСОНАЛЬНОЕ ОБУЧЕНИЕ")}</p><h1>{t("Учиться под свою цель.")}</h1><p>{t("Выбери тему и расскажи, что хочется уметь. ИИ составит программу, подготовит теорию и разные задания, а после темы предложит следующий шаг или встроит закрепление в этот же маршрут.")}</p></header>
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
    <section className="dynamic-library" aria-label={t("Сохранённые программы")}><h2>{t("Мои программы")}</h2>
      {!Object.keys(state.programs).length && <p>{t("Пока пусто. Генерация не начинается без твоего действия и подключённой модели. ")}<a href="#/learn">{t("Подготовленные уроки работают без ИИ.")}</a></p>}
      <ul>{[...Object.values(state.programs)].filter(item=>item.providerKind!=='prepared').reverse().map(item => <li key={item.id}><a href={'#/studio/' + item.id}><BookOpen size={16} /><span>{item.accepted?.curriculum.title ?? item.proposal.title}<small>{item.request.subject.title} · {item.accepted ? t("Принята") : t("Предложение")} · {new Date(item.createdAt).toLocaleDateString()}</small></span><ArrowRight size={16} /></a></li>)}</ul>
      {program && <a className="subtle-link" href="#/studio">{t("Другая программа")}</a>}
    </section>
  </div>;
}

function ProgramRequest({ previous, initial, available, busy, onGenerate }: { previous: DynamicProgram | null; initial?: { languageId: string; groupId: string; goal: string; customLanguage?:string }; available: boolean; busy: boolean; onGenerate: (input: LearningRequest, note: string, progress: boolean, guided: boolean) => void }) {
  const { profile } = useLearning();
  const customInterests = (profile.learningPreferences?.interests ?? []).filter(interest => interest.kind === 'custom');
  const [subject, setSubject] = useState(previous ? previous.request.subject.kind === 'language' ? 'language:' + previous.request.subject.key : previous.request.subject.kind === 'discipline' ? 'discipline:' + previous.request.subject.key : 'topic' : initial ? initial.customLanguage ? 'custom-language' : 'language:' + initial.languageId : '');
  const [topic, setTopic] = useState(previous?.request.subject.kind === 'topic' ? previous.request.subject.title : initial?.customLanguage ?? '');
  const [goal, setGoal] = useState(previous?.request.goal ?? initial?.goal ?? '');
  const [level, setLevel] = useState<LearningRequest['level']>(previous?.request.level ?? 'beginner');
  const [style, setStyle] = useState<LearningRequest['style']>(previous?.request.style ?? 'step-by-step');
  const [locale, setLocale] = useState<LearningRequest['locale']>(previous?.request.locale ?? interfaceLanguage(profile.settings.interfaceLanguage));
  const [note, setNote] = useState('');
  const [progress, setProgress] = useState(false);
  const [guided, setGuided] = useState(!previous);
  const language = languages.find(item => subject === 'language:' + item.id);
  const discipline = studyDomains.find(item => subject === 'discipline:' + item.id);
  const custom = customInterests.find(interest => subject === 'custom:' + interest.id);
  const ownLanguage = normalizedLanguage(topic);
  const ambiguousLanguage = subject === 'custom-language' && /[,/]|\s(?:или|or)\s/i.test(ownLanguage.title);
  const selected = previous?.request.subject ?? (custom ? { kind: custom.subjectKind, key: 'custom-' + custom.id, title: custom.title } : language ? { kind: 'language' as const, key: language.id, title: language.title } : discipline ? { kind: 'discipline' as const, key: discipline.id, title: discipline.title } : topic.trim() && !ambiguousLanguage ? { kind: subject==='custom-language' ? 'language' as const : 'topic' as const, key: subject==='custom-language' ? ownLanguage.id.replace(/[^a-z0-9.-]/g,'-').slice(0,100)||'custom-language' : 'custom-topic', title: subject === 'custom-language' ? ownLanguage.title : topic.trim() } : null);
  return <form className="dynamic-form panel" onSubmit={event => { event.preventDefault(); if (selected) onGenerate({ subject: selected, goal, level, style, locale }, note, progress, guided); }}>
    {ambiguousLanguage && <p role="alert">{t('Укажи один язык. Для нескольких языков создай отдельные программы')}</p>}
    <h2>{previous ? t("Предложить новую версию") : t("Начать персональное обучение")}</h2>
    {previous ? <p>{t("Тема: ")}{previous.request.subject.title}{t(". Прежняя версия, результаты и код не изменятся. Новая начнёт действовать только после принятия.")}</p> : <>
      <label>{t("Что изучать")}<select required value={subject} onChange={event => setSubject(event.target.value)}><option value="">{t("Выбери сам")}</option><optgroup label={t("Языки из существующего каталога")}>{languages.filter(item => item.kind === 'programming').map(item => <option key={item.id} value={'language:' + item.id}>{item.title}</option>)}</optgroup>{customInterests.length > 0 && <optgroup label={t("Твои направления")}>{customInterests.map(interest => <option key={interest.id} value={'custom:' + interest.id}>{interest.title}</option>)}</optgroup>}<optgroup label={t("Направления")}>{studyDomains.map(item => <option key={item.id} value={'discipline:' + item.id}>{item.title}</option>)}</optgroup><option value="custom-language">{t("Другой язык программирования")}</option><option value="topic">{t("Другая тема или специализация")}</option></select></label>
      {(subject === 'topic' || subject === 'custom-language') && <label>{t(subject==='custom-language'?"Название языка программирования":"Тема или специализация")}<input value={topic} maxLength={150} required onChange={event => setTopic(event.target.value)} placeholder={t(subject==='custom-language'?"Например, Zig, Lua или Elixir":"Например, освещение в WebGL")} /></label>}
    </>}
    <label>{t("Зачем тебе это? Необязательно")}<textarea maxLength={600} value={goal} onChange={event => setGoal(event.target.value)} placeholder={t("Что хочется уметь делать")} /></label>
    <div className="dynamic-fields"><label>{t("Знакомство с темой")}<select value={level} onChange={event => setLevel(event.target.value as LearningRequest['level'])}><option value="beginner">{t("Начинаю с нуля")}</option><option value="familiar">{t("Немного знаком")}</option><option value="experienced">{t("Есть опыт")}</option></select></label><label>{t("Как объяснять")}<select value={style} onChange={event => setStyle(event.target.value as LearningRequest['style'])}><option value="step-by-step">{t("По шагам")}</option><option value="examples">{t("Больше примеров")}</option><option value="concise">{t("Кратко")}</option></select></label><label>{t("Язык материалов")}<select value={locale} onChange={event => setLocale(event.target.value as LearningRequest['locale'])}><option value="ru">{t("Русский")}</option><option value="en">English</option></select></label></div>
    {previous && <><label>{t("Что изменить")}<textarea maxLength={600} value={note} onChange={event => setNote(event.target.value)} /></label><label className="dynamic-check"><input type="checkbox" checked={progress} onChange={event => setProgress(event.target.checked)} />{t("Передать сводку попыток этой программы, без кода")}</label></>}
    <p className="dynamic-disclosure">{t("Отправятся выбранная тема, цель, самооценка и стиль")}{previous ? t(", прежняя программа и пожелания к изменению") : ''}{t(". Полный профиль, черновики и история браузера не отправляются. Генерация зависит от подключённой модели; это не готовый статический курс.")}</p>
    <label className="tutor-choice"><input type="checkbox" checked={guided} onChange={event => setGuided(event.target.checked)} />{t("ИИ ведёт обучение: готовит уроки и закрепление автоматически")}</label>
    <p>{guided ? t("Нажимая «Начать обучение», ты разрешаешь принять программу и готовить следующие темы по сводке твоих результатов, без кода. Каждый урок сохраняется. Это несколько запросов к модели, не бесплатный безлимит; после ошибки или отмены автоматического повтора нет. Пауза доступна в программе.") : t("Сначала увидишь предложение и сможешь отредактировать его. Каждый материал запрашивается вручную.")}</p>
    <Button type="submit" disabled={!available || !selected || busy}><Sparkles size={16} />{busy ? t("ИИ составляет программу…") : guided ? t("Начать обучение с ИИ") : t("Создать программу с ИИ")}</Button>
  </form>;
}

function ProgramReview({ program, onAccept, onRevise }: { program: DynamicProgram; onAccept: (curriculum: Curriculum) => void; onRevise: () => void }) {
  const { profile, dispatchDynamic } = useLearning();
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
  return <section className="dynamic-program panel" aria-label={program.accepted ? t("Принятая динамическая программа") : t("Предложение динамической программы")}>
    <p className="eyebrow">{program.accepted ? t("ТВОЙ МАРШРУТ") : t("ПРЕДЛОЖЕНИЕ ИИ")} · {program.providerKind==='prepared'?t('Готовый курс'):modelLabel(program.providerKind)}</p>
    {program.accepted ? <h2>{curriculum.title}</h2> : <label>{t("Название программы")}<input aria-label={t("Название программы")} maxLength={150} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>}
    <p>{curriculum.summary}</p><p>{t("Тема: ")}{program.request.subject.title}{t(". Цель: ")}{program.request.goal || t("Не указана")}.</p>
    <GuidedCourseStatus program={program} />
    <label className="tutor-choice"><input type="checkbox" checked={program.personalization?.enabled ?? false} onChange={event => dispatchDynamic({ kind: 'personalization', programId: program.id, enabled: event.target.checked })} />{t("Учитывать мои результаты при создании следующих тем")}</label>
    <p>{t("С разрешения отправляется краткая сводка только этой программы: попытки, трудности и помощь, без исходников и полного профиля. Материалы уже пройденных тем не переписываются. Отдельный авторазбор кода включается рядом с заданием.")}</p>
    {program.accepted && <p role="status">{t("Тем с проверкой понимания: ")}{studied}{t(" из ")}{curriculum.nodes.length}{t(". Успешных практических попыток: ")}{passed.length}{t(", без помощи: ")}{independent.length}{t(". Это не процент владения языком.")}</p>}
    <ol className="dynamic-nodes">{curriculum.nodes.map((node, index) => {
      const material = dynamicMaterial(state, program, node.id), progress = dynamicProgress(program, node.id);
      return <li key={node.id}><span className="eyebrow">{modulePath(node.moduleId)}</span>
        {program.accepted ? <h3>{index + 1}. {node.title}</h3> : <label>{t("Тема ")}{index + 1}<input value={node.title} maxLength={150} onChange={event => setDraft({ ...draft, nodes: draft.nodes.map(item => item.id === node.id ? { ...item, title: event.target.value } : item) })} /></label>}
        {program.accepted ? <p>{node.outcome}</p> : <label>{t("Чему учиться")}<textarea maxLength={400} value={node.outcome} onChange={event => setDraft({ ...draft, nodes: draft.nodes.map(item => item.id === node.id ? { ...item, outcome: event.target.value } : item) })} /></label>}
        {node.prerequisites.length > 0 && <small>{t("Подготовка: ")}{node.prerequisites.map(id => curriculum.nodes.find(item => item.id === id)?.title).join(', ')}{t(". В новых темах нужны все задания; прошлые результаты прежних версий сохранены.")}</small>}
        {program.accepted && <><p>{material?.content.activitySet ? t("Выполнено заданий: ") + material.content.activitySet.items.filter(item => progress.activities?.entries[item.id]?.attempts.some(attempt => attempt.passed)).length + t(" из ") + material.content.activitySet.items.length : material ? progress.attempts.some(attempt => attempt.check.passed) ? t("Есть успешная практическая проверка") : progress.quizPassedAt ? t("Проверка понимания пройдена") : t("Материал сохранён") : t("Материал ещё не сгенерирован")}</p>{dynamicReady(program, node.id) ? <a className="button button-secondary" href={'#/studio/' + program.id + '/' + node.id}>{material ? t("Продолжить тему") : t("Открыть тему")}<ArrowRight size={15} /></a> : <p>{t("Сначала подготовься по указанным темам.")}</p>}</>}
      </li>;
    })}</ol>
    {error && <p role="alert">{error}</p>}
    {!program.accepted ? <><p>{t("Можно изменить названия и цели тем. Принятие сохраняет эту версию, но не засчитывает знания и не запускает генерацию всех материалов.")}</p><Button onClick={() => { try { onAccept(validateCurriculum(draft)); } catch (problem) { setError((problem as Error).message); } }}>{t("Принять программу")}</Button></> : <Button variant="secondary" onClick={onRevise}>{t("Предложить изменения с ИИ")}</Button>}
  </section>;
}
