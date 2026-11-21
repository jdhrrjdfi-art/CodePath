const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join(',') === [...keys].sort().join(',');
const literal = value => JSON.stringify(value).replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
export const isCodePractice = spec => ['python-formula-v1', 'python-output-v1'].includes(spec?.kind);
export const outputReference = lines => lines.map(line => 'print(' + literal(line) + ')').join('\n');
export const outputCases = spec => [{ input: [], expected: spec.lines.join('\n') + '\n' }];
export const isLiteralLines = (lines, allowNewlines = false) => Array.isArray(lines) && lines.length >= 1 && lines.length <= 6 &&
  lines.every(line => typeof line === 'string' && line.length <= 200 && ![...line].some(character => /^[\ud800-\udfff]$/.test(character)) && !(allowNewlines ? /[\u0000-\u0008\u000b-\u001f]/ : /[\u0000-\u0008\u000a-\u001f]/).test(line));
export const isOutputLines = lines => isLiteralLines(lines) && Boolean(lines.join('').trim());
export function validateOutputPractice(value) {
  if (!exact(value, ['kind', 'lines', 'reference', 'hints']) || value.kind !== 'python-output-v1' ||
    !isOutputLines(value.lines) ||
    value.reference !== outputReference(value.lines) || !Array.isArray(value.hints) || value.hints.length !== 3 ||
    value.hints.some(hint => typeof hint !== 'string' || !hint.trim() || hint.length > 250 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(hint))) throw new Error('Недопустимый контракт вывода Python.');
  return structuredClone(value);
}
export function normalizeOutputPractice(value, locale = 'ru') {
  if (!exact(value, ['kind', 'lines', ...(Object.hasOwn(value ?? {}, 'hints') ? ['hints'] : [])]) || value.kind !== 'python-output') throw new Error('Недопустимая структура вывода модели.');
  const hints = locale === 'en' ? ['Use print with text inside quotes.', 'A normal print call ends its output with a newline. Use one call per required line.', 'Compare every character, including spaces inside the text and the final newline.'] : ['Используй print с текстом в кавычках.', 'Обычный print заканчивает вывод переводом строки. Используй отдельный вызов для каждой нужной строки.', 'Сравни каждый символ, включая пробелы внутри текста и последний перевод строки.'];
  return validateOutputPractice({ kind: 'python-output-v1', lines: value.lines, hints, reference: Array.isArray(value.lines) ? outputReference(value.lines) : '' });
}
export function outputActivities(spec, locale = 'ru') {
  const en = locale === 'en', pick = (ru, english) => en ? english : ru;
  const sample = [...spec.lines[0]].slice(0, 30).join('');
  const example = outputReference([sample]), wrong = outputReference([sample + '!']), broken = 'print(' + literal(sample);
  const target = pick('Используй точный вывод из условия задания.', 'Use the exact output shown in the task.');
  const make = (id, kind, title, prompt, options, answers, explanation, starter = null) => ({ id, kind, title, prompt, options, answers, explanation, starter });
  const items = [
    make('read-output', 'single-choice', pick('Прочитай вывод', 'Read the output'), pick('Какой текст (в кавычках) выведет этот код?\n', 'Which text (in quotes) will this code print?\n') + example,
      [literal(sample), literal(sample + '!'), literal(sample + '?')], [0], pick('print выводит указанные строки и завершает каждую переводом строки.', 'print writes the given lines and ends each with a newline.')),
    make('output-rules', 'multiple-choice', pick('Условия проверки', 'Output requirements'), pick('При проверке точного вывода выбери два верных утверждения.', 'Select the two true statements about exact output checks.'),
      [pick('Текст должен совпасть с условием.', 'The text must match the task.'), pick('В конце нужен перевод строки.', 'A final newline is required.'), pick('Достаточно вывести пустую строку.', 'Printing only a blank line is enough.'), pick('Лишние символы не влияют на результат.', 'Extra characters do not affect the result.')],
      [0, 1], pick('Проверяются весь текст и переводы строк. Лишний или пропущенный символ изменяет результат.', 'The entire text and its newlines are checked. Extra or missing characters change the result.')),
    make('find-syntax', 'find-error', pick('Найди незакрытую скобку', 'Find the missing parenthesis'), pick('Какой фрагмент не выполнится из-за незакрытой скобки?', 'Which snippet fails because a parenthesis is not closed?'),
      [example, wrong, broken], [2], pick('В последнем фрагменте вызов print не закрыт скобкой.', 'The last snippet does not close the print call.')),
    make('repair-output', 'repair-code', pick('Исправь вывод', 'Repair the output'), target + pick(' Сейчас вывод пустой. Исправь код.', ' The output is currently blank. Repair the code.'), [], [],
      pick('print без текста выводит только пустую строку. Добавь нужные строки.', 'print without text outputs only a blank line. Add the required lines.'), 'print()'),
    make('write-output', 'write-code', pick('Напиши программу', 'Write a program'), target + pick(' Напиши программу, которая даст нужный вывод.', ' Write a program that produces the required output.'), [], [],
      pick('Запусти Python и сравни фактический вывод с условием.', 'Run Python and compare its actual output with the task.')),
  ];
  const seed = [...spec.lines.join('\n')].reduce((sum, character) => sum + character.codePointAt(0), 0);
  for (const item of items) {
    if (!item.options.length) continue;
    const shift = seed % item.options.length;
    item.options = [...item.options.slice(shift), ...item.options.slice(0, shift)];
    item.answers = item.answers.map(index => (index - shift + item.options.length) % item.options.length).sort((a, b) => a - b);
  }
  return { version: 1, items };
}
export const outputPracticeSchema = {
  type: 'object', additionalProperties: false, required: ['kind', 'lines'], properties: {
    kind: { type: 'string', enum: ['python-output'] },
    lines: { type: 'array', minItems: 1, maxItems: 6, items: { type: 'string', maxLength: 200, pattern: '^[^\\r\\n]*$' } },
  },
};
/** @returns {Record<string, any>} */
export function outputPracticeSchemaFor(context) {
  const previous = context.recentMaterials?.flatMap(item => item.outputLines ?? []) ?? [];
  if (!previous.length || !context.node) return outputPracticeSchema;
  const step = Math.max(1, (context.curriculum?.nodes.findIndex(node => node.id === context.node.id) ?? 0) + 1);
  const title = [...context.node.title.replace(/\s+/g, ' ').trim()].slice(0, 60).join('');
  const variants = context.learningRequest?.locale === 'en'
    ? [`Practice ${step}: "${title}"`, `Topic ${step}: "${title}"`, `I am learning "${title}" (step ${step}).`, `Example ${step} for "${title}".`]
    : [`Практика ${step}: "${title}"`, `Тема ${step}: "${title}"`, `Я изучаю "${title}" (шаг ${step}).`, `Пример ${step} для темы "${title}".`];
  const candidates = variants.filter(line => isOutputLines([line]) && !previous.includes(line));
  if (!candidates.length) throw new Error('Не удалось выбрать новое проверочное условие вывода.');
  return { ...outputPracticeSchema, properties: { ...outputPracticeSchema.properties, lines: { ...outputPracticeSchema.properties.lines, items: { ...outputPracticeSchema.properties.lines.items, enum: candidates } } } };
}
