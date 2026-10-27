const block = (id, type, title, extra = {}) => ({ id, type, title, text: '', code: '', markup: '', style: '', items: [], values: [], target: '', ...extra });
export const newScreenBlock = (type, id) => {
  const defaults = {
    text: { title: 'Объяснение', text: 'Добавь короткое объяснение темы.' },
    editor: { title: 'Мой код', text: 'Напиши программу. Результат появится в связанной консоли.', code: 'print("Привет!")' },
    console: { title: 'Вывод Python' },
    tests: { title: 'Проверка вывода', text: 'Вывод должен совпасть со строками условия.', code: 'print("Привет!")', items: ['Привет!'] },
    diagram: { title: 'Порядок действий', text: 'Учебная схема: переходи между шагами и объясняй действие.', items: ['Получить данные', 'Обработать данные', 'Показать результат'] },
    quiz: { title: 'Самопроверка', text: 'Что делает print()?', items: ['Выводит значение', 'Создаёт цикл'], values: [0] },
    chart: { title: 'Исследуй данные', text: 'Меняй значения и сравнивай столбцы.', items: ['Первая попытка','Вторая попытка','Третья попытка'], values: [3,5,8] },
    trace: { title: 'Переменные по шагам', text: 'Запусти код и исследуй настоящие состояния Python перед каждой строкой.', code: 'numbers = [3, 1, 2]\nfor i in range(len(numbers)):\n    for j in range(len(numbers) - 1 - i):\n        if numbers[j] > numbers[j + 1]:\n            numbers[j], numbers[j + 1] = numbers[j + 1], numbers[j]\nprint(numbers)' },
    miniapp: { title: 'Интерактивный счётчик', text: 'Это настоящая маленькая веб-программа. Измени её код или нажми кнопку.', markup: '<main><h2>Счётчик</h2><p id="count">0</p><button id="add">Добавить один</button></main>', style: 'body { font: 18px system-ui; padding: 20px; } button { padding: 12px; border-radius: 12px; }', code: 'let count = 0;\ndocument.querySelector("#add").addEventListener("click", () => {\n  document.querySelector("#count").textContent = String(++count);\n});' },
    interface: { title: 'Измени сам учебный экран', text: 'Измени настоящий экран CodePath через CSS: форму кнопок, размер и цвет заголовка, отступы карточек и расположение блоков. Для одной колонки сбрось grid-column карточек в auto. Условия проверки перечислены ниже.', code: '.screen-action { border-radius: 4px; }\n.screen-title { font-size: 18px; }\n.screen-block { padding: 16px; }\n.screen-block-grid { grid-template-columns: 1fr 1fr; }', items: ['.screen-action|border-radius|16px','.screen-title|font-size|24px','.screen-title|color|var(--accent)','.screen-block|padding|24px','.screen-block|grid-column|auto','.screen-block-grid|columns|1'] },
  };
  if (!defaults[type]) throw new Error('Неизвестный компонент');
  return block(id, type, defaults[type].title, defaults[type]);
};
export function exampleScreen() {
  const editor = newScreenBlock('editor', 'code');
  editor.text = 'Измени приветствие: программа должна вывести «Привет, мир!». Сначала попробуй запустить код, затем проверь его.';
  const tests = newScreenBlock('tests', 'check');
  tests.target = editor.id; tests.items = ['Привет, мир!']; tests.code = 'print("Привет, мир!")';
  const console = newScreenBlock('console', 'output'); console.target = editor.id;
  return { version: 1, title: 'Моя учебная мастерская', summary: 'Подготовленный пример без ИИ. Каждый блок можно изменить, переместить или заменить.', layout: 'lesson', blocks: [
    block('intro','text','От идеи к работающей программе',{ text: 'Сначала прочитай условие. Затем измени код, посмотри вывод и запусти независимую проверку. Схема, график и пошаговое выполнение помогают исследовать тему.' }),
    editor, console, tests, ...['diagram','quiz','chart','trace','miniapp','interface'].map(type => newScreenBlock(type, type)),
  ] };
}
