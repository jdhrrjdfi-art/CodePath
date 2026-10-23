import { t } from "../i18n/locale";
import type { LearningInterest } from '../domain/preferences';
import { getCourse } from './catalog';
import { WEB_COURSE_ID } from './course-ids';

export const commonSupplement = { id: 'computer-science', get title() { return t("Основы информатики"); }, get description() { return t("Логика, алгоритмы и устройство компьютера. Общая основа для всех."); }, courseId: 'cs-foundations' };
export const groupSupplements = [
  { id: 'web', get title() { return t("Веб-практикум"); }, get description() { return t("Дополнительная практика HTML, CSS и JavaScript для веб-разработки."); }, courseId: WEB_COURSE_ID },
  { id: 'ai', get title() { return t("Математика для ИИ и данных"); }, get description() { return t("Вероятности, статистика и работа с данными."); } },
  { id: 'apps', get title() { return t("Архитектура приложений"); }, get description() { return t("Интерфейсы, состояние и взаимодействие частей приложения."); } },
  { id: 'games', get title() { return t("Игровая логика и механики"); }, get description() { return t("Игровой цикл, события и правила игрового мира."); } },
  { id: 'graphics', get title() { return t("Основы 3D и графики"); }, get description() { return t("Координаты, преобразования, свет и построение сцены."); } },
  { id: 'systems', get title() { return t("Системы, сети и командная строка"); }, get description() { return t("Процессы, сети и автоматизация рабочего окружения."); } },
  { id: 'embedded', get title() { return t("Электроника и микроконтроллеры"); }, get description() { return t("Сигналы, датчики и взаимодействие программы с устройством."); } },
] as const;

export function supplementaryForGroup(groupId?: string) {
  const group = groupSupplements.find(item => item.id === groupId);
  return [commonSupplement, ...(group ? [group] : [])].map(item => {
    const course = 'courseId' in item ? getCourse(item.courseId) : undefined;
    return { ...item, course, available: course?.status === 'available' };
  });
}

export function isSupplementaryCourse(courseId?: string | null) {
  return courseId === 'cs-foundations' || courseId === WEB_COURSE_ID;
}

export function chosenInterests(interests: LearningInterest[]) {
  return interests.filter(interest => !(interest.kind === 'course' && isSupplementaryCourse(interest.courseId) ||
    interest.kind === 'direction' && ['computer-science', 'web-practice'].includes(interest.directionId)));
}
