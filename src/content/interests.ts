import { t } from "../i18n/locale";
import type { LearningInterest } from '../domain/preferences';
import { courses, directions, languages, getLanguageTitles, getCourseLessons } from './catalog';
import { getLanguageExecutor } from '../runtime/executors';
import { interestKey } from '../learning/preferences';

export function getInterestCourses(interest: LearningInterest) {
  if (interest.kind === 'custom') return [];
  return courses.filter((course) => {
    if (interest.kind === 'language') return course.languageIds.includes(interest.languageId);
    if (interest.kind === 'direction') return course.directionId === interest.directionId;
    return course.id === interest.courseId;
  });
}

export function describeInterest(interest: LearningInterest) {
  const matching = getInterestCourses(interest);
  const available = matching.filter((course) => course.status === 'available' && getCourseLessons(course.id).some(lesson =>
    lesson.executorId && course.languageIds.some(id => getLanguageExecutor(id)?.id === lesson.executorId)));
  let title: string;
  let description: string;
  let status: string;
  if (interest.kind === 'custom') {
    title = interest.title;
    description = t("Свой интерес сохранён. Программу можно запросить у подключённого ИИ; готовая практика пока не проверена.");
    status = t("Практика не готова");
  } else if (interest.kind === 'language') {
    title = languages.find((language) => language.id === interest.languageId)?.title ?? interest.languageId;
    const standalone = available.some((course) => directions.some((direction) => direction.id === course.directionId && direction.kind === 'programming-languages'));
    status = standalone ? t("Курс доступен") : available.length ? t("Есть веб-практика") : t("Запланирован");
    description = standalone ? t("Можно открыть доступный языковой курс.") : available.length
      ? title + t(" доступен в практикуме «") + available[0].title + t("». Отдельный языковой курс запланирован.")
      : t("Интерес можно сохранить. Уроки и запуск языка пока недоступны.");
  } else if (interest.kind === 'direction') {
    const direction = directions.find((item) => item.id === interest.directionId);
    title = direction?.title ?? interest.directionId;
    description = direction?.description ?? t("Сохранённое направление пока отсутствует в каталоге.");
    status = available.length ? t("Можно учиться") : t("Программа готовится");
  } else {
    const course = matching[0];
    title = course?.title ?? interest.courseId;
    description = course ? getLanguageTitles(course).join(', ') + '. ' + course.description + '.' : t("Сохранённый курс пока отсутствует в каталоге.");
    status = available.length ? t("Доступен") : t("Запланирован");
  }
  if(!available.length){status=t('Программа с ИИ');description=t('Занятия под твою цель и результаты');}
  const displayStatus = interest.kind === 'custom' ? status : available.length ? status : t("Программа с ИИ");
  const summary = interest.kind === 'custom' ? t("Программа под твою цель") : interest.kind === 'course' ? matching.flatMap(getLanguageTitles).join(' · ')
    : interest.kind === 'direction' ? t("Логика, алгоритмы и устройство компьютера.")
    : available.some((course) => course.directionId === 'programming-languages') ? t("Доступен первый урок и настоящая практика.")
    : available.length ? t("Есть готовые занятия и персональная программа") : t("Программа под твою цель");
  return { key: interestKey(interest), interest, title, description, status, displayStatus, summary, hasAvailableCourse: available.length > 0, courses: matching };
}

export function getInterestOptions() {
  const interests: LearningInterest[] = [
    ...languages.filter((language) => language.kind === 'programming').map((language): LearningInterest => ({ kind: 'language', languageId: language.id })),
    ...directions.filter((direction) => direction.kind === 'foundation').map((direction): LearningInterest => ({ kind: 'direction', directionId: direction.id })),
    ...courses.filter((course) => directions.some((direction) => direction.id === course.directionId && direction.kind === 'practice')).map((course): LearningInterest => ({ kind: 'course', courseId: course.id })),
  ];
  return interests.map(describeInterest);
}
