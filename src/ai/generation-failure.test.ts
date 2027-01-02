import { describe, expect, it } from 'vitest';
import { recognizedGenerationFailure } from './generation-failure';

describe('generation failure messages', () => {
  it('gives a useful message for ИИ-наставник сейчас', () => {
    expect(recognizedGenerationFailure('ИИ-наставник сейчас недоступен. Проверь подключение в настройках ИИ и повтори запрос.')).toBe('ИИ-наставник недоступен. Проверь подключение в настройках ИИ.');
  });
  it('gives a useful message for Материал превышает', () => {
    expect(recognizedGenerationFailure('Материал превышает допустимый размер. Он не опубликован; прежняя работа сохранена.')).toBe('Занятие получилось слишком большим. Прежняя работа сохранена.');
  });
  it('gives a useful message for Исполнитель сейчас', () => {
    expect(recognizedGenerationFailure('Исполнитель сейчас недоступен, поэтому проверить урок не удалось. Материал не опубликован, прежняя работа сохранена')).toBe('Не удалось проверить код: исполнитель недоступен. Прежняя работа сохранена.');
  });
  it('does not show provider diagnostics or internal paths', () => {
    expect(recognizedGenerationFailure('Unknown provider error: internal secret-like detail')).toBeUndefined();
    expect(recognizedGenerationFailure('ИИ-наставник сейчас недоступен. Проверь подключение в настройках ИИ и повтори запрос. Internal detail.')).toBeUndefined();
  });
});
