import { t } from "../i18n/locale";
import { localizePreparedContent } from '../i18n/prepared-content';
import type { Course, CourseModule, LearningDirection, LearningLesson, ProgrammingLanguage } from '../domain/learning';
import { pythonBranchLessons } from './python-branches';
import { lessons as webLessons } from './web-course';
import { WEB_COURSE_ID, WEB_MODULE_IDS } from './course-ids';
import { firstPythonLesson, PYTHON_COURSE_ID, PYTHON_MODULE_ID } from './python-course';

export const directions: readonly LearningDirection[] = [
  { id: 'computer-science', kind: 'foundation', get title() { return t("Основы информатики"); }, get description() { return t("Как устроены вычисления: логика, алгоритмы, системы счисления и структуры данных. Без привязки к языку."); } },
  { id: 'programming-languages', kind: 'programming-languages', get title() { return t("Языки программирования"); }, get description() { return t("Выберите язык и изучайте его последовательно. У каждого курса — свои задания, прогресс и рекомендации."); } },
  { id: 'web-practice', kind: 'practice', get title() { return t("Веб-практикум"); }, get description() { return t("Практика в браузере: соедините HTML, CSS и JavaScript в работающем интерфейсе."); } },
];
export const languages: readonly ProgrammingLanguage[] = [
  { id: 'python', title: 'Python', kind: 'programming', icon: 'python', get summary() { return t("Автоматизация и работа с данными."); }, industries: ['ai', 'apps', 'web'] },
  { id: 'javascript', title: 'JavaScript', kind: 'programming', icon: 'javascript', get summary() { return t("Интерактивные сайты и приложения."); }, industries: ['web', 'apps', 'graphics'] },
  { id: 'typescript', title: 'TypeScript', kind: 'programming', icon: 'typescript', get summary() { return t("JavaScript с проверкой типов."); }, industries: ['web', 'apps'] },
  { id: 'cpp', title: 'C++', kind: 'programming', icon: 'cplusplus', get summary() { return t("Игры, движки и быстрые системы."); }, industries: ['games', 'systems', 'embedded', 'graphics'] },
  { id: 'c', title: 'C', kind: 'programming', icon: 'c', get summary() { return t("Системы и работа с устройствами."); }, industries: ['systems', 'embedded'] },
  { id: 'csharp', title: 'C#', kind: 'programming', icon: 'csharp', get summary() { return t("Приложения и игровые проекты."); }, industries: ['apps', 'games', 'web'] },
  { id: 'java', title: 'Java', kind: 'programming', icon: 'java', get summary() { return t("Серверы и приложения."); }, industries: ['web', 'apps'] },
  { id: 'kotlin', title: 'Kotlin', kind: 'programming', icon: 'kotlin', get summary() { return t("Android и серверная разработка."); }, industries: ['apps', 'web'] },
  { id: 'swift', title: 'Swift', kind: 'programming', icon: 'swift', get summary() { return t("Приложения для платформ Apple."); }, industries: ['apps'] },
  { id: 'dart', title: 'Dart', kind: 'programming', icon: 'dart', get summary() { return t("Интерфейсы и приложения Flutter."); }, industries: ['apps', 'web'] },
  { id: 'go', title: 'Go', kind: 'programming', icon: 'go', get summary() { return t("Сервисы, сети и инфраструктура."); }, industries: ['web', 'systems'] },
  { id: 'rust', title: 'Rust', kind: 'programming', icon: 'rust', get summary() { return t("Безопасные и быстрые системы."); }, industries: ['systems', 'embedded', 'web'] },
  { id: 'php', title: 'PHP', kind: 'programming', icon: 'php', get summary() { return t("Серверная часть веб-приложений."); }, industries: ['web'] },
  { id: 'ruby', title: 'Ruby', kind: 'programming', icon: 'ruby', get summary() { return t("Веб-приложения и автоматизация."); }, industries: ['web', 'apps'] },
  { id: 'r', title: 'R', kind: 'programming', icon: 'r', get summary() { return t("Статистика и исследование данных."); }, industries: ['ai'] },
  { id: 'julia', title: 'Julia', kind: 'programming', icon: 'julia', get summary() { return t("Научные и численные вычисления."); }, industries: ['ai', 'systems'] },
  { id: 'lua', title: 'Lua', kind: 'programming', icon: 'lua', get summary() { return t("Игровые сценарии и встраивание."); }, industries: ['games', 'embedded'] },
  { id: 'bash', title: 'Bash', kind: 'programming', icon: 'bash', get summary() { return t("Командная строка и автоматизация."); }, industries: ['systems'] },
  { id: 'haskell', title: 'Haskell', kind: 'programming', icon: 'haskell', get summary() { return t("Функциональные программы."); }, industries: ['systems', 'web'] },
  { id: 'elixir', title: 'Elixir', kind: 'programming', icon: 'elixir', get summary() { return t("Распределённые сервисы."); }, industries: ['web', 'systems'] },
  { id: 'html', title: 'HTML', kind: 'markup' },
  { id: 'css', title: 'CSS', kind: 'stylesheet' },
];
export const courses: readonly Course[] = [
  { id: 'cs-foundations', directionId: 'computer-science', get title() { return t("Основы информатики"); }, get description() { return t("Логика и алгоритмы, устройство компьютера и математические основы. Программа курса готовится."); }, status: 'planned', languageIds: [], moduleIds: [] },
  { id: PYTHON_COURSE_ID, directionId: 'programming-languages', title: 'Python', get description() { return t("Вводный урок и две самостоятельные ветви: переменные и вычисления."); }, status: 'available', languageIds: ['python'], moduleIds: [PYTHON_MODULE_ID] },
  { id: WEB_COURSE_ID, directionId: 'web-practice', get title() { return t("Веб-практикум"); }, get description() { return t("От первой страницы до живого интерфейса"); }, status: 'available', languageIds: ['html', 'css', 'javascript'], moduleIds: Object.values(WEB_MODULE_IDS) },
];
export const modules: readonly CourseModule[] = [
  { id: PYTHON_MODULE_ID, courseId: PYTHON_COURSE_ID, get title() { return t("Первые шаги"); }, get description() { return t("Что делает программа и как увидеть её результат."); }, lessonIds: [firstPythonLesson.id, ...pythonBranchLessons.map(lesson => lesson.id)] },
  { id: WEB_MODULE_IDS.structure, courseId: WEB_COURSE_ID, get title() { return t("Структура и форма"); }, get description() { return t("Смысл разметки и первые стили."); }, lessonIds: ['hello-web', 'make-space'] },
  { id: WEB_MODULE_IDS.interaction, courseId: WEB_COURSE_ID, get title() { return t("Живой интерфейс"); }, get description() { return t("События, состояние и безопасная работа с текстом."); }, lessonIds: ['first-interaction', 'say-hello', 'safe-notes'] },
  { id: WEB_MODULE_IDS.project, courseId: WEB_COURSE_ID, get title() { return t("Собственный проект"); }, get description() { return t("Соберите изученное в небольшом интерфейсе."); }, lessonIds: ['little-project'] },
];

