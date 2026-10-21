import type { LearningInterest } from '../domain/preferences';
import { getCourse, languages } from '../content/catalog';
import { getLanguageExecutor } from '../runtime/executors';

export function playgroundOption(id: string) {
  if (id === 'web') return { id, title: 'Веб-песочница', executorId: 'browser-web', description: 'HTML, CSS и JavaScript вместе. Ваш прежний черновик сохранён.' };
  const language = languages.find((item) => item.id === id && item.kind === 'programming');
  const executor = language ? getLanguageExecutor(language.id) : undefined;
  return { id, title: language?.title ?? id, executorId: executor?.id, description: executor?.id === 'browser-web' ? 'JavaScript в браузерной веб-среде с HTML и CSS.' : executor ? 'Настоящее выполнение ' + language?.title + ' с текстовым выводом.' : 'Исполнитель в разработке. Ваш интерес сохранён.' };
}

export function selectedPlaygrounds(interests: readonly LearningInterest[]) {
  const ids = interests.flatMap((interest) => {
    if (interest.kind === 'language') return [interest.languageId];
    if (interest.kind !== 'course') return [];
    if (interest.courseId === 'web-workshop') return ['web'];
    return getCourse(interest.courseId)?.languageIds.filter((id) => languages.some((language) => language.id === id && language.kind === 'programming')) ?? [];
  });
  return [...new Set(ids)].map(playgroundOption).concat(interests.flatMap(interest => interest.kind === 'custom' ? [{ id: 'custom-' + interest.id, title: interest.title, executorId: undefined, description: 'Свой интерес сохранён. Исполнитель и проверенная практика пока не готовы.' }] : []));
}
