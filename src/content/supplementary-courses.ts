import type { LearningInterest } from '../domain/preferences';
import { getCourse } from './catalog';
import { WEB_COURSE_ID } from './course-ids';

export const commonSupplement = { id: 'computer-science', title: 'Основы информатики', description: 'Логика, алгоритмы и устройство компьютера. Общая основа для всех.', courseId: 'cs-foundations' };
export const groupSupplements = [
  { id: 'web', title: 'Веб-практикум', description: 'Дополнительная практика HTML, CSS и JavaScript для веб-разработки.', courseId: WEB_COURSE_ID },
  { id: 'ai', title: 'Математика для ИИ и данных', description: 'Вероятности, статистика и работа с данными.' },
  { id: 'apps', title: 'Архитектура приложений', description: 'Интерфейсы, состояние и взаимодействие частей приложения.' },
  { id: 'games', title: 'Игровая логика и механики', description: 'Игровой цикл, события и правила игрового мира.' },
  { id: 'graphics', title: 'Основы 3D и графики', description: 'Координаты, преобразования, свет и построение сцены.' },
  { id: 'systems', title: 'Системы, сети и командная строка', description: 'Процессы, сети и автоматизация рабочего окружения.' },
  { id: 'embedded', title: 'Электроника и микроконтроллеры', description: 'Сигналы, датчики и взаимодействие программы с устройством.' },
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
