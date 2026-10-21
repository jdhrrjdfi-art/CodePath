import type { Course } from '../domain/learning';

export function CourseContextEmpty({ course, missingCourseId, hasInterests = false }: { course?: Course; missingCourseId?: string | null; hasInterests?: boolean }) {
  return <div className="course-context-empty">
    <p className="eyebrow">ОБУЧЕНИЕ ПОД ВАШИМ КОНТРОЛЕМ</p>
    <h1>{course ? course.title + ': курс запланирован.' : missingCourseId ? 'Сохранённый курс недоступен.' : hasInterests ? 'Ваши интересы выбраны.' : 'Выберите, что хотите изучать.'}</h1>
    <p>{course ? 'Этот курс выбран, но уроки пока не готовы. Мы не заменяем его другим курсом и не показываем вымышленный прогресс.' : missingCourseId ? 'Курса «' + missingCourseId + '» нет в текущем каталоге. Его идентификатор и ваши данные сохранены, другой курс не назначен.' : hasInterests ? 'Интерес — ещё не активный курс. Ниже видна доступность каждого направления. Когда захотите, откройте нужный курс самостоятельно.' : 'Активный курс пока не выбран. Сохраните интересы или откройте курс самостоятельно — ничего не назначаем автоматически.'}</p>
    <div><a className="button button-primary" href="#/settings">Выбрать направления</a><a className="button button-secondary" href="#/learn">Посмотреть каталог</a></div>
  </div>;
}
