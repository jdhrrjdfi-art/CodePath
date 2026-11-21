import type { LearningScreen, ScreenFacts, ScreenLibrary, ScreenRevision, ScreenSpec } from '../domain/ui-screen';
import { validateScreen } from '../content/ui-screen-contract.mjs';

export const emptyScreenLibrary = (): ScreenLibrary => ({ version: 1, revision: 0, screens: [] });
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const keys = (value: unknown, expected: string[]) => record(value) && Object.keys(value).length === expected.length && expected.every(key => Object.hasOwn(value, key));
const identifier = (value: unknown) => typeof value === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(value);
const timestamp = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
export const emptyScreenFacts = (): ScreenFacts => ({ checks: 0, passed: 0, failed: 0, quizMatches: 0 });

export function validateScreenLibrary(value: unknown): ScreenLibrary {
  if (!keys(value, ['version','revision','screens']) || !record(value) || value.version !== 1 || !Number.isSafeInteger(value.revision) || Number(value.revision) < 0 || !Array.isArray(value.screens) || value.screens.length > 32) throw new Error('Не удалось прочитать сохранённые экраны. Данные не перезаписаны.');
  const seen = new Set<string>();
  for (const screen of value.screens) {
    if (!keys(screen, ['id','revisions','activeRevisionId','facts']) || !identifier(screen.id) || seen.has(screen.id) || !Array.isArray(screen.revisions) || screen.revisions.length < 1 || screen.revisions.length > 100 || !keys(screen.facts, ['checks','passed','failed','quizMatches']) || Object.values(screen.facts).some(number => !Number.isSafeInteger(number) || Number(number) < 0 || Number(number) > 10000) || screen.facts.checks !== screen.facts.passed + screen.facts.failed) throw new Error('Некорректная история экрана. Прежние данные сохранены.');
    seen.add(screen.id);
    const versions = new Set<string>();
    for (const revision of screen.revisions) {
      if (!keys(revision, ['id','at','origin','spec', ...(revision.providerKind === undefined ? [] : ['providerKind'])]) || !identifier(revision.id) || versions.has(revision.id) || !timestamp(revision.at) || !['prepared','manual','ai'].includes(revision.origin) || (revision.origin === 'ai' ? !['local','cloud'].includes(revision.providerKind) : revision.providerKind !== undefined)) throw new Error('Некорректная версия экрана. История не изменена.');
      validateScreen(revision.spec); versions.add(revision.id);
    }
    if (!versions.has(screen.activeRevisionId)) throw new Error('Версия экрана не найдена. История не изменена.');
  }
  if (JSON.stringify(value).length > 8000000) throw new Error('Библиотека экранов слишком большая. Сохрани отдельные экраны перед дальнейшими изменениями.');
  return structuredClone(value) as unknown as ScreenLibrary;
}

export function screenRevision(spec: ScreenSpec, origin: ScreenRevision['origin'], providerKind?: ScreenRevision['providerKind']): ScreenRevision {
  return { id: crypto.randomUUID(), at: new Date().toISOString(), origin, spec: validateScreen(spec) as ScreenSpec, ...(providerKind ? { providerKind } : {}) };
}
export function currentScreenRevision(screen: LearningScreen) { return screen.revisions.find(revision => revision.id === screen.activeRevisionId)!; }
export function createLearningScreen(spec: ScreenSpec, origin: ScreenRevision['origin'], providerKind?: ScreenRevision['providerKind']): LearningScreen {
  const revision = screenRevision(spec, origin, providerKind);
  return { id: crypto.randomUUID(), revisions: [revision], activeRevisionId: revision.id, facts: emptyScreenFacts() };
}
export function changeLibrary(library: ScreenLibrary, mutate: (screens: LearningScreen[]) => LearningScreen[]): ScreenLibrary {
  return validateScreenLibrary({ ...library, revision: library.revision + 1, screens: mutate(structuredClone(library.screens)) });
}
export function reviseScreen(screen: LearningScreen, revision: ScreenRevision): LearningScreen {
  if (screen.revisions.length >= 100) throw new Error('У экрана сохранено 100 версий. История не удалена. Создай копию экрана для дальнейшей работы.');
  return { ...screen, activeRevisionId: revision.id, revisions: [...screen.revisions, revision] };
}
