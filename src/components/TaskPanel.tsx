import { t } from "../i18n/locale";
import { useState } from 'react';
import type { ReactNode } from 'react';
import { BookOpen, ChevronRight, Clock3, Lightbulb } from 'lucide-react';
import type { Lesson } from '../domain/types';
import { TopicIcon } from './ui';
import { taskTypes } from '../domain/learning';

export function TaskPanel({ lesson, title, help, hideTitle, onEdit, verificationNote }: { lesson: Pick<Lesson, 'intro' | 'theory' | 'objectives' | 'hints' | 'taskType' | 'duration'> & { topic: string }; title?: string; help?: ReactNode; hideTitle?: boolean; onEdit?: () => void; verificationNote?: string }) {
  const [hintLevel, setHintLevel] = useState(0);
  return <aside className="task-panel">
    <div className="task-panel-heading">
      <TopicIcon topic={lesson.topic} />
      <span>{title ? t("Практика") : t(taskTypes[lesson.taskType].title)}</span>
      {!title && <span className="task-duration"><Clock3 size={13} />{lesson.duration}{t(" мин")}</span>}
    </div>
    {!hideTitle && <h2>{title ?? t("Попробуем вместе.")}</h2>}
    <p>{lesson.intro}</p>
    <h3 className="task-section-title">{title ? t("Твоя цель") : t("Ваша задача")}</h3>
    <ol className="objectives">
      {lesson.objectives.map((objective, index) => <li key={objective}><span>{index + 1}</span><p>{objective}</p></li>)}
    </ol>
    <details className="theory-box">
      <summary><BookOpen size={15} />{t("Немного теории")}<ChevronRight size={14} /></summary>
      <p>{lesson.theory}</p>
    </details>
    {verificationNote && <details className="verification-note"><summary>{t("Что умеет проверка")}</summary><p>{verificationNote}</p></details>}
    {onEdit && <button className="button button-primary mobile-panel-action" onClick={onEdit}>{t("Перейти к моему коду")}</button>}
    {help ?? <div className="hint-section">
      <button className="hint-button" onClick={() => setHintLevel(Math.min(hintLevel + 1, lesson.hints.length))} disabled={hintLevel >= lesson.hints.length}>
        <Lightbulb size={17} />{hintLevel ? t("Ещё одна подсказка") : t("Нужна подсказка?")}<span>{hintLevel}/{lesson.hints.length}</span>
      </button>
      {lesson.hints.slice(0, hintLevel).map((hint, index) => <p key={hint} className="hint-text"><span>{index + 1}.</span>{hint}</p>)}
    </div>}
    {!title && <div className="task-bottom-note"><span className="small-leaf" aria-hidden="true">✳</span>{t("Ошибки — тоже часть пути.")}<br />{t("Пробуйте столько, сколько нужно.")}</div>}
  </aside>;
}
