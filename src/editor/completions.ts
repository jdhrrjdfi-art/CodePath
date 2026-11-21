import { pythonCompletions, pythonSymbols } from './python-intelligence';
import { t } from '../i18n/locale';

export interface CodeCompletion {
  label: string;
  text: string;
  description: string;
  cursor?: number;
  kind?: 'variable' | 'function' | 'method' | 'property' | 'module' | 'class' | 'snippet';
  parameters?: string[];
  filterText?: string;
  snippet?: string;
}

const python: CodeCompletion[] = [
  { label: 'print', text: 'print()', cursor: 6, description: 'Вывести значение в результат программы' },
  { label: 'input', text: 'input()', cursor: 6, description: 'Прочитать строку ввода' },
  { label: 'len', text: 'len()', cursor: 4, description: 'Длина строки или коллекции' },
  { label: 'range', text: 'range()', cursor: 6, description: 'Последовательность чисел для цикла' },
  { label: 'str', text: 'str()', cursor: 4, description: 'Преобразовать значение в строку' },
  { label: 'int', text: 'int()', cursor: 4, description: 'Преобразовать значение в целое число' },
  { label: 'float', text: 'float()', cursor: 6, description: 'Преобразовать значение в дробное число' },
  { label: 'sum', text: 'sum()', cursor: 4, description: 'Сумма чисел в коллекции' },
  { label: 'sorted', text: 'sorted()', cursor: 7, description: 'Новая отсортированная коллекция' },
  { label: 'enumerate', text: 'enumerate()', cursor: 10, description: 'Индексы и значения коллекции' },
  { label: 'if', text: 'if ', description: 'Условие: после выражения нужны двоеточие и отступ' },
  { label: 'elif', text: 'elif ', description: 'Дополнительное условие' },
  { label: 'else', text: 'else:', description: 'Ветка, если условие не выполнено' },
  { label: 'for', text: 'for ', description: 'Перебрать элементы коллекции' },
  { label: 'while', text: 'while ', description: 'Повторять, пока условие истинно' },
  { label: 'def', text: 'def ', description: 'Объявить функцию' },
  { label: 'return', text: 'return ', description: 'Вернуть результат функции' },
  { label: 'import', text: 'import ', description: 'Подключить модуль' },
  { label: 'True', text: 'True', description: 'Логическое значение «истина»' },
  { label: 'False', text: 'False', description: 'Логическое значение «ложь»' },
  { label: 'None', text: 'None', description: 'Отсутствие значения' },
];
const javascript: CodeCompletion[] = [
  { label: 'console.log', text: 'console.log()', cursor: 12, description: 'Вывести значение в консоль' },
  { label: 'const', text: 'const ', description: 'Объявить переменную без переназначения' },
  { label: 'let', text: 'let ', description: 'Объявить изменяемую переменную' },
  { label: 'function', text: 'function ', description: 'Объявить функцию' },
  { label: 'return', text: 'return ', description: 'Вернуть результат функции' },
  { label: 'if', text: 'if () {\n    \n}', cursor: 4, description: 'Выполнить блок по условию' },
  { label: 'for', text: 'for () {\n    \n}', cursor: 5, description: 'Повторить блок кода' },
  { label: 'document.querySelector', text: 'document.querySelector(\'\')', cursor: 24, description: 'Найти элемент страницы по CSS-селектору' },
  { label: 'addEventListener', text: 'addEventListener()', cursor: 17, description: 'Подписаться на событие элемента' },
  { label: 'true', text: 'true', description: 'Логическое значение «истина»' },
  { label: 'false', text: 'false', description: 'Логическое значение «ложь»' },
];
const catalogue: Readonly<Record<string, readonly CodeCompletion[]>> = {
  python, javascript,
  typescript: [...javascript,
    { label: 'interface', text: 'interface ', description: 'Описать структуру объекта' },
    { label: 'type', text: 'type ', description: 'Объявить тип' },
  ],
  cpp: [
    { label: 'std::cout', text: 'std::cout << ', description: 'Вывести значение в стандартный поток' },
    { label: 'std::cin', text: 'std::cin >> ', description: 'Прочитать значение из стандартного потока' },
    { label: 'std::string', text: 'std::string ', description: 'Строка C++' },
    { label: 'int', text: 'int ', description: 'Целое число' },
    { label: 'return', text: 'return ', description: 'Вернуть результат функции' },
  ],
  html: [
    { label: 'div', text: '<div></div>', cursor: 5, description: 'Контейнер для содержимого' },
    { label: 'p', text: '<p></p>', cursor: 3, description: 'Абзац текста' },
    { label: 'button', text: '<button></button>', cursor: 8, description: 'Кнопка' },
    { label: 'h1', text: '<h1></h1>', cursor: 4, description: 'Основной заголовок страницы' },
    { label: 'input', text: '<input type="text">', description: 'Поле ввода текста' },
  ],
  css: [
    { label: 'color', text: 'color: ;', cursor: 7, description: 'Цвет текста' },
    { label: 'background', text: 'background: ;', cursor: 12, description: 'Фон элемента' },
    { label: 'display', text: 'display: ;', cursor: 9, description: 'Способ размещения элемента' },
    { label: 'padding', text: 'padding: ;', cursor: 9, description: 'Внутренний отступ' },
    { label: 'margin', text: 'margin: ;', cursor: 8, description: 'Внешний отступ' },
    { label: 'font-size', text: 'font-size: ;', cursor: 11, description: 'Размер текста' },
  ],
};

