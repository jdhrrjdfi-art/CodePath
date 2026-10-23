import type { CodeCompletion } from './completions';
import { t } from '../i18n/locale';

const functions = (entries: [string, string, string[]][], kind: CodeCompletion['kind'] = 'method'): CodeCompletion[] => entries.map(([label, description, parameters]) => ({
  label, text: label + '()', cursor: label.length + 1, description, kind, parameters,
}));

const members: Record<string, CodeCompletion[]> = {
  str: functions([
    ['upper', 'Строка в верхнем регистре', []], ['lower', 'Строка в нижнем регистре', []],
    ['strip', 'Убрать пробельные символы по краям', ['chars=None']], ['split', 'Разделить строку на список', ['sep=None', 'maxsplit=-1']],
    ['replace', 'Заменить части строки', ['old', 'new', 'count=-1']], ['join', 'Соединить строки этим разделителем', ['iterable']],
    ['startswith', 'Проверить начало строки', ['prefix']], ['endswith', 'Проверить конец строки', ['suffix']],
    ['find', 'Индекс первого вхождения или -1', ['sub']], ['format', 'Подставить значения в строку', ['*args', '**kwargs']],
  ]),
  list: functions([
    ['append', 'Добавить один элемент в конец списка', ['value']], ['extend', 'Добавить элементы другой коллекции', ['iterable']],
    ['insert', 'Вставить элемент по индексу', ['index', 'value']], ['pop', 'Удалить и вернуть элемент', ['index=-1']],
    ['remove', 'Удалить первое указанное значение', ['value']], ['sort', 'Отсортировать сам список', ['key=None', 'reverse=False']],
    ['reverse', 'Развернуть сам список', []], ['count', 'Количество вхождений значения', ['value']],
    ['index', 'Индекс первого вхождения значения', ['value']], ['clear', 'Очистить список', []], ['copy', 'Копия списка', []],
  ]),
  dict: functions([
    ['get', 'Значение по ключу или запасное значение', ['key', 'default=None']], ['keys', 'Ключи словаря', []],
    ['values', 'Значения словаря', []], ['items', 'Пары ключ–значение', []], ['update', 'Обновить значения словаря', ['other']],
    ['pop', 'Удалить ключ и вернуть значение', ['key']], ['setdefault', 'Получить или добавить значение по умолчанию', ['key', 'default=None']],
    ['clear', 'Очистить словарь', []], ['copy', 'Копия словаря', []],
  ]),
  set: functions([
    ['add', 'Добавить элемент множества', ['element']], ['discard', 'Убрать элемент, если он существует', ['element']],
    ['union', 'Объединение множеств', ['other']], ['intersection', 'Пересечение множеств', ['other']],
  ]),
  math: [...functions([
    ['sqrt', 'Квадратный корень', ['x']], ['floor', 'Округлить вниз', ['x']], ['ceil', 'Округлить вверх', ['x']],
    ['sin', 'Синус угла в радианах', ['x']], ['cos', 'Косинус угла в радианах', ['x']],
  ], 'function'), { label: 'pi', text: 'pi', description: 'Число π', kind: 'property' }],
  random: functions([
    ['randint', 'Случайное целое между a и b включительно', ['a', 'b']], ['choice', 'Случайный элемент последовательности', ['seq']],
    ['random', 'Случайное число от 0 включительно до 1', []], ['shuffle', 'Перемешать список на месте', ['sequence']],
  ], 'function'),
  json: functions([
    ['loads', 'Прочитать значение из JSON-строки', ['s']], ['dumps', 'Преобразовать значение в JSON-строку', ['obj']],
  ], 'function'),
};
const modules = ['math', 'random', 'json', 'collections', 'itertools', 'datetime', 'statistics'];
const builtinParameters: Record<string, string[]> = {
  print: ['*objects', "sep=' '", "end='\\n'"], input: ["prompt=''"], len: ['obj'], range: ['start', 'stop', 'step=1'],
  str: ["object=''"], int: ['value=0', 'base=10'], float: ['value=0.0'], sum: ['iterable', 'start=0'], sorted: ['iterable', 'key=None', 'reverse=False'],
  enumerate: ['iterable', 'start=0'], abs: ['number'], round: ['number', 'ndigits=None'], min: ['*args'], max: ['*args'],
};
const snippets: Record<string, string> = {
  for: 'for ${1:item} in ${2:items}:\n\t$0',
  if: 'if ${1:condition}:\n\t$0',
  def: 'def ${1:function_name}(${2:parameters}):\n\t$0',
  class: 'class ${1:ClassName}:\n\t$0',
  try: 'try:\n\t${1:pass}\nexcept ${2:Exception} as ${3:error}:\n\t$0',
};

function symbols(source: string): CodeCompletion[] {
  const entries: CodeCompletion[] = [];
  for (const match of source.matchAll(/^\s*(?:async\s+)?def\s+([\p{ID_Continue}_]+)\s*\(([^\n)]*)\)/gmu)) {
    const parameters = match[2].split(',').map(parameter => parameter.trim()).filter(parameter => parameter && parameter !== 'self' && parameter !== 'cls');
    entries.push({ label: match[1], text: match[1] + '()', cursor: match[1].length + 1, description: 'Функция из текущего файла', kind: 'function', parameters });
  }
  for (const match of source.matchAll(/^\s*class\s+([\p{ID_Continue}_]+)/gmu)) {
    entries.push({ label: match[1], text: match[1], description: 'Класс из текущего файла', kind: 'class' });
  }
  return entries;
}

