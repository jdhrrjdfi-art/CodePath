import { t } from '../i18n/locale';

export function LessonProgressRing({ progress }: { progress?: number }) {
  const percent = progress === undefined ? undefined : Math.max(0, Math.min(Math.round(progress), 100));
  return <div className="lesson-progress-ring" role="progressbar" aria-label={t('Подготовка занятия')}
    aria-valuemin={percent === undefined ? undefined : 0} aria-valuemax={percent === undefined ? undefined : 100} aria-valuenow={percent}>
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="43" />
      <circle cx="50" cy="50" r="43" pathLength="100" strokeDasharray={percent === undefined ? '24 76' : 100} style={percent === undefined ? undefined : { strokeDashoffset: 100 - percent }} />
    </svg>
    <span aria-hidden="true">{percent === undefined ? '…' : percent + '%'}</span>
  </div>;
}
