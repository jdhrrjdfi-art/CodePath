import type { Course, CourseModule, LearningDirection, LearningLesson, ProgrammingLanguage } from '../domain/learning';
import { pythonBranchLessons } from './python-branches';
import { lessons as webLessons } from './web-course';
import { WEB_COURSE_ID, WEB_MODULE_IDS } from './course-ids';
import { firstPythonLesson, PYTHON_COURSE_ID, PYTHON_MODULE_ID } from './python-course';

export const directions: readonly LearningDirection[] = [
  { id: 'computer-science', kind: 'foundation', title: 'Основы информатики', description: 'Как устроены вычисления: логика, алгоритмы, системы счисления и структуры данных. Без привязки к языку.' },
  { id: 'programming-languages', kind: 'programming-languages', title: 'Языки программирования', description: 'Выберите язык и изучайте его последовательно. У каждого курса — свои задания, прогресс и рекомендации.' },
  { id: 'web-practice', kind: 'practice', title: 'Веб-практикум', description: 'Практика в браузере: соедините HTML, CSS и JavaScript в работающем интерфейсе.' },
];
export const languages: readonly ProgrammingLanguage[] = [
  { id: 'python', title: 'Python', kind: 'programming', icon: 'python', summary: 'Автоматизация и работа с данными.', industries: ['ai', 'apps', 'web'] },
  { id: 'javascript', title: 'JavaScript', kind: 'programming', icon: 'javascript', summary: 'Интерактивные сайты и приложения.', industries: ['web', 'apps', 'graphics'] },
  { id: 'typescript', title: 'TypeScript', kind: 'programming', icon: 'typescript', summary: 'JavaScript с проверкой типов.', industries: ['web', 'apps'] },
  { id: 'cpp', title: 'C++', kind: 'programming', icon: 'cplusplus', summary: 'Игры, движки и быстрые системы.', industries: ['games', 'systems', 'embedded', 'graphics'] },
  { id: 'c', title: 'C', kind: 'programming', icon: 'c', summary: 'Системы и работа с устройствами.', industries: ['systems', 'embedded'] },
  { id: 'csharp', title: 'C#', kind: 'programming', icon: 'csharp', summary: 'Приложения и игровые проекты.', industries: ['apps', 'games', 'web'] },
  { id: 'java', title: 'Java', kind: 'programming', icon: 'java', summary: 'Серверы и приложения.', industries: ['web', 'apps'] },
  { id: 'kotlin', title: 'Kotlin', kind: 'programming', icon: 'kotlin', summary: 'Android и серверная разработка.', industries: ['apps', 'web'] },
  { id: 'swift', title: 'Swift', kind: 'programming', icon: 'swift', summary: 'Приложения для платформ Apple.', industries: ['apps'] },
  { id: 'dart', title: 'Dart', kind: 'programming', icon: 'dart', summary: 'Интерфейсы и приложения Flutter.', industries: ['apps', 'web'] },
  { id: 'go', title: 'Go', kind: 'programming', icon: 'go', summary: 'Сервисы, сети и инфраструктура.', industries: ['web', 'systems'] },
  { id: 'rust', title: 'Rust', kind: 'programming', icon: 'rust', summary: 'Безопасные и быстрые системы.', industries: ['systems', 'embedded', 'web'] },
  { id: 'php', title: 'PHP', kind: 'programming', icon: 'php', summary: 'Серверная часть веб-приложений.', industries: ['web'] },
  { id: 'ruby', title: 'Ruby', kind: 'programming', icon: 'ruby', summary: 'Веб-приложения и автоматизация.', industries: ['web', 'apps'] },
  { id: 'r', title: 'R', kind: 'programming', icon: 'r', summary: 'Статистика и исследование данных.', industries: ['ai'] },
  { id: 'julia', title: 'Julia', kind: 'programming', icon: 'julia', summary: 'Научные и численные вычисления.', industries: ['ai', 'systems'] },
  { id: 'lua', title: 'Lua', kind: 'programming', icon: 'lua', summary: 'Игровые сценарии и встраивание.', industries: ['games', 'embedded'] },
  { id: 'bash', title: 'Bash', kind: 'programming', icon: 'bash', summary: 'Командная строка и автоматизация.', industries: ['systems'] },
  { id: 'haskell', title: 'Haskell', kind: 'programming', icon: 'haskell', summary: 'Функциональные программы.', industries: ['systems', 'web'] },
  { id: 'elixir', title: 'Elixir', kind: 'programming', icon: 'elixir', summary: 'Распределённые сервисы.', industries: ['web', 'systems'] },
  { id: 'html', title: 'HTML', kind: 'markup' },
  { id: 'css', title: 'CSS', kind: 'stylesheet' },
];
export const courses: readonly Course[] = [
  { id: 'cs-foundations', directionId: 'computer-science', title: 'Основы информатики', description: 'Логика и алгоритмы, устройство компьютера и математические основы. Программа курса готовится.', status: 'planned', languageIds: [], moduleIds: [] },
  { id: PYTHON_COURSE_ID, directionId: 'programming-languages', title: 'Python', description: 'Вводный урок и две самостоятельные ветви: переменные и вычисления.', status: 'available', languageIds: ['python'], moduleIds: [PYTHON_MODULE_ID] },
  { id: WEB_COURSE_ID, directionId: 'web-practice', title: 'Веб-практикум', description: 'От первой страницы до живого интерфейса', status: 'available', languageIds: ['html', 'css', 'javascript'], moduleIds: Object.values(WEB_MODULE_IDS) },
];
export const modules: readonly CourseModule[] = [
  { id: PYTHON_MODULE_ID, courseId: PYTHON_COURSE_ID, title: 'Первые шаги', description: 'Что делает программа и как увидеть её результат.', lessonIds: [firstPythonLesson.id, ...pythonBranchLessons.map(lesson => lesson.id)] },
  { id: WEB_MODULE_IDS.structure, courseId: WEB_COURSE_ID, title: 'Структура и форма', description: 'Смысл разметки и первые стили.', lessonIds: ['hello-web', 'make-space'] },
  { id: WEB_MODULE_IDS.interaction, courseId: WEB_COURSE_ID, title: 'Живой интерфейс', description: 'События, состояние и безопасная работа с текстом.', lessonIds: ['first-interaction', 'say-hello', 'safe-notes'] },
  { id: WEB_MODULE_IDS.project, courseId: WEB_COURSE_ID, title: 'Собственный проект', description: 'Соберите изученное в небольшом интерфейсе.', lessonIds: ['little-project'] },
];

