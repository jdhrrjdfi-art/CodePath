import { t } from "../i18n/locale";
import { generationPending, generationTargetKey } from '../ai/generation-jobs';
import type { GenerationTarget } from '../ai/generation-jobs';
import { generationLabels, useGeneration } from '../state/generation-context';
import { useLearning } from '../state/learning-context';
import { Button } from './ui';
import { LessonProgressRing } from './LessonProgressRing';
import { tutorApi } from '../ai/client';
import { useState } from 'react';

export function GenerationProgress({ target }: { target: GenerationTarget }) {
  const {profile}=useLearning();
  const { jobs, error, cancel, reconnect, start } = useGeneration();
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState('');
  const job = jobs.filter(item => generationTargetKey(item.target) === generationTargetKey(target)).at(-1);
  if(!job&&!error)return null;
  const message=job?.phase==='cancelling'?'Отмена пока не подтверждена':job?.phase==='cancelled'?'Подготовка остановлена':job?.phase==='disconnected'?'Связь прервалась':job?.target.kind==='plan'?'Не удалось создать программу':'Не удалось подготовить занятие';
  async function retry() {
    if (!job || retrying) return;
    setRetrying(true); setRetryError('');
    try {
      const status = await tutorApi.status();
      if (!status.available || !status.session) throw new Error(t('Помощник не подключён'));
      const retryTarget = job.target.kind === 'plan' ? job.target : { ...job.target, automatic: false };
      await start(job.input, retryTarget, status.session);
    } catch (problem) { setRetryError((problem as Error).message || t('Не удалось повторить')) }
    finally { setRetrying(false); }
  }
  return <section className="generation-progress" aria-label={t('Состояние генерации')}>
    {error&&!job?.error&&<p role="alert">{target.kind==='material'?t('Не удалось подготовить занятие. Попробуй ещё раз'):error}</p>}
    {job&&<>
      {generationPending(job)&&<div className="lesson-progress-loading">
        {target.kind !== "plan" && ["waiting-model", "generating", "validating", "saving"].includes(job.phase) && <LessonProgressRing progress={job.phase === "saving" ? 94 : job.phase === "validating" ? 78 : job.phase === "generating" ? 26 : 5} />}
        <p role="status">{t(job.phase==='validating'?(target.kind==='plan'?'Проверяем программу':'Проверяем занятие'):generationLabels[job.phase])}</p></div>}
      {job.error&&<p role={job.phase==='cancelled'?'status':'alert'}>{target.kind==='material'&&job.phase!=='cancelled'?t('Не удалось подготовить занятие. Попробуй ещё раз'):t(message)+': '+t(job.error)}</p>}
      {job.phase==='failed'&&<Button variant="secondary" disabled={retrying||!profile.aiConsent?.enabled} onClick={()=>void retry()}>{retrying?t('Повторяем'):t('Повторить')}</Button>}
      {generationPending(job)&&job.phase!=='cancelling'&&<Button variant="ghost" onClick={()=>void cancel(job.id)}>{t('Остановить')}</Button>}
      {job.phase==='disconnected'&&<Button variant="secondary" onClick={()=>void reconnect(job.id)}>{t('Восстановить связь')}</Button>}
    </>}
    {retryError&&<p role="alert">{t(retryError)}</p>}
  </section>;
}
