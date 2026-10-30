import {ContinueLearning} from './ContinueLearning';
import { t } from "../i18n/locale";
import type { Course } from '../domain/learning';

export function CourseContextEmpty({ course, missingCourseId, hasInterests = false }: { course?: Course; missingCourseId?: string | null; hasInterests?: boolean }) {

  return <div className="course-context-empty">
    <p className="eyebrow">{t("ОБУЧЕНИЕ ПОД ВАШИМ КОНТРОЛЕМ")}</p>
    <h1>{course ? course.title : missingCourseId ? t("Продолжим обучение с ИИ") : hasInterests ? t("Ваши интересы выбраны.") : t("Выберите, что хотите изучать.")}</h1>
    <p>{course ? t("ИИ создаст персональную программу, занятия и упражнения по твоей цели") : missingCourseId ? t("Курса «") + missingCourseId + t("» нет в текущем каталоге. Его идентификатор и ваши данные сохранены, другой курс не назначен.") : hasInterests ? t("Интерес — ещё не активный курс. Ниже видна доступность каждого направления. Когда захотите, откройте нужный курс самостоятельно.") : t("Активный курс пока не выбран. Сохраните интересы или откройте курс самостоятельно — ничего не назначаем автоматически.")}</p>
    <div>{course?.languageIds.length===1&&<ContinueLearning language={course.languageIds[0]} title={course.title}/>} <a className="button button-secondary" href="#/settings">{t("Выбрать направления")}</a><a className="button button-secondary" href="#/learn">{t("Посмотреть каталог")}</a></div>
  </div>;
}
