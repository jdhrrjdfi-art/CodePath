import { t } from "../i18n/locale";
import type { ExerciseDiagnosis } from '../domain/practice';
export function textDifference(actual: string, expected: string): ExerciseDiagnosis {
  const punctuation: Record<string, string> = { ',': t("запятой"), ' ': t("пробела"), '!': t("восклицательного знака"), '.': t("точки") };
  const expectedChars = [...expected];
  for (let index = 0; index < expectedChars.length; index++) {
    if (expectedChars.slice(0, index).join('') + expectedChars.slice(index + 1).join('') === actual) {
      const character = expectedChars[index];
      return { id: 'missing-character', title: t("Почти тот текст"), message: t("Не хватает ") + (punctuation[character] ?? t("символа «") + character + '»') + (index ? t(" после «") + expectedChars.slice(0, index).join('') + '».' : t(" в начале строки.")), actual, expected };
    }
  }
  const actualChars = [...actual];
  let position = 0;
  while (position < actualChars.length && actualChars[position] === expectedChars[position]) position++;
  const present = actualChars[position] === undefined ? t("конец строки") : actualChars[position] === ' ' ? t("пробел") : '«' + actualChars[position] + '»';
  const required = expectedChars[position] === undefined ? t("конец строки") : expectedChars[position] === ' ' ? t("пробел") : '«' + expectedChars[position] + '»';
  return { id: 'different-text', title: t("Вывод отличается от задания"), message: t("На позиции ") + (position + 1) + t(" сейчас ") + present + t(", а нужен ") + required + t(". Сравни строки ниже и измени нужный фрагмент."), actual, expected };
}
