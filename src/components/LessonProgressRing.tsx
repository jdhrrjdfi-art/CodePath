import { t } from '../i18n/locale';

export function LessonProgressRing({ progress }: { progress: number }) {
  const percent = Math.max(0, Math.min(Math.round(progress), 100));
  return <div className="lesson-progress-ring" role="progressbar" aria-label={t('Подготовка занятия')}
    aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="43" />
      <circle cx="50" cy="50" r="43" pathLength="100" strokeDasharray={100} style={{ strokeDashoffset: 100 - percent }} />
    </svg>
    <span aria-hidden="true">{percent}%</span>
  </div>;
}
