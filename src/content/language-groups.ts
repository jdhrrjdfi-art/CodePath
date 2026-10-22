import { languages } from './catalog';
import { describeInterest } from './interests';

export const languageGroups = [
  { id: 'web', title: 'Веб-разработка', description: 'Сайты, интерфейсы и серверы.', goal: 'Хочу создавать веб-приложения. Подбери специализацию под возможности выбранного языка: интерфейсы или серверную часть.' },
  { id: 'ai', title: 'ИИ и данные', description: 'Анализ данных, вычисления и машинное обучение.', goal: 'Хочу работать с данными и изучать машинное обучение на выбранном языке.' },
  { id: 'apps', title: 'Приложения', description: 'Программы для компьютеров и телефонов.', goal: 'Хочу создавать приложения для компьютеров или телефонов. Учитывай, какие платформы поддерживает выбранный язык.' },
  { id: 'games', title: 'Игры', description: 'Игровая логика, сценарии и движки.', goal: 'Хочу создавать игры и игровую логику на выбранном языке.' },
  { id: 'graphics', title: '3D и графика', description: 'Визуализация, сцены и графические системы.', goal: 'Хочу изучать 3D-графику и визуализацию на выбранном языке.' },
  { id: 'systems', title: 'Системы и DevOps', description: 'Операционные системы, сервисы и автоматизация.', goal: 'Хочу изучать системную разработку и автоматизацию. Выбери подходящие задачи для выбранного языка.' },
  { id: 'embedded', title: 'Электроника', description: 'Устройства, микроконтроллеры и встраиваемые системы.', goal: 'Хочу программировать устройства и встраиваемые системы на выбранном языке.' },
] as const;

export function groupLanguages(groupId: string) {
  return languages.filter(language => language.kind === 'programming' && language.industries?.includes(groupId)).map(language => {
    const interest = describeInterest({ kind: 'language', languageId: language.id });
    const courses = interest.hasAvailableCourse ? interest.courses.filter(course => course.status === 'available' &&
      (course.directionId === 'programming-languages' || groupId === 'web' && course.directionId === 'web-practice')) : [];
    return { language, courses, hasPractice: interest.hasAvailableCourse };
  }).sort((first, second) => Number(second.courses.length > 0) - Number(first.courses.length > 0) || first.language.title.localeCompare(second.language.title, 'en'));
}

export function groupProgramSeed(languageId: string | null, groupId: string | null) {
  const group = languageGroups.find(item => item.id === groupId);
  const language = languages.find(item => item.kind === 'programming' && item.id === languageId && group && item.industries?.includes(group.id));
  return group && language ? { languageId: language.id, groupId: group.id, goal: group.goal + ' Начни с необходимых основ. Не меняй выбранный язык.' } : undefined;
}

export function groupProgramHref(languageId: string, groupId: string) {
  const seed = groupProgramSeed(languageId, groupId);
  return seed ? '#/studio?' + new URLSearchParams({ language: seed.languageId, group: seed.groupId }).toString() : undefined;
}
