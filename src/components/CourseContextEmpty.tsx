import {ContinueLearning} from './ContinueLearning';
import { t } from "../i18n/locale";
import type { Course } from '../domain/learning';
import {LearningPreferencesSettings} from './LearningPreferencesSettings';
import { useHomeGreeting } from './HomeGreeting';

export function CourseContextEmpty({ course, missingCourseId, hasInterests = false }: { course?: Course; missingCourseId?: string | null; hasInterests?: boolean }) {
  const greeting = useHomeGreeting();

  return <div className="course-context-empty">
    <p className="eyebrow">{t("ОБУЧЕНИЕ ПОД ВАШИМ КОНТРОЛЕМ")}</p>
    <h1>{course ? course.title : greeting}</h1>
    <p>{course ? t("ИИ создаст персональную программу, занятия и упражнения по твоей цели") : missingCourseId ? t("Курса «") + missingCourseId + t("» нет в текущем каталоге. Его идентификатор и ваши данные сохранены, другой курс не назначен.") : hasInterests ? t("Интерес — ещё не активный курс. Ниже видна доступность каждого направления. Когда захотите, откройте нужный курс самостоятельно.") : t("Активный курс пока не выбран. Сохраните интересы или откройте курс самостоятельно — ничего не назначаем автоматически.")}</p>
    <div>{course&&<ContinueLearning courseId={course.id} language={course.languageIds.length===1?course.languageIds[0]:"custom-language"} title={course.title} subjectKind={course.languageIds.length===1?"language":"topic"} subjectKey={course.languageIds.length===1?course.languageIds[0]:"course:"+course.id}/>} <LearningPreferencesSettings label="Выбрать направления"/><a className="button button-secondary" href="#/learn">{t("Посмотреть каталог")}</a></div>
  </div>;
}