export const completionLanguages = Object.keys(catalogue);

export function codeCompletions(language: string, prefix: string, source = '', offset = source.length): readonly CodeCompletion[] {
  const normalized = prefix.toLowerCase();
  const contextual = language === 'python' ? pythonCompletions(source, offset) : null;
  const matches = (entry: CodeCompletion) => (entry.filterText ?? entry.label).toLowerCase().startsWith(normalized);
  if (contextual !== null) return contextual.filter(matches).map(entry => ({ ...entry, description: t(entry.description) }));
  const entries = [...(language === 'python' ? pythonSymbols(source) : []), ...(catalogue[language] ?? [])];
  const labels = new Set(entries.map(entry => entry.label));
  for (const identifier of documentIdentifiers(source, language)) {
    if (labels.has(identifier) || identifier === prefix || !identifier.toLowerCase().startsWith(normalized)) continue;
    labels.add(identifier);
    entries.push({ label: identifier, text: identifier, description: 'Имя из текущего файла', kind: 'variable' });
  }
  const unique = new Set<string>();
  return entries.filter(entry => {
    if (!matches(entry) || unique.has(entry.label)) return false;
    unique.add(entry.label); return true;
  }).map(entry => ({ ...entry, description: t(entry.description) }));
}

function documentIdentifiers(source: string, language: string) {
  const identifiers = new Set<string>();
  const text = source.slice(0, 200_000);
  const start = /[\p{ID_Start}_$]/u, continuation = /[\p{ID_Continue}$]/u;
  let offset = 0;
  while (offset < text.length && identifiers.size < 2000) {
    const character = text[offset];
    if ((language === 'python' && character === '#') || (language !== 'python' && text.startsWith('//', offset))) {
      const nextLine = text.indexOf('\n', offset);
      offset = nextLine < 0 ? text.length : nextLine + 1;
    } else if (language !== 'python' && text.startsWith('/*', offset)) {
      const end = text.indexOf('*/', offset + 2);
      offset = end < 0 ? text.length : end + 2;
    } else if (character === '"' || character === "'" || character === '`') {
      const quote = language === 'python' && text.startsWith(character.repeat(3), offset) ? character.repeat(3) : character;
      offset += quote.length;
      while (offset < text.length) {
        if (text[offset] === '\\') { offset += 2; continue; }
        if (text.startsWith(quote, offset)) { offset += quote.length; break; }
        if (text[offset] === '\n' && quote.length === 1 && quote !== '`') break;
        offset += 1;
      }
    } else if (start.test(character)) {
      const from = offset++;
      while (offset < text.length && continuation.test(text[offset])) offset += 1;
      identifiers.add(text.slice(from, offset));
    } else {
      offset += 1;
    }
  }
  return identifiers;
}

export function completionPrefix(source: string, offset: number, language: string) {
  const before = source.slice(0, offset);
  const pattern = language === 'css' ? /[\p{ID_Continue}$-]+$/u : language === 'cpp' ? /[\p{ID_Continue}$:]+$/u : language === 'python' ? /[\p{ID_Continue}$]+$/u : /[\p{ID_Continue}$.]+$/u;
  const prefix = before.match(pattern)?.[0] ?? '';
  return { prefix, start: offset - prefix.length };
}
