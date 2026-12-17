import {onResetIntent, resetPending} from '../accounts/reset-session';
import { t, useInterfaceLanguage } from "../i18n/locale";
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { generationPending, generationTargetKey } from '../ai/generation-jobs';
import { tutorApi } from '../ai/client';
import type { DynamicProgram } from '../domain/dynamic';
import { guidedWork } from '../learning/guided-learning';
import { selectedGuidedPrograms } from '../learning/ai-forecast';
import { emptyDynamic } from '../learning/dynamic';
import { originalCourseSuffix } from '../learning/original-course-navigation';
import { useGeneration } from '../state/generation-context';
import { useLearning } from '../state/learning-context';
import { GenerationProgress } from './GenerationProgress';
import { Button } from './ui';

// Only one studio route is active. Keep connection failure separate from
// persisted job failures: no server job exists until admission succeeds.
let stalled = '';
const listeners = new Set<() => void>();
function subscribe(listener:()=>void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function markStalled(key:string) {
  stalled = key;
  listeners.forEach(listener=>listener());
}

export function GuidedLearningDriver({programId}: {programId?:string}) {
  const learning = useLearning();
  const generation = useGeneration();
  const resetting = useSyncExternalStore(onResetIntent, resetPending, () => false);
  const state = programId ? learning.profile.dynamicLearning : undefined;
  const program = programId ? state?.programs[programId] : undefined;
  const canRequest = Boolean(program && !resetting && learning.profile.aiSetup?.mode !== 'none' &&
    generation.ready && learning.ready && !learning.storageSessionIssue && learning.saveState === 'saved' &&
    learning.profile.aiConsent?.enabled && !generation.jobs.some(generationPending));
  const start = useRef(generation.start);
  start.current = generation.start;
  const inFlight = useRef<Promise<void> | null>(null);
  useEffect(() => {
    if (!canRequest || !state || !program) return;
    const controller = new AbortController();
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const work = guidedWork(program, state);
    if (!work) return;
    const {input, target} = work;

    let attempts = 0;
    markStalled('');
    async function attempt() {
      await inFlight.current;
      if (controller.signal.aborted || resetPending()) return;
      const request = (async () => {
        try {
          const status = await tutorApi.status(AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]));
          const [, route, currentProgram] = window.location.hash.split('?')[0].split('/');
          if (controller.signal.aborted || resetPending() || route !== 'studio' || currentProgram !== programId) return;
          if (status.available && status.session) {
            // The job manager owns retries after submission.
            try { await start.current(input, target, status.session); }
            catch { if (!controller.signal.aborted) markStalled(generationTargetKey(target)); }
            return;
          }
        } catch { /* Only retry the read-only connection check. */ }
        if (controller.signal.aborted) return;
        if (++attempts < 2) retryTimer = setTimeout(() => void attempt(), 3000);
        else markStalled(generationTargetKey(target));
      })();
      inFlight.current = request;
      await request;
      if (inFlight.current === request) inFlight.current = null;
    }
    void attempt();
    return () => { controller.abort(); clearTimeout(retryTimer); };
  }, [canRequest, programId, program, state]);
  return null;
}

export function GuidedProgramList({excludeProgramIds=[]}:{excludeProgramIds?:string[]}={}) {
  const { profile } = useLearning();
  const programs = selectedGuidedPrograms(profile).filter(program => !excludeProgramIds.includes(program.id)).reverse();
  if (!programs.length) return null;
  return <section className="interest-home-grid" aria-label={t("Твои персональные курсы")}>{programs.map(program => {
    const node = program.accepted!.curriculum.nodes.find(item => item.id === program.guide!.currentNodeId);
    return <article className="interest-home-card" data-motion-item key={program.id}><h2>{program.request.subject.title}</h2><p>{program.accepted!.curriculum.title}</p><a className="button button-primary" href={'#/studio/' + program.id + '/' + program.guide!.currentNodeId}>{t('Продолжить обучение')}</a><small>{program.guide!.finishedAt ? t("Темы программы выполнены") : node?.title}</small></article>;
  })}</section>;
}

export function GuidedCourseStatus({ program }: { program: DynamicProgram }) {
  const { profile } = useLearning();
  const generation = useGeneration();
  const [error, setError] = useState('');
  const unavailable = useSyncExternalStore(subscribe, () => stalled, () => '');
  const [checking,setChecking] = useState(false);
  const en = useInterfaceLanguage() === 'en';
  if (!program.guide) return null;
  const guide = program.guide;
  const work = guidedWork(program, profile.dynamicLearning ?? emptyDynamic(), true);
  const current = program.accepted?.curriculum.nodes.find(node => node.id === guide.currentNodeId);
  const currentHref = '#/studio/' + program.id + '/' + guide.currentNodeId;
  const route = window.location.hash.split('?')[0];
  const viewingCurrent = route === currentHref || route === currentHref + '/practice';
  const job = work ? generation.jobs.filter(item => generationTargetKey(item.target) === generationTargetKey(work.target)).at(-1) : undefined;
  const disconnected = work && unavailable === generationTargetKey(work.target);
  const blocked = Boolean(work && (disconnected || guide.requested.includes(work.key)) && (!job || ['failed', 'cancelled'].includes(job.phase)));
  if(viewingCurrent&&!work&&!guide.finishedAt&&guide.enabled)return null;
  async function retry() {
    if (checking || !work || work.target.kind === 'plan') return;
    setChecking(true); setError('');
    try {
      const status = await tutorApi.status(AbortSignal.timeout(12000));
      if (!status.available || !status.session) throw new Error(t("Помощник не подключён"));
      await generation.start(work.input, { ...work.target, automatic: false }, status.session);
    } catch { setError(t('Помощник не подключён')); }
    finally { setChecking(false); }
  }
  const preparingNext = work?.target.kind === 'guidance';
  const stopped = job?.phase === 'cancelled';
  const heading = guide.finishedAt ? t('Все темы этой программы выполнены') : work
    ? preparingNext ? (en ? 'Next lesson' : 'Следующее занятие') : (en ? 'Lesson preparation' : 'Подготовка занятия')
    : (en ? 'Continue your course' : 'Продолжение программы');
  return <section className="panel guided-course-status study-guide-status" aria-label={t('ИИ ведёт программу')}>
    <h2>{heading}</h2>
    {!work && current && !guide.finishedAt && !viewingCurrent && <a className="button button-primary" href={currentHref + originalCourseSuffix(program.id)}>{t('Продолжить обучение')}</a>}
    {work && <GenerationProgress target={work.target} />}
    {stopped && <p>{en ? 'Restart preparation when you’re ready. Previously saved lessons and attempts are kept.' : 'Подготовку можно запустить снова. Сохранённые уроки и попытки останутся.'}</p>}
    {blocked && job?.phase !== 'failed' && guide.enabled && <Button variant="secondary" disabled={checking || !profile.aiConsent?.enabled || generation.jobs.some(generationPending)} onClick={() => void retry()}>{checking ? (en ? 'Checking connection…' : 'Проверяю связь…') : (en ? 'Retry preparation' : 'Повторить подготовку')}</Button>}
    {(error || (disconnected && !checking && !job)) && <p role="alert">{error || t('Помощник не подключён')}</p>}
    {guide.finishedAt && <p>{t('Это выполнение твоей программы, не владение всем языком. Любую тему можно открыть снова; прежний код сохранён.')}</p>}
  </section>;
}
