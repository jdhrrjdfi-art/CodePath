import { freeCalculationRule, calculationRule, numeric, operation } from './calculation-contracts.mjs';
import type { PythonExercise, PythonLesson } from '../domain/python';
import type { LessonFlowDefinition } from '../domain/lesson-flow';

const variableHints = [
  'Имя переменной стоит слева от =, значение справа. Что нужно показать в результате?',
  'Похожий пример: city = "Казань"\nprint(city). Кавычки нужны значению, но не имени внутри print.',
  'Сначала сохрани нужное значение под своим именем. На следующей строке передай это имя в print(). Если меняешь значение, сделай это до вывода.',
];
const calculationHints = [
  'Проверь, какие числа и действия указаны в условии. Числа для вычислений пишутся без кавычек.',
  'Похожий пример: print(3 * 4). Python сначала перемножит числа, затем покажет 12. Деление записывается через /.',
  'Помести выражение с нужными числами внутрь print(). Сначала вычисляются скобки, затем * и /, затем + и -. Запусти и сравни число с условием.',
];
function exercise(id: string, title: string, prompt: string, rule: PythonExercise['rule'], example: string, starter = ''): PythonExercise {
  const variable = rule.kind === 'variable';
  return { id, title, prompt, rule, starter, objectives: [prompt], printCalls: 1, example,
    success: 'Проверка подтвердила результат и способ его получения. Можно перейти дальше или ещё поэкспериментировать.',
    hints: variable ? variableHints : calculationHints,
    similarExample: variable ? 'city = "Казань"\nprint(city)' : 'print((3 + 5) * 2)',
    solutionExplanation: variable ? 'Знак = связывает имя со значением. В print передаётся имя без кавычек: Python читает сохранённое значение. Само имя можно выбрать другое.' : 'Python выполняет выражение над числами, а print показывает полученное число. Выражение можно записать иначе, если оно выполняет требуемое действие.',
  };
}
const variables = [
  exercise('variable-change', 'Значение под именем', 'В заготовке сохранено приветствие. Измени значение так, чтобы программа вывела «До встречи!». Оставь вывод через переменную.', { kind: 'variable', expected: 'До встречи!' }, 'message = "До встречи!"\nprint(message)', 'message = "Доброе утро!"\nprint(message)\n'),
  exercise('variable-own', 'Своё значение', 'Выбери название любимого места. Сохрани его в переменной с понятным именем и выведи значение. Название полностью на твой выбор.', { kind: 'variable' }, 'place = "Лес"\nprint(place)'),
  exercise('variable-number', 'Сохрани число', 'Сохрани число 9 в переменной с понятным именем. Выведи её значение одной строкой. Кавычки у числа и вычисления не нужны.', { kind: 'variable', expected: 9 }, 'count = 9\nprint(count)'),
];
const arithmetic = [
  exercise('arithmetic-sum', 'Поручи сложение Python', 'На полке 7 книг, рядом ещё 5. Пусть Python сложит эти числа и покажет общее количество. Не пиши готовый ответ вместо вычисления.', calculationRule(operation('+', numeric(7), numeric(5))) as PythonExercise['rule'], 'print(7 + 5)', '# Вычисли общее количество\n'),
  exercise('arithmetic-division', 'Раздели поровну', 'Есть 15 метров ленты. Раздели её на 6 равных частей и выведи длину одной части в метрах, без подписи. Используй деление в Python.', calculationRule(operation('/', numeric(15), numeric(6))) as PythonExercise['rule'], 'print(15 / 6)'),
  exercise('arithmetic-own', 'Свой маленький расчёт', 'Придумай расчёт с числами и одним или несколькими действиями +, -, * или /. Выведи только результат вычисления одной строкой. Числа и задачу выбираешь ты.', freeCalculationRule() as PythonExercise['rule'], 'print((8 + 4) / 3)'),
];
function lesson(id: string, title: string, exercises: PythonExercise[], theory: string): PythonLesson {
  return { id, courseId: 'python-basics', moduleId: 'python-first-steps', executorId: 'pyodide', taskType: 'write-code', topic: 'Python',
    title, subtitle: 'Теория, три небольших упражнения и самостоятельное закрепление.', duration: 15, intro: theory, theory,
    objectives: [], hints: [], starter: '', tests: [], practiceVersion: 1, exercises,
    reinforcements: Object.fromEntries(exercises.map(item => {
      const variable = item.rule.kind === 'variable';
      const position = exercises.indexOf(item);
      const prompts = variable
        ? ['Сохрани фразу «Спокойной ночи!» под своим именем и выведи значение.', 'Выбери название книги, сохрани его в переменной и выведи. Название любое.', 'Сохрани число 12 под понятным именем и выведи значение без подписи.']
        : ['Сложи 11 и 6 средствами Python и выведи результат.', 'Раздели 21 на 4 и выведи число без подписи.', 'Вычисли стоимость 3 предметов по 8 и добавь 5 за доставку. Выведи общую стоимость.'];
      const rules: PythonExercise['rule'][] = variable
        ? [{kind:'variable',expected:'Спокойной ночи!'},{kind:'variable'},{kind:'variable',expected:12}]
        : [calculationRule(operation('+', numeric(11), numeric(6))) as PythonExercise['rule'],calculationRule(operation('/', numeric(21), numeric(4))) as PythonExercise['rule'],calculationRule(operation('+', operation('*', numeric(3), numeric(8)), numeric(5))) as PythonExercise['rule']];
      const examples = variable
        ? ['message = "Спокойной ночи!"\nprint(message)','book = "Маленький принц"\nprint(book)','pages = 12\nprint(pages)']
        : ['print(11 + 6)','print(21 / 4)','print(3 * 8 + 5)'];
      const variant = exercise(item.id + '-repeat', 'Ещё одна попытка: ' + item.title, prompts[position], rules[position], examples[position]);
      return [item.id, variant];
    })) };
}
export const pythonBranchLessons = [
  lesson('python-variables', 'Значения и переменные', variables, 'Переменная даёт значению имя. Так можно сохранить текст или число и использовать его позже.'),
  lesson('python-arithmetic', 'Python как калькулятор', arithmetic, 'Python умеет выполнять вычисления. В print можно передать выражение, а не только готовый текст.'),
];
export const pythonBranchFlows: LessonFlowDefinition[] = [
  { lessonId: 'python-variables', version: 1, editorKind: 'python', introduction: 'Разберёмся, как программа сохраняет значения под именами. Затем попробуешь свои переменные в трёх упражнениях.',
    steps: [
      { id: 'names', title: 'Не переписывать одно и то же', paragraphs: ['Представь, что программа должна помнить название города. Можно связать текст с именем city. Это и есть переменная: имя, по которому программа найдёт значение.', 'Знак = здесь не вопрос о равенстве. Это команда сохранить значение справа под именем слева. Выполнение идёт сверху вниз.'], code: 'city = "Омск"\nprint(city)' },
      { id: 'read', title: 'Имя и текст — не одно и то же', paragraphs: ['print(city) читает значение переменной и показывает Омск. print("city") показывает буквально слово city. Кавычки делают запись текстом.', 'Сначала дай переменной значение, потом используй её. Иначе Python сообщит NameError: такое имя пока неизвестно. Имена чувствительны к регистру: city и City разные.'], code: 'print("city")\ncity = "Омск"\nprint(city)' },
      { id: 'replace', title: 'Значение можно заменить', paragraphs: ['Повторная запись с = меняет значение. Старый текст не объединяется с новым. Следующий print читает текущее значение.', 'Числа тоже можно сохранять. Для числа кавычки не нужны: 9 это число, а "9" это текст. Выбирай понятные имена без пробелов, например books_count. Начинай имя с буквы, не с цифры.'], code: 'city = "Омск"\ncity = "Томск"\nprint(city)\nbooks_count = 9\nprint(books_count)' },
    ],
    question: { prompt: 'Что выведет последняя команда?', code: 'name = "Лена"\nname = "Мира"\nprint(name)', correctOptionId: 'new', options: [
      { id: 'new', text: 'Мира', explanation: 'Вторая запись заменила значение. print читает новое.' },
      { id: 'old', text: 'Лена', explanation: 'Это первое значение. До print оно уже заменено.' },
      { id: 'literal', text: 'name', explanation: 'Так было бы с print("name"). Здесь передано имя без кавычек.' },
    ] },
  },
  { lessonId: 'python-arithmetic', version: 1, editorKind: 'python', introduction: 'Поручим Python считать: сначала короткие примеры, затем три небольших расчёта в твоём коде.',
    steps: [
      { id: 'numbers', title: 'Пусть считает программа', paragraphs: ['Уже знакомый print умеет показывать не только текст. Передай ему действие над числами: Python сначала получит результат, потом выведет его.', 'Плюс складывает, минус вычитает. Числа для вычислений пишутся без кавычек. "3 + 2" это текст, его Python считать не будет.'], code: 'print(3 + 2)\nprint(9 - 4)' },
      { id: 'operators', title: 'Умножение и деление', paragraphs: ['Для умножения используется звёздочка *, для деления косая черта /. Запись 8 / 2 даёт 4.0. Это тоже правильное число: .0 показывает, что результат деления представлен дробным типом.', 'Дробную часть записывают через точку, не запятую: 2.5. На ноль делить нельзя: Python остановится с ZeroDivisionError. Это ошибка конкретного действия, а не поломка приложения.'], code: 'print(3 * 5)\nprint(8 / 2)\nprint(5 / 2)' },
      { id: 'order', title: 'Порядок действий', paragraphs: ['Как в обычном счёте: * и / выполняются раньше + и -. Скобки позволяют изменить порядок.', 'Каждое выражение можно передать в print. Сейчас не нужны переменные или ввод с клавиатуры. Если результат не тот, проверь числа, знак действия и скобки по одному.'], code: 'print(2 + 3 * 4)\nprint((2 + 3) * 4)' },
    ],
    question: { prompt: 'Какой результат покажет программа?', code: 'print(2 + 3 * 4)', correctOptionId: 'priority', options: [
      { id: 'priority', text: '14', explanation: 'Сначала 3 * 4 = 12, потом 2 + 12.' },
      { id: 'left', text: '20', explanation: 'Так было бы со скобками: (2 + 3) * 4.' },
      { id: 'text', text: '2 + 3 * 4', explanation: 'Без кавычек это выражение, а не текст.' },
    ] },
  },
];
