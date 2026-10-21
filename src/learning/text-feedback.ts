import type { ExerciseDiagnosis } from '../domain/practice';
export function textDifference(actual: string, expected: string): ExerciseDiagnosis {
  const punctuation: Record<string, string> = { ',': 'запятой', ' ': 'пробела', '!': 'восклицательного знака', '.': 'точки' };
  const expectedChars = [...expected];
  for (let index = 0; index < expectedChars.length; index++) {
    if (expectedChars.slice(0, index).join('') + expectedChars.slice(index + 1).join('') === actual) {
      const character = expectedChars[index];
      return { id: 'missing-character', title: 'Почти тот текст', message: 'Не хватает ' + (punctuation[character] ?? 'символа «' + character + '»') + (index ? ' после «' + expectedChars.slice(0, index).join('') + '».' : ' в начале строки.'), actual, expected };
    }
  }
  const actualChars = [...actual];
  let position = 0;
  while (position < actualChars.length && actualChars[position] === expectedChars[position]) position++;
  const present = actualChars[position] === undefined ? 'конец строки' : actualChars[position] === ' ' ? 'пробел' : '«' + actualChars[position] + '»';
  const required = expectedChars[position] === undefined ? 'конец строки' : expectedChars[position] === ' ' ? 'пробел' : '«' + expectedChars[position] + '»';
  return { id: 'different-text', title: 'Вывод отличается от задания', message: 'На позиции ' + (position + 1) + ' сейчас ' + present + ', а нужен ' + required + '. Сравни строки ниже и измени нужный фрагмент.', actual, expected };
}
