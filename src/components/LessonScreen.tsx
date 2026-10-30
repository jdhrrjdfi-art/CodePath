import { t } from "../i18n/locale";
import { skillForLesson, skillReady } from '../learning/skills';
import { useLearning } from '../state/learning-context';
import type { ComponentType } from 'react';
import type { LearningLesson } from '../domain/learning';
import { courseHref, getWebLesson, getPythonLesson } from '../content/catalog';
import { Workspace } from './Workspace';
import { getLessonFlow } from '../content/lesson-flows';
import { LessonFlow } from './LessonFlow';
import { PythonPractice } from './PythonPractice';

function PythonLessonScreen({ lesson }: { lesson: LearningLesson }) {
  const content = getPythonLesson(lesson.id);
  return content ? <PythonPractice key={content.id} lesson={content} /> : <UnavailableLesson />;
}

function WebLessonScreen({ lesson }: { lesson: LearningLesson }) {
  const content = getWebLesson(lesson.id);
  return content ? <Workspace key={content.id} id={content.id} starter={content.starter} lesson={content} /> : <UnavailableLesson />;
}

function UnavailableLesson() {
  return <div className="not-found"><h1>{t("Среда занятия пока недоступна.")}</h1><p>{t("Выберите доступный курс в каталоге.")}</p><a className="button button-secondary" href="#/learn">{t("Открыть мой путь")}</a></div>;
}

const lessonScreens: Readonly<Record<string, ComponentType<{ lesson: LearningLesson }>>> = {
  'browser-web': WebLessonScreen,
  'pyodide': PythonLessonScreen,
};

export function LessonScreen({ lesson, mode }: { lesson: LearningLesson; mode?: string }) {
  const { profile } = useLearning();
  const skill = skillForLesson(lesson.id);
  if (skill && !skillReady(profile, skill)) return <div className="course-page"><h1>{t("Сначала общий вводный урок")}</h1><p>{t("Эта тема опирается на print(). Прежнее завершение вводного урока тоже учитывается.")}</p><a className="button button-primary" href="#/learn/python-first-program/theory">{t("Открыть вводный урок")}</a><a className="button button-secondary" href="#/skills/python">{t("Посмотреть ветки")}</a></div>;
  const Screen = lesson.executorId ? lessonScreens[lesson.executorId] : undefined;
  if (!Screen) return <UnavailableLesson />;
  const flow = getLessonFlow(lesson.id);
  return flow ? <LessonFlow flow={flow} title={lesson.title} courseLink={courseHref(lesson.courseId)} mode={mode}><Screen lesson={lesson} /></LessonFlow> : <Screen lesson={lesson} />;
}
