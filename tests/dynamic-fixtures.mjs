export const learningRequest = { subject: { kind: 'language', key: 'python', title: 'Python' }, goal: 'Понимать расчёт площади', level: 'beginner', style: 'examples', locale: 'ru' };
export const curriculum = { title: 'Моя геометрия на Python', summary: 'Контролируемый ответ для теста контракта, не ответ настоящей модели.',
  modules: [{ id: 'geometry', title: 'Геометрия', parentId: null }, { id: 'rectangles', title: 'Прямоугольники', parentId: 'geometry' }],
  nodes: [{ id: 'rectangle-area', moduleId: 'rectangles', title: 'Площадь прямоугольника', outcome: 'Вычислять площадь по двум сторонам.', prerequisites: [] },
    { id: 'compound-area', moduleId: 'geometry', title: 'Составные фигуры', outcome: 'Объединять площади.', prerequisites: ['rectangle-area'] }] };
export const material = { title: 'Площадь и возвращаемое значение', sections: [
  { id: 'area', title: 'Что такое площадь', body: 'Площадь показывает, сколько единичных квадратов помещается в фигуре. У прямоугольника она равна произведению сторон.', example: 'print(3 * 4)', explanation: 'Умножаем длину на ширину. Этот пример выполняется настоящим Python перед публикацией.' },
  { id: 'return-value', title: 'Как вернуть число', body: 'Функция получает входные значения и может вернуть результат через return. Это не то же самое, что напечатать его.', example: 'def double(value):\n    return value * 2\nprint(double(3))', explanation: 'Сначала функция вычисляет значение, затем отдельный print показывает его.' }],
  question: { prompt: 'Что делает return?', options: ['Возвращает значение', 'Только печатает текст'], answer: 0, explanation: 'return передаёт результат вызвавшему коду.' },
  sources: [{ title: 'Python: функции', url: 'https://docs.python.org/3/tutorial/controlflow.html' }],
  practice: { kind: 'python-formula-v1', parameters: ['width', 'height'], expression: { op: 'multiply', value: null, left: { op: 'arg', value: 0, left: null, right: null }, right: { op: 'arg', value: 1, left: null, right: null } },
    reference: 'def solve(width, height):\n    return width * height', hints: ['Подумай, как связаны стороны и площадь.', 'Для произведения Python использует *: например, 2 * 3.', 'Функция должна вернуть произведение своих двух параметров через return.'] } };
export const activityMaterial = () => ({ ...material, activitySet: { version: 1, items: [
  { id: 'read-return', kind: 'single-choice', title: 'Зачем return', prompt: 'Как функция передаёт вычисленное значение вызывающему коду?', options: ['Через return', 'Только через print', 'Через имя файла'], answers: [0], explanation: 'return возвращает значение из функции. print показывает текст в выводе.', starter: null },
  { id: 'choose-facts', kind: 'multiple-choice', title: 'Две особенности', prompt: 'Выбери верные утверждения о функциях.', options: ['Функция может возвращать число', 'Аргументы могут изменяться при каждом вызове', 'print всегда заменяет return'], answers: [0, 1], explanation: 'Функцию вызывают с разными аргументами; return возвращает вычисленный результат.', starter: null },
  { id: 'spot-bug', kind: 'find-error', title: 'Где затруднение', prompt: 'Функция только печатает площадь. Почему проверка возвращаемого значения не проходит?', options: ['print не возвращает площадь из функции', 'Имя solve запрещено'], answers: [0], explanation: 'Здесь требуется вернуть значение, а не только показать его на экране.', starter: null },
  { id: 'repair-area', kind: 'repair-code', title: 'Исправь вычисление', prompt: 'Исправь функцию расчёта площади, сохранив использование обеих сторон.', options: [], answers: [], explanation: 'Для площади прямоугольника нужно произведение сторон.', starter: 'def solve(width, height):\n    return width + height' },
  { id: 'remove-return', kind: 'remove-line', title: 'Убери лишнее', prompt: 'В функции есть строка, которая мешает вернуть вычисленную площадь. Удали её.', options: [], answers: [], explanation: 'Первый return завершает функцию до вычисления площади.', starter: 'def solve(width, height):\n    return 999\n    return width * height' },
  { id: 'write-area', kind: 'write-code', title: 'Теперь самостоятельно', prompt: 'Напиши функцию расчёта площади прямоугольника по двум сторонам. Можно использовать промежуточную переменную.', options: [], answers: [], explanation: 'Функция возвращает произведение двух аргументов; способ вычисления может отличаться.', starter: null },
] } });
// Current plan contract; historical two-topic/material fixtures above stay frozen.
export const tenLessonCurriculum={...curriculum,modules:[{id:'module-one',title:'Геометрия',parentId:null}],nodes:[
 ...curriculum.nodes.map(node=>({...node,moduleId:'module-one'})),
 ...Array.from({length:8},(_,index)=>({id:'review-'+index,moduleId:'module-one',title:'Закрепление '+(index+1),outcome:'Решить задачу на площадь '+(index+1),prerequisites:['rectangle-area']})),
]};