export const lessonCatalog: readonly LearningLesson[] = [...webLessons, firstPythonLesson, ...pythonBranchLessons].map(lesson => localizePreparedContent(lesson));
export const getCourse = (id: string) => courses.find((course) => course.id === id);
export const getLesson = (id: string) => lessonCatalog.find((lesson) => lesson.id === id);
export const getCourseModules = (courseId: string) => {
  const course = getCourse(courseId);
  return course?.moduleIds.flatMap((id) => modules.filter((module) => module.id === id && module.courseId === courseId)) ?? [];
};
export const getCourseLessons = (courseId: string) => getCourseModules(courseId).flatMap((module) =>
  module.lessonIds.flatMap((id) => lessonCatalog.filter((lesson) => lesson.id === id && lesson.courseId === courseId && lesson.moduleId === module.id)));
export const getWebLesson = (id: string) => {
  const lesson = webLessons.find(lesson => lesson.id === id);
  return lesson ? localizePreparedContent(lesson) : undefined;
};
export const getPythonLesson = (id: string) => {
  const lesson = [firstPythonLesson, ...pythonBranchLessons].find(lesson => lesson.id === id);
  return lesson ? localizePreparedContent(lesson) : undefined;
};
export const getLessonFeedback = (lessonId: string, checkId: string) => {
  const lesson = getPythonLesson(lessonId);
  const exercise = [...lesson?.exercises ?? [], ...Object.values(lesson?.reinforcements ?? {})].find((item) => checkId.startsWith(item.id + ':'));
  return exercise ? exercise.title + ': ' + exercise.objectives.join(' ')
    : (getWebLesson(lessonId) ?? getPythonLesson(lessonId))?.tests.find((test) => test.id === checkId)?.feedback ?? t("Разберите проверку «") + checkId + t("» в задании.");
};
export const getLanguageTitles = (course: Course) => course.languageIds.map((id) => languages.find((language) => language.id === id)?.title ?? id);
export const getSelectedCourse = (selectedCourseId?: string | null) => selectedCourseId ? getCourse(selectedCourseId) : undefined;
export const courseHref = (id: string) => '#/learn/courses/' + id;
