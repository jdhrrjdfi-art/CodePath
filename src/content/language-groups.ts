import { t } from "../i18n/locale";
import { languages } from './catalog';
import { describeInterest } from './interests';

export const languageGroups = [
  { id: 'web', get title() { return t("Веб-разработка"); }, get description() { return t("Сайты, интерфейсы и серверы."); }, get goal() { return t("Хочу создавать веб-приложения. Подбери специализацию под возможности выбранного языка: интерфейсы или серверную часть."); } },
  { id: 'ai', get title() { return t("ИИ и данные"); }, get description() { return t("Анализ данных, вычисления и машинное обучение."); }, get goal() { return t("Хочу работать с данными и изучать машинное обучение на выбранном языке."); } },
  { id: 'apps', get title() { return t("Приложения"); }, get description() { return t("Программы для компьютеров и телефонов."); }, get goal() { return t("Хочу создавать приложения для компьютеров или телефонов. Учитывай, какие платформы поддерживает выбранный язык."); } },
  { id: 'games', get title() { return t("Игры"); }, get description() { return t("Игровая логика, сценарии и движки."); }, get goal() { return t("Хочу создавать игры и игровую логику на выбранном языке."); } },
  { id: 'graphics', get title() { return t("3D и графика"); }, get description() { return t("Визуализация, сцены и графические системы."); }, get goal() { return t("Хочу изучать 3D-графику и визуализацию на выбранном языке."); } },
  { id: 'systems', get title() { return t("Системы и DevOps"); }, get description() { return t("Операционные системы, сервисы и автоматизация."); }, get goal() { return t("Хочу изучать системную разработку и автоматизацию. Выбери подходящие задачи для выбранного языка."); } },
  { id: 'embedded', get title() { return t("Электроника"); }, get description() { return t("Устройства, микроконтроллеры и встраиваемые системы."); }, get goal() { return t("Хочу программировать устройства и встраиваемые системы на выбранном языке."); } },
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
  return group && language ? { languageId: language.id, groupId: group.id, goal: group.goal + t(" Начни с необходимых основ. Не меняй выбранный язык.") } : undefined;
}

export function groupProgramHref(languageId: string, groupId: string) {
  const seed = groupProgramSeed(languageId, groupId);
  return seed ? '#/studio?' + new URLSearchParams({ language: seed.languageId, group: seed.groupId }).toString() : undefined;
}
