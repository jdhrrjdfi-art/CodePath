import { calculationRule, numeric, operation } from './calculation-contracts.mjs';
export const creatorTemplateIds = ['print.repair','print.postcard','variable.repair','variable.timeline','arithmetic.repair-order','arithmetic.change'];
const keys = ['text','a','b','c','operation','situation'];
const exact = (value, names) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name));
const skillFor = id => id.startsWith('print.') ? 'python.print' : id.startsWith('variable.') ? 'python.variables' : 'python.arithmetic';
export function validateCreatorSpec(spec, expectedSkillId) {
  if (!exact(spec, ['skillId','templateId','templateVersion','parameters']) || spec.templateVersion !== 2 || !creatorTemplateIds.includes(spec.templateId) ||
    spec.skillId !== expectedSkillId || skillFor(spec.templateId) !== expectedSkillId || !exact(spec.parameters, keys)) throw new Error('Недопустимый шаблон нового задания');
  const params = spec.parameters;
  const used = ['print.repair','print.postcard','variable.repair'].includes(spec.templateId) ? ['text'] : spec.templateId === 'variable.timeline' ? ['a','b'] : ['a','b','c'];
  for (const key of keys.filter(key => key !== 'situation' && !used.includes(key))) if (params[key] !== null) throw new Error('Лишний параметр нового задания');
  if (used.includes('text') && (typeof params.text !== 'string' || !params.text.trim() || params.text.trim() !== params.text || params.text.length > 80 || /[\u0000-\u001f\u007f]/.test(params.text))) throw new Error('Нужен короткий обычный текст');
  for (const key of ['a','b','c'].filter(key => used.includes(key))) if (!Number.isInteger(params[key]) || Math.abs(params[key]) > 100) throw new Error('Недопустимые данные задания');
  const situations = spec.templateId === 'print.repair' ? ['greeting','plans'] : spec.templateId === 'print.postcard' ? ['story','plans'] : spec.templateId === 'variable.repair' ? ['city','book'] : ['points','items','pages'];
  if (!situations.includes(params.situation)) throw new Error('Ситуация не соответствует заданию');
  if (spec.templateId === 'variable.timeline' && params.a === params.b) throw new Error('Состояние должно измениться');
  if (spec.templateId === 'arithmetic.change' && (params.a < 1 || params.b < 1 || params.c < params.a * params.b)) throw new Error('Бюджета должно хватать на покупку');
  return { skillId: expectedSkillId, templateId: spec.templateId, templateVersion: 2, parameters: Object.fromEntries(keys.map(key => [key, params[key]])) };
}
export function buildCreatorExercise(input, id) {
  const spec = validateCreatorSpec(input, input.skillId), params = spec.parameters;
  let title, prompt, rule, example, starter = '', objectives, hints, similarExample, solutionExplanation;
  if (spec.templateId === 'print.repair') {
    title = 'Верни программе возможность говорить';
    prompt = 'В готовой программе потерялся один знак, и Python не может её выполнить. Исправь программу, чтобы она вывела «' + params.text + '» одной строкой. Сам текст менять не нужно.';
    starter = 'print(' + JSON.stringify(params.text);
    rule = { kind: 'fixed', expected: params.text }; example = starter + ')';
    objectives = ['Исправь синтаксическую ошибку.', 'Один вызов print и заданный текст без лишних строк.'];
    hints = ['Сравни, какие знаки открывают команду и какие её закрывают.', 'В похожем print("Добрый вечер!") у скобок есть пара.', 'Сверь начало и конец вызова. После закрывающей кавычки нужно завершить скобки.'];
    similarExample = 'print("Добрый вечер!")'; solutionExplanation = 'Кавычки ограничивают текст, а скобки — аргумент команды. Когда у открывающей скобки есть закрывающая, Python может выполнить вызов.';
  } else if (spec.templateId === 'print.postcard') {
    const footer = params.situation === 'story' ? 'Записано.' : 'До завтра.';
    title = 'Открытка из трёх строк';
    prompt = 'Сделай маленькую текстовую открытку. Первая строка: «' + params.text + '». Во второй придумай свою непустую фразу. Последняя строка: «' + footer + '». Для каждой строки нужен отдельный print().';
    rule = { kind: 'line-sequence', lines: [{ kind: 'fixed', text: params.text }, { kind: 'free' }, { kind: 'fixed', text: footer }] };
    example = 'print(' + JSON.stringify(params.text) + ')\nprint("Сегодня нашёл интересную идею")\nprint(' + JSON.stringify(footer) + ')';
    objectives = ['Три строки в заданном порядке.', 'Середину придумай сам.', 'Три отдельных вызова print.'];
    hints = ['Какая часть задана точно, а где можно придумать свой текст?', 'Два print на соседних строках показывают две отдельные фразы.', 'Сначала выведи заголовок, затем свою фразу, затем последнюю строку. У каждой команды свои кавычки и скобки.'];
    similarExample = 'print("Начало")\nprint("Моя мысль")\nprint("Конец")'; solutionExplanation = 'Каждый print выполняется по очереди. Первый и последний тексты заданы условием, середина может быть любой непустой фразой.';
  } else if (spec.templateId === 'variable.repair') {
    title = 'Почему выводится имя, а не значение?';
    prompt = 'В переменной уже сохранено ' + (params.situation === 'city' ? 'название города' : 'название книги') + ' «' + params.text + '». Но вывод показывает не то. Исправь вывод так, чтобы print прочитал сохранённое значение. Имя переменной можно выбрать другое.';
    starter = 'value = ' + JSON.stringify(params.text) + '\nprint("value")';
    rule = { kind: 'variable', expected: params.text }; example = 'value = ' + JSON.stringify(params.text) + '\nprint(value)';
    objectives = ['Сохрани исходное значение в переменной.', 'Передай в print имя, а не текст имени.'];
    hints = ['Посмотри, что означают кавычки внутри print.', 'city = "Омск", затем print(city): второй вызов читает имя без кавычек.', 'В присваивании кавычки нужны для текста. В выводе нужно прочитать переменную, а не повторить её имя как обычный текст.'];
    similarExample = 'city = "Омск"\nprint(city)'; solutionExplanation = 'Слева от = находится имя, справа — значение. Кавычки в print превращали имя в обычный текст. Без них Python читает значение по этому имени.';
  } else if (spec.templateId === 'variable.timeline') {
    title = 'Два состояния одного счётчика';
    prompt = 'Сохрани в переменной число ' + params.a + ' и выведи его. Затем замени значение этой же переменной на ' + params.b + ' и выведи ещё раз. Должны получиться две числовые строки в этом порядке, без подписей.';
    rule = { kind: 'state-sequence', initial: params.a, final: params.b }; example = 'count = ' + params.a + '\nprint(count)\ncount = ' + params.b + '\nprint(count)';
    objectives = ['Одно имя хранит исходное и новое число.', 'Первый вывод до изменения, второй — после.', 'Два вызова print, числа без кавычек.'];
    hints = ['Каким будет значение в момент первого print и в момент второго?', 'В примере count = 2; print(count); count = 6; print(count) имя одно, а значения меняются.', 'Сначала присвой исходное число и прочитай имя. Потом выполни новое присваивание тому же имени и снова прочитай его. Не заменяй вывод готовыми числами.'];
    similarExample = 'count = 2\nprint(count)\ncount = 6\nprint(count)'; solutionExplanation = 'Команды идут сверху вниз. Первый print читает первое значение. Повторное присваивание меняет значение под тем же именем, и второй print видит уже новое.';
  } else if (spec.templateId === 'arithmetic.repair-order') {
    title = 'Исправь порядок расчёта';
    prompt = 'Программа должна сначала сложить ' + params.a + ' и ' + params.b + ', затем умножить сумму на ' + params.c + '. В заготовке порядок другой. Исправь расчёт и выведи только число.';
    starter = 'print(' + params.a + ' + ' + params.b + ' * ' + params.c + ')';
    rule = calculationRule(operation('*', operation('+', numeric(params.a), numeric(params.b)), numeric(params.c)));
    example = 'print((' + params.a + ' + ' + params.b + ') * ' + params.c + ')';
    objectives = ['Сложение должно произойти до умножения.', 'Используй ровно исходные числа.', 'Покажи результат вычисления, не готовое число.'];
    hints = ['Как Python выбирает, какое действие выполнить первым?', 'В (2 + 4) * 3 скобки заставляют сначала получить сумму.', 'Отметь скобками ту часть, которая по условию должна быть вычислена первой. Остальные числа и действие оставь связанными с выводом.'];
    similarExample = 'print((2 + 4) * 3)'; solutionExplanation = 'Без скобок умножение выполняется раньше сложения. Скобки меняют порядок. Можно сохранить промежуточную сумму в переменной и затем умножить её.';
  } else {
    title = 'Небольшой бюджет покупки';
    prompt = 'У тебя ' + params.c + ' монет. Нужно купить ' + params.a + ' предметов по ' + params.b + ' монет каждый. Найди стоимость всей покупки умножением, затем вычти её из бюджета. Пусть Python выполнит оба действия и покажет только остаток, без подписи.';
    rule = calculationRule(operation('-', numeric(params.c), operation('*', numeric(params.a), numeric(params.b))));
    example = 'print(' + params.c + ' - ' + params.a + ' * ' + params.b + ')';
    objectives = ['Умножь количество предметов на цену одного.', 'Вычти эту стоимость из бюджета.', 'Используй числа условия, не готовый ответ.'];
    hints = ['Нужно вычесть цену одного предмета или стоимость всей покупки?', 'Стоимость трёх предметов по две монеты можно получить как 3 * 2.', 'Найди общую стоимость умножением количества на цену. Затем вычти её из исходного бюджета и покажи результат.'];
    similarExample = 'print(20 - 3 * 2)'; solutionExplanation = 'Умножение даёт стоимость всей покупки. Вычитание из бюджета показывает оставшиеся монеты. Промежуточную стоимость можно сохранить отдельно, результат проверяется по исходным данным и действиям.';
  }
  return { id, title, prompt, objectives, starter, rule, printCalls: spec.templateId === 'print.postcard' ? 3 : spec.templateId === 'variable.timeline' ? 2 : 1,
    example, similarExample, hints, solutionExplanation, success: 'Задание выполнено. Код и результат этой попытки сохранены отдельно.' };
}
const params = values => ({ text: null, a: null, b: null, c: null, operation: null, situation: 'items', ...values });
const prepared = [
  ['print.repair', { text: 'И снова привет!', situation: 'greeting' }],
  ['print.postcard', { text: 'Одна маленькая история', situation: 'story' }],
  ['variable.repair', { text: 'Томск', situation: 'city' }],
  ['variable.timeline', { a: 4, b: 11, situation: 'points' }],
  ['arithmetic.repair-order', { a: 2, b: 5, c: 4, situation: 'pages' }],
  ['arithmetic.change', { a: 3, b: 7, c: 50, situation: 'items' }],
].map(([templateId, values]) => validateCreatorSpec({ skillId: skillFor(templateId), templateId, templateVersion: 2, parameters: params(values) }, skillFor(templateId)));
export const creatorPreparedSpecs = skillId => prepared.filter(spec => spec.skillId === skillId);