function receiverMembers(source: string, receiver: string) {
  const escaped = receiver.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const imported of source.matchAll(/^\s*import\s+(\w+)(?:\s+as\s+(\w+))?\s*$/gm)) {
    if ((imported[2] ?? imported[1]) === receiver) return members[imported[1]] ?? [];
  }
  let type: string | undefined;
  for (const match of source.matchAll(new RegExp('^\\s*' + escaped + '(?:\\s*:\\s*(str|list|dict|set)(?:\\[[^\\n]*?\\])?)?\\s*=\\s*([^\\n]*)', 'gm'))) {
    const expression = match[2].trim();
    type = match[1] ?? (/^(?:[furb]*["']|str\()/i.test(expression) ? 'str' : /^(?:\[|list\()/.test(expression) ? 'list'
      : /^(?:dict\(|\{\s*\}|\{[^\n]*:)/.test(expression) ? 'dict' : /^(?:set\(|\{)/.test(expression) ? 'set'
      : expression.match(/^([\p{ID_Continue}_]+)\s*\(/u)?.[1]);
  }
  if (!type) return [];
  if (members[type]) return members[type];
  const lines = source.split('\n');
  const beginning = lines.findIndex(line => new RegExp('^\\s*class\\s+' + type + '\\b').test(line));
  if (beginning < 0) return [];
  const indent = lines[beginning].match(/^\s*/)?.[0].length ?? 0;
  const body: string[] = [];
  for (const line of lines.slice(beginning + 1)) {
    if (line.trim() && (line.match(/^\s*/)?.[0].length ?? 0) <= indent) break;
    body.push(line);
  }
  const block = body.join('\n');
  const entries: CodeCompletion[] = symbols(block).filter(entry => entry.kind === 'function' && !entry.label.startsWith('__')).map(entry => ({ ...entry, kind: 'method' as const }));
  for (const match of block.matchAll(/\bself\.([\p{ID_Continue}_]+)\s*=/gu)) {
    if (!entries.some(entry => entry.label === match[1])) entries.push({ label: match[1], text: match[1], description: t('Поле класса ') + type, kind: 'property' });
  }
  return entries;
}

export function pythonCompletions(source: string, offset: number): CodeCompletion[] | null {
  const before = source.slice(0, offset);
  const line = before.slice(before.lastIndexOf('\n') + 1);
  const imported = line.match(/^\s*from\s+(\w+)\s+import\s+[\w]*$/);
  if (imported) return members[imported[1]]?.map(entry => ({ ...entry, text: entry.label, cursor: undefined })) ?? [];
  if (/^\s*(?:import|from)\s+\w*$/.test(line)) return modules.map(label => ({ label, text: label, description: 'Модуль стандартной библиотеки', kind: 'module' }));
  const receiver = line.match(/([\p{ID_Continue}_]+)\.[\p{ID_Continue}_]*$/u)?.[1];
  return receiver ? receiverMembers(source, receiver) : null;
}

export function pythonSymbols(source: string): CodeCompletion[] {
  return [...symbols(source), ...[
    ['and', 'Логическое «и»'], ['or', 'Логическое «или»'], ['not', 'Логическое отрицание'], ['in', 'Проверка принадлежности'],
    ['is', 'Сравнение идентичности объектов'], ['from', 'Импорт из модуля'], ['as', 'Псевдоним при импорте'],
    ['break', 'Завершить цикл'], ['continue', 'Перейти к следующей итерации'], ['pass', 'Пустой блок'],
    ['raise', 'Вызвать исключение'], ['except', 'Обработать исключение'], ['finally', 'Выполнить при любом исходе'],
    ['with', 'Контекстный менеджер'], ['lambda', 'Короткая функция'], ['assert', 'Проверить утверждение'],
    ['yield', 'Выдать значение генератора'], ['async', 'Асинхронная функция'], ['await', 'Ожидание асинхронного результата'],
  ].map(([label, description]) => ({ label, text: label + ' ', description })), ...functions([
    ['abs', 'Модуль числа', ['number']], ['round', 'Округление числа', ['number', 'ndigits=None']],
    ['min', 'Наименьшее значение', ['*args']], ['max', 'Наибольшее значение', ['*args']],
    ['zip', 'Обход нескольких коллекций одновременно', ['*iterables']], ['isinstance', 'Проверить тип объекта', ['obj', 'classinfo']],
    ['list', 'Создать список', ['iterable=()']], ['dict', 'Создать словарь', []], ['set', 'Создать множество', ['iterable=()']],
    ['tuple', 'Создать кортеж', ['iterable=()']], ['bool', 'Логическое значение объекта', ['obj=False']],
  ], 'function'), ...[
    ['for', 'for item in items:\n    ', 'Шаблон цикла по коллекции'],
    ['if', 'if condition:\n    ', 'Шаблон условного блока'],
    ['def', 'def function_name():\n    ', 'Шаблон функции'],
    ['class', 'class ClassName:\n    ', 'Шаблон класса'],
    ['try', 'try:\n    pass\nexcept Exception as error:\n    ', 'Шаблон обработки исключения'],
  ].map(([label, text, description]) => ({ label: label + ' block', filterText: label, text, snippet: snippets[label], description, kind: 'snippet' as const }))];
}

export function pythonSignature(source: string, offset: number) {
  const call = source.slice(0, offset).match(/([\p{ID_Continue}_.]+)\(([^()\n]*)$/u);
  if (!call) return undefined;
  const name = call[1];
  const separator = name.lastIndexOf('.');
  const entry = separator < 0 ? symbols(source).find(entry => entry.label === name)
    : receiverMembers(source, name.slice(0, separator)).find(entry => entry.label === name.slice(separator + 1));
  const parameters = entry?.parameters ?? builtinParameters[name];
  if (!parameters) return undefined;
  return { label: name + '(' + parameters.join(', ') + ')', parameters,
    activeParameter: Math.min(Math.max(0, parameters.length - 1), call[2].split(',').length - 1), description: entry?.description ?? 'Параметры функции Python' };
}
