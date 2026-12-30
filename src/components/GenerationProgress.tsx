import {dailyLimit} from '../content/provider-limit.mjs';
import { t } from "../i18n/locale";
import { generationPending, generationTargetKey } from '../ai/generation-jobs';
import type { GenerationTarget } from '../ai/generation-jobs';
import { generationLabels, generationProfileChanged, useGeneration } from '../state/generation-context';
import { useLearning } from '../state/learning-context';
import { ActivityIndicator, Button } from './ui';
import { LessonProgressRing } from './LessonProgressRing';
import { tutorApi } from '../ai/client';
import { recognizedGenerationFailure } from '../ai/generation-failure';
import { useState } from 'react';

export function GenerationProgress({ target }: { target: GenerationTarget }) {
  const {profile}=useLearning();
  const { jobs, error, cancel, reconnect, start } = useGeneration();
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState('');
  const job = jobs.filter(item => generationTargetKey(item.target) === generationTargetKey(target)).at(-1);
  const [stopping,setStopping] = useState(false);
  if(!job&&!error)return null;
  function message() {
    if(!job?.error)return '';
    if(job.phase==='cancelling')return <>
      {t('Отмена пока не подтверждена')}
      <details><summary>{t('Почему нельзя начать заново?')}</summary>{t('Сервер не подтвердил отмену. Чтобы не запустить вторую задачу, проверь связь и повтори отмену.')}</details>
    </>;
    if(job.phase==='cancelled') {
      const consent=t('Генерация и проверка остановлены: согласие отозвано.');
      return job.error===consent||job.error==='Генерация и проверка остановлены: согласие отозвано.'?consent:t('Подготовка остановлена');
    }
    if(job.phase==='disconnected')return t(job.error===generationProfileChanged ? generationProfileChanged : 'Связь прервалась');
    const timeout=t('Подготовка заняла слишком много времени. Попробуй ещё раз');
    if(job.error===timeout||/^(Истекло время|Модель не ответила вовремя|Подготовка заняла|This lesson took too long)/u.test(job.error))return timeout;
    if(job.error.startsWith('Модель не ответила или материал'))return t('Модель не ответила или занятие не прошло проверку');
    if(job.error===dailyLimit||job.error.startsWith('Остатка '))return t(job.error);
    const recognized=recognizedGenerationFailure(job.error);
    if(recognized)return t(recognized);
    return t(job.target.kind==='plan'?'Не удалось создать программу':'Не удалось подготовить занятие');
  }
  async function stop() {
    if (!job || stopping) return;
    setStopping(true);
    try { await cancel(job.id); }
    finally { setStopping(false); }
  }
  async function retry() {
    if (!job || retrying) return;
    setRetrying(true); setRetryError('');
    try {
      const status = await tutorApi.status(AbortSignal.timeout(12000));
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
        {target.kind !== "plan" && ["waiting-model", "generating", "validating", "saving"].includes(job.phase)
          ? <LessonProgressRing /> : <ActivityIndicator size={24} />}
        <p key={job.phase} role="status">{t(job.phase==='validating'?(target.kind==='plan'?'Проверяем программу':'Проверяем занятие'):generationLabels[job.phase])}</p></div>}
      {job.error&&<div role={job.phase==='cancelled'?'status':'alert'}>{message()}</div>}
      {job.phase==='failed'&&<Button variant="secondary" disabled={retrying||!profile.aiConsent?.enabled} onClick={()=>void retry()}>{retrying?t('Повторяем'):t('Повторить')}</Button>}
      {generationPending(job)&&<Button variant="ghost" disabled={stopping} onClick={()=>void stop()}>{t(job.phase==='cancelling'?'Повторить отмену':'Остановить')}</Button>}
      {job.phase==='disconnected'&&<Button variant="secondary" onClick={()=>job.error===generationProfileChanged ? window.location.reload() : void reconnect(job.id)}>{t(job.error===generationProfileChanged ? 'Обновить приложение' : 'Восстановить связь')}</Button>}
    </>}
    {retryError&&<p role="alert">{t(retryError)}</p>}
  </section>;
}
