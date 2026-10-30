import { t } from "../i18n/locale";
import { generationPending, generationTargetKey } from '../ai/generation-jobs';
import type { GenerationTarget } from '../ai/generation-jobs';
import { generationLabels, useGeneration } from '../state/generation-context';
import { Button } from './ui';

export function GenerationProgress({ target }: { target: GenerationTarget }) {
  const { jobs, error, cancel, reconnect } = useGeneration();
  const job = jobs.filter(item => generationTargetKey(item.target) === generationTargetKey(target)).at(-1);
  return <section className="generation-progress" aria-label={t("Состояние генерации")}>
    {error && <p role="alert">{error}</p>}
    {job && <><p role="status"><strong>{job.phase === 'validating' ? job.target.kind === 'plan' ? t("Проверка структуры программы") : job.target.kind === 'material' ? t("Проверка примеров и заданий") : t("Проверка следующего учебного шага") : t(generationLabels[job.phase])}</strong></p>
      <details className="generation-details"><summary>{t("Подробнее")}</summary><small>{t("Задача ")}{job.id.slice(0, 8)} · {job.input.request.subject.title}</small>
      <details><summary>{t("Запрос к этой задаче")}</summary><p>{job.input.request.subject.title} · {job.input.request.goal || t("Цель не указана")}</p></details>
      {generationPending(job) && <p>{t("Можно перейти в другой раздел или вкладку. Модель продолжает работу на сервере. После перезагрузки восстановится эта же задача, без нового запроса. Сервер хранит результат до 30 минут. Если он перезапустится, покажем ошибку, а не начнём генерацию заново.")}</p>}
      {job.phase === 'validating' && job.target.kind === 'material' && <p>{t("Ответ модели уже получен. Проверяем примеры и доступную практику; до этого урок не публикуется.")}</p>}
      {job.error && <p>{t(job.error)}</p>}
      </details>
      {job.error && <p role={job.phase === 'cancelled' ? 'status' : 'alert'}>{t(job.phase === 'cancelled' ? "Подготовка остановлена, предыдущая работа сохранена" : job.phase === 'cancelling' ? "Отмена пока не подтверждена, результат не будет опубликован" : job.phase === 'disconnected' ? "Проверь связь с задачей, новый запрос не отправлен" : job.target.kind === 'plan' ? "Не удалось подготовить программу, предыдущая работа сохранена" : "Не удалось подготовить занятие; предыдущая работа сохранена")}</p>}
      {generationPending(job) && <Button variant="secondary" onClick={() => { void cancel(job.id); }}>{target.kind === 'plan' ? t("Отменить генерацию") : t("Остановить")}</Button>}
      {job.phase === 'disconnected' && <Button variant="secondary" onClick={() => { void reconnect(job.id); }}>{t("Проверить сохранённый ответ ещё раз")}</Button>}
      {job.phase === 'done' && target.kind === 'plan' && <a className="button button-secondary" href={'#/studio/' + job.id}>{t("Открыть программу")}</a>}
    </>}
  </section>;
}
