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
