import {resetPending} from '../accounts/reset-session';
import { t } from "../i18n/locale";
import { useEffect, useRef, useState } from 'react';
import { generationPending, generationTargetKey } from '../ai/generation-jobs';
import { tutorApi } from '../ai/client';
import type { DynamicProgram } from '../domain/dynamic';
import { guidedWork } from '../learning/guided-learning';
import { emptyDynamic } from '../learning/dynamic';
import { useGeneration } from '../state/generation-context';
import { useLearning } from '../state/learning-context';
import { GenerationProgress } from './GenerationProgress';
import { Button } from './ui';

export function GuidedLearningDriver() {
  const learning = useLearning();
  const generation = useGeneration();
  const busy = useRef(false);
  const retryAfter = useRef(0);
  const latest = useRef({ learning, generation }); latest.current = { learning, generation };
  useEffect(() => {
    let disposed = false;
    async function tick() {
      const { learning, generation } = latest.current;
      if (learning.profile.aiSetup?.mode==='none' || resetPending() || disposed || busy.current || Date.now() < retryAfter.current || !generation.ready || !learning.ready || learning.storageSessionIssue || learning.saveState !== 'saved' || !learning.profile.aiConsent?.enabled || generation.jobs.some(generationPending)) return;
      const route = window.location.hash.split('?')[0].split('/');
      const state = learning.profile.dynamicLearning;
      const program = route[1] === 'studio' ? state?.programs[route[2]] : undefined;
      const work = state && program ? guidedWork(program, state) : null;
      if (!work) return;
      busy.current = true;
      try {
        const status = await tutorApi.status();
        if (disposed || !status.available || !status.session || window.location.hash.split('?')[0].split('/')[2] !== program!.id) { retryAfter.current = Date.now() + 15000; return; }
        await generation.start(work.input, work.target, status.session);
      } catch { retryAfter.current = Date.now() + 15000; } finally { busy.current = false; }
    }
    void tick(); const timer = setInterval(() => void tick(), 1000);
    return () => { disposed = true; clearInterval(timer); };
  }, []);
  return null;
}

export function GuidedProgramList() {
  const { profile } = useLearning();
  const programs = Object.values(profile.dynamicLearning?.programs ?? {}).filter(program => program.guide && program.accepted).reverse();
  if (!programs.length) return null;
  return <section className="dynamic-library panel" aria-label={t("Твои персональные курсы")}><h2>{t("Твои персональные курсы")}</h2><ul>{programs.map(program => {
    const node = program.accepted!.curriculum.nodes.find(item => item.id === program.guide!.currentNodeId);
    return <li key={program.id}><a href={'#/studio/' + program.id + '/' + program.guide!.currentNodeId}><span>{program.accepted!.curriculum.title}<small>{program.request.subject.title} · {program.guide!.finishedAt ? t("Темы программы выполнены") : node?.title ?? t("Продолжить обучение")}</small></span></a></li>;
  })}</ul><p>{t("Программа и материалы созданы ИИ под твою цель. Пройденные уроки не переписываются, а закрепление добавляется в этот же маршрут.")}</p></section>;
}

export function GuidedCourseStatus({ program }: { program: DynamicProgram }) {
  const { profile, dispatchDynamic } = useLearning();
  const generation = useGeneration();
  const [error, setError] = useState('');
  if (!program.guide) return null;
  const guide = program.guide;
  const work = guidedWork(program, profile.dynamicLearning ?? emptyDynamic(), true);
  const current = program.accepted?.curriculum.nodes.find(node => node.id === guide.currentNodeId);
  const viewingCurrent = window.location.hash.split('?')[0] === '#/studio/' + program.id + '/' + guide.currentNodeId;
  const job = work ? generation.jobs.filter(item => generationTargetKey(item.target) === generationTargetKey(work.target)).at(-1) : undefined;
  const blocked = Boolean(work && guide.requested.includes(work.key) && (!job || ['failed', 'cancelled'].includes(job.phase)));
  if(viewingCurrent&&!work&&!guide.finishedAt&&guide.enabled)return null;
  async function retry() {
    if (!work || work.target.kind === 'plan') return;
    try {
      const status = await tutorApi.status();
      if (!status.available || !status.session) throw new Error(t("ИИ недоступен. Сохранённые уроки и проверки продолжают работать."));
      await generation.start(work.input, { ...work.target, automatic: false }, status.session);
    } catch (problem) { setError((problem as Error).message); }
  }
  return <section className="panel guided-course-status" aria-label={t("ИИ ведёт программу")}>
    <h2>{guide.finishedAt ? t("Все темы этой программы выполнены") : work?t("Подготовка занятия"):t("Твоя программа")}</h2>
    <details className="guided-options"><summary>{t("Параметры обучения")}</summary><label className="tutor-choice"><input type="checkbox" checked={guide.enabled} onChange={event => { void dispatchDynamic({ kind: 'guided-enable', programId: program.id, enabled: event.target.checked }); }} />{t("Автоматически готовить следующие уроки и закрепление")}</label>
    <p>{t("Передаются цель и сводка результатов этой программы, без исходников. Запросы расходуют квоту. После ошибки или отмены повтор — только по твоей кнопке; отключить можно здесь или отозвать разрешение ИИ в настройках.")}</p></details>
    {guide.decisions.at(-1) && <p>{t("Почему этот шаг: ")}{guide.decisions.at(-1)!.decision.reason}</p>}
    {current && !guide.finishedAt && !viewingCurrent && <a className="button button-primary" href={'#/studio/' + program.id + '/' + current.id}>{t("Продолжить: ")}{current.title}</a>}
    {work && <GenerationProgress target={work.target} />}
    {blocked && guide.enabled && <Button disabled={!profile.aiConsent?.enabled || generation.jobs.some(generationPending)} onClick={() => void retry()}>{t("Попробовать ещё раз")}</Button>}
    {error && <p role="alert">{error}</p>}
    {guide.finishedAt && <p>{t("Это выполнение твоей программы, не владение всем языком. Любую тему можно открыть снова; прежний код сохранён.")}</p>}
  </section>;
}
