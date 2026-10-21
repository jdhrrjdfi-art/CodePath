export type CourseId = string;
export type DirectionId = string;
export type ModuleId = string;
export type LanguageId = string;
export type ExecutorId = string;
export type Availability = 'available' | 'planned';
export type TaskTypeId = 'complete-code' | 'write-code' | 'debug-code' | 'improve-code' | 'mini-project';

export interface LearningDirection {
  id: DirectionId;
  kind: 'foundation' | 'programming-languages' | 'practice';
  title: string;
  description: string;
}

export interface ProgrammingLanguage {
  id: LanguageId;
  title: string;
  kind: 'programming' | 'markup' | 'stylesheet';
  icon?: string;
  summary?: string;
  industries?: readonly string[];
}

export interface Course {
  id: CourseId;
  directionId: DirectionId;
  title: string;
  description: string;
  status: Availability;
  languageIds: readonly LanguageId[];
  moduleIds: readonly ModuleId[];
}

export interface CourseModule {
  id: ModuleId;
  courseId: CourseId;
  title: string;
  description: string;
  lessonIds: readonly string[];
}

export interface LearningLesson {
  id: string;
  courseId: CourseId;
  moduleId: ModuleId;
  title: string;
  subtitle: string;
  topic: string;
  duration: number;
  taskType: TaskTypeId;
  executorId: ExecutorId | null;
}

export interface CodeExecutor {
  id: ExecutorId;
  title: string;
  status: Availability;
  languageIds: readonly LanguageId[];
  outputKind: 'document' | 'console';
}

export const taskTypes: Record<TaskTypeId, { title: string }> = {
  'complete-code': { title: 'Дописать код' },
  'write-code': { title: 'Написать код' },
  'debug-code': { title: 'Исправить ошибку' },
  'improve-code': { title: 'Улучшить решение' },
  'mini-project': { title: 'Мини-проект' },
};