export const lessonCatalog: readonly LearningLesson[] = [...webLessons, firstPythonLesson, ...pythonBranchLessons];
export const getCourse = (id: string) => courses.find((course) => course.id === id);
export const getLesson = (id: string) => lessonCatalog.find((lesson) => lesson.id === id);
export const getCourseModules = (courseId: string) => {
  const course = getCourse(courseId);
  return course?.moduleIds.flatMap((id) => modules.filter((module) => module.id === id && module.courseId === courseId)) ?? [];
};
export const getCourseLessons = (courseId: string) => getCourseModules(courseId).flatMap((module) =>
  module.lessonIds.flatMap((id) => lessonCatalog.filter((lesson) => lesson.id === id && lesson.courseId === courseId && lesson.moduleId === module.id)));
export const getWebLesson = (id: string) => webLessons.find((lesson) => lesson.id === id);
export const getPythonLesson = (id: string) => [firstPythonLesson, ...pythonBranchLessons].find(lesson => lesson.id === id);
export const getLessonFeedback = (lessonId: string, checkId: string) => {
  const lesson = getPythonLesson(lessonId);
  const exercise = [...lesson?.exercises ?? [], ...Object.values(lesson?.reinforcements ?? {})].find((item) => checkId.startsWith(item.id + ':'));
  return exercise ? exercise.title + ': ' + exercise.objectives.join(' ')
    : (getWebLesson(lessonId) ?? getPythonLesson(lessonId))?.tests.find((test) => test.id === checkId)?.feedback ?? 'Разберите проверку «' + checkId + '» в задании.';
};
export const getLanguageTitles = (course: Course) => course.languageIds.map((id) => languages.find((language) => language.id === id)?.title ?? id);
export const getSelectedCourse = (selectedCourseId?: string | null) => selectedCourseId ? getCourse(selectedCourseId) : undefined;
export const courseHref = (id: string) => '#/learn/courses/' + id;
