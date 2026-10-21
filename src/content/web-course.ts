import type { CodeFiles, Lesson } from '../domain/types';
import { WEB_COURSE_ID, WEB_MODULE_IDS } from './course-ids';

const profileCss = `* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: #f0f1eb;
  color: #26362b;
  font-family: system-ui, sans-serif;
  padding: 24px;
}
.profile {
  width: min(100%, 340px);
  padding: 36px;
  background: white;
  border-radius: 24px;
  box-shadow: 0 12px 40px #26362b0a;
}
.avatar {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  border-radius: 18px;
  background: #e7efda;
  font-size: 28px;
}
h1, h2 { font-size: 26px; letter-spacing: -1px; }
p { color: #737d70; line-height: 1.7; }
a { color: #48713c; text-underline-offset: 5px; }
`;

const counterFiles: CodeFiles = {
  html: `<main class="card">
  <span class="eyebrow">МАЛЕНЬКИЕ ПОБЕДЫ</span>
  <h1>Каждый клик — шаг вперёд.</h1>
  <p id="count">0</p>
  <button id="increment">Ещё один шаг ↗</button>
</main>`,
  css: `${profileCss}
.card { text-align: center; padding: 24px; }
.eyebrow { font-size: 10px; letter-spacing: 2px; color: #718466; }
#count { font-size: 72px; margin: 20px; color: #26362b; }
button { border: 0; background: #c5ed8b; color: #26362b; padding: 16px 24px; border-radius: 12px; font: inherit; cursor: pointer; }`,
  javascript: `let count = 0;
const button = document.querySelector('#increment');
const output = document.querySelector('#count');

button.addEventListener('click', () => {
  count = 1;
  output.textContent = count;
});`,
};

export const lessons: Lesson[] = [
  {
    id: 'hello-web', courseId: WEB_COURSE_ID, moduleId: WEB_MODULE_IDS.structure, executorId: 'browser-web', title: 'Ваша первая веб-страница', subtitle: 'Начните с маленького. Создайте что-то своё.',
    topic: 'HTML', duration: 12, taskType: 'complete-code',
    intro: 'У каждой страницы есть история. Расскажите свою: превратите заготовку в небольшую карточку разработчика.',
    theory: 'HTML описывает смысл содержимого. <h1> — главный заголовок страницы, <p> — абзац, а <a> связывает разделы. Браузер превращает эту разметку в настоящую страницу.',
    objectives: ['Замените заголовок на h1 с текстом «Привет, я разработчик».', 'Добавьте в .bio абзац о себе: не меньше 10 символов.', 'Укажите у ссылки текст «Мои проекты» и href="#projects".'],
    hints: ['У элемента есть открывающий и закрывающий теги: <h1>Текст</h1>.', 'Оставьте class="bio" у абзаца и впишите текст между тегами.', 'Атрибут href записывается внутри открывающего тега ссылки.'],
    starter: {
      html: `<main class="profile">
  <div class="avatar">✳</div>
  <h2>Привет, мир.</h2>
  <p class="bio"></p>
  <a>Мои проекты</a>
</main>`,
      css: profileCss, javascript: '',
    },
    tests: [
      { id: 'heading', label: 'Главный заголовок', selector: 'h1', kind: 'text', expected: '^Привет, я разработчик$', feedback: 'Используйте h1 и текст «Привет, я разработчик».' },
      { id: 'bio', label: 'Немного о себе', selector: 'p.bio', kind: 'text', expected: '^.{10,}$', feedback: 'Добавьте в p.bio хотя бы 10 символов о себе.' },
      { id: 'link', label: 'Ссылка на проекты', selector: 'a', kind: 'attribute', property: 'href', expected: '#projects', feedback: 'Добавьте ссылке атрибут href="#projects".' },
      { id: 'link-text', label: 'Понятная подпись ссылки', selector: 'a', kind: 'text', expected: '^Мои проекты$', feedback: 'Текст ссылки должен быть «Мои проекты».' },
    ],
  },
  {
    id: 'make-space', courseId: WEB_COURSE_ID, moduleId: WEB_MODULE_IDS.structure, executorId: 'browser-web', title: 'Дайте идее форму', subtitle: 'Превратите разметку в аккуратный интерфейс.',
    topic: 'CSS', duration: 15, taskType: 'write-code',
    intro: 'Элементы уже на месте. Теперь разместите их рядом и добавьте карточке воздуха с помощью Flexbox.',
    theory: 'display: flex выстраивает дочерние элементы в ряд. gap задаёт расстояние между ними, padding — пространство внутри, а border-radius скругляет углы.',
    objectives: ['Задайте .profile display: flex и gap: 24px.', 'Добавьте .profile padding: 32px и border-radius: 24px.', 'Выровняйте элементы .profile по центру поперечной оси через align-items.'],
    hints: ['Все нужные свойства запишите внутри .profile { ... }.', 'Используйте gap: 24px; и padding: 32px; — это разные виды отступов.', 'Поперечную ось выравнивает align-items: center.'],
    starter: {
      html: `<main class="profile">
  <div class="avatar">✳</div>
  <div><h1>Привет, я разработчик</h1><p>Создаю своё будущее, строка за строкой.</p></div>
</main>`,
      css: `${profileCss}
.profile { width: min(100%, 520px); }
.avatar { flex-shrink: 0; }
h1 { font-size: 22px; }

.profile {

}`, javascript: '',
    },
    tests: [
      { id: 'flex', label: 'Flex-контейнер', selector: '.profile', kind: 'style', property: 'display', expected: 'flex', feedback: 'Добавьте display: flex к .profile.' },
      { id: 'gap', label: 'Расстояние между элементами', selector: '.profile', kind: 'style', property: 'gap', expected: '24px', feedback: 'Установите gap: 24px.' },
      { id: 'padding', label: 'Внутренние отступы', selector: '.profile', kind: 'style', property: 'padding', expected: '32px', feedback: 'Установите padding: 32px.' },
      { id: 'radius', label: 'Мягкие углы', selector: '.profile', kind: 'style', property: 'border-radius', expected: '24px', feedback: 'Установите border-radius: 24px.' },
      { id: 'alignment', label: 'Выравнивание по центру', selector: '.profile', kind: 'style', property: 'align-items', expected: 'center', feedback: 'Добавьте align-items: center.' },
    ],
  },
  {
    id: 'first-interaction', courseId: WEB_COURSE_ID, moduleId: WEB_MODULE_IDS.interaction, executorId: 'browser-web', title: 'Оживите кнопку', subtitle: 'Найдите ошибку и добавьте немного магии.',
    topic: 'JavaScript', duration: 12, taskType: 'debug-code',
    intro: 'Кнопка реагирует на нажатие, но счётчик застрял на единице. Найдите ошибку, чтобы каждый клик увеличивал число на один.',
    theory: 'Событие click запускает функцию при нажатии. Переменная хранит текущее число, а textContent обновляет текст на странице. count = 1 присваивает число, count += 1 увеличивает текущее значение.',
    objectives: ['При открытии счётчик должен показывать 0.', 'Каждое нажатие #increment увеличивает значение #count на 1.', 'После четырёх нажатий счётчик показывает 4.'],
    hints: ['Сейчас обработчик каждый раз присваивает count одно и то же значение.', 'Вам нужно увеличить предыдущее значение, а не заменить его единицей.', 'Используйте count += 1 или count = count + 1.'],
    starter: counterFiles,
    tests: [
      { id: 'initial', label: 'Начальное значение — 0', selector: '#count', kind: 'text', expected: '^0$', feedback: 'До кликов #count должен содержать 0.' },
      { id: 'first', label: 'Первое нажатие — 1', selector: '#count', kind: 'text', expected: '^1$', actions: [{ kind: 'click', selector: '#increment' }], feedback: 'Обработчик должен обновить #count после клика.' },
      { id: 'repeat', label: 'Четыре нажатия — 4', selector: '#count', kind: 'text', expected: '^4$', actions: [{ kind: 'click', selector: '#increment', times: 3 }], feedback: 'Увеличивайте count на 1 при каждом клике. Проверки нажимают кнопку последовательно: 1 + 3 раза.' },
    ],
  },
  {
    id: 'say-hello', courseId: WEB_COURSE_ID, moduleId: WEB_MODULE_IDS.interaction, executorId: 'browser-web', title: 'Знакомство с пользователем', subtitle: 'Научите страницу отвечать на ввод.',
    topic: 'JavaScript', duration: 15, taskType: 'write-code',
    intro: 'Создайте персональное приветствие. Пользователь вводит имя и нажимает кнопку — страница обращается к нему по имени.',
    theory: 'Свойство value хранит введённый текст. Метод trim() убирает пробелы по краям. Условие if помогает выбрать сообщение, а textContent безопасно выводит пользовательский текст.',
    objectives: ['Обработайте нажатие на #greet.', 'Для имени «Аня» выведите «Привет, Аня!» в #greeting.', 'Убирайте пробелы по краям имени. Для пустого имени выводите «Как вас зовут?».'],
    hints: ['Получите input через document.querySelector и прочитайте его value.', 'Внутри обработчика используйте input.value.trim().', 'Если имя пустое, выведите вопрос. Иначе соберите приветствие с помощью шаблонной строки.'],
    starter: {
      html: `<main class="profile">
  <div class="avatar">✳</div>
  <h1>Давайте знакомиться.</h1>
  <label for="name">Ваше имя</label>
  <input id="name" placeholder="Например, Аня" />
  <button id="greet">Поздороваться ↗</button>
  <p id="greeting" aria-live="polite">Здесь появится приветствие.</p>
</main>`,
      css: `${counterFiles.css}
input { display: block; width: 100%; padding: 12px; border: 1px solid #d9dfd4; border-radius: 8px; margin: 10px 0 16px; font: inherit; }
label { font-size: 13px; }`,
      javascript: `const input = document.querySelector('#name');
const button = document.querySelector('#greet');
const greeting = document.querySelector('#greeting');

button.addEventListener('click', () => {

});`,
    },
    tests: [
      { id: 'named', label: 'Приветствие по имени', selector: '#greeting', kind: 'text', expected: '^Привет, Аня!$', actions: [{ kind: 'input', selector: '#name', value: 'Аня' }, { kind: 'click', selector: '#greet' }], feedback: 'Для имени Аня ожидается «Привет, Аня!».' },
      { id: 'trimmed', label: 'Лишние пробелы убраны', selector: '#greeting', kind: 'text', expected: '^Привет, Макс!$', actions: [{ kind: 'input', selector: '#name', value: '  Макс  ' }, { kind: 'click', selector: '#greet' }], feedback: 'Уберите пробелы по краям с помощью trim().' },
      { id: 'empty', label: 'Пустое имя обработано', selector: '#greeting', kind: 'text', expected: '^Как вас зовут\\?$', actions: [{ kind: 'input', selector: '#name', value: '   ' }, { kind: 'click', selector: '#greet' }], feedback: 'При пустом имени выведите «Как вас зовут?».' },
    ],
  },
  {
    id: 'safe-notes', courseId: WEB_COURSE_ID, moduleId: WEB_MODULE_IDS.interaction, executorId: 'browser-web', title: 'Текст должен оставаться текстом', subtitle: 'Улучшите решение и узнайте о безопасном DOM.',
    topic: 'JavaScript', duration: 10, taskType: 'improve-code',
    intro: 'Заметки с угловыми скобками неожиданно превращаются в HTML. Исправьте вывод так, чтобы браузер показывал ровно то, что ввёл пользователь.',
    theory: 'innerHTML интерпретирует строку как разметку. textContent вставляет обычный текст. Используйте textContent, когда выводите текст пользователя: это и предсказуемее, и безопаснее.',
    objectives: ['Сохраните возможность добавлять заметку по кнопке #save.', 'Показывайте введённый текст в #note без превращения в разметку.', 'Строка <b>идея</b> должна остаться текстом, без элемента b.'],
    hints: ['Посмотрите, какое свойство используется для вывода заметки.', 'Замените свойство, которое разбирает HTML, на свойство для простого текста.'],
    starter: {
      html: `<main class="profile"><h1>Место для идеи.</h1><label for="idea">Ваша заметка</label><input id="idea" value="Сделать что-то классное" /><button id="save">Сохранить заметку</button><p id="note"></p></main>`,
      css: `${counterFiles.css}
input { display: block; width: 100%; padding: 12px; border: 1px solid #d9dfd4; border-radius: 8px; margin: 12px 0; font: inherit; }`,
      javascript: `document.querySelector('#save').addEventListener('click', () => {
  const text = document.querySelector('#idea').value;
  document.querySelector('#note').innerHTML = text;
});`,
    },
    tests: [
      { id: 'plain', label: 'Обычная заметка', selector: '#note', kind: 'text', expected: '^Моя идея$', actions: [{ kind: 'input', selector: '#idea', value: 'Моя идея' }, { kind: 'click', selector: '#save' }], feedback: 'При нажатии выведите содержимое #idea в #note.' },
      { id: 'literal', label: 'Разметка остаётся текстом', selector: '#note', kind: 'text', expected: '^<b>идея</b>$', actions: [{ kind: 'input', selector: '#idea', value: '<b>идея</b>' }, { kind: 'click', selector: '#save' }], feedback: 'Используйте textContent вместо innerHTML.' },
      { id: 'no-markup', label: 'Вложенных тегов нет', selector: '#note b', kind: 'count', expected: '0', feedback: 'В заметке не должен появиться HTML-элемент b.' },
    ],
  },
  {
    id: 'little-project', courseId: WEB_COURSE_ID, moduleId: WEB_MODULE_IDS.project, executorId: 'browser-web', title: 'Ваш маленький переключатель', subtitle: 'Объедините HTML, CSS и JavaScript в проекте.',
    topic: 'JavaScript', duration: 20, taskType: 'mini-project',
    intro: 'Финальный штрих: сделайте переключатель дневной и ночной темы. Соберите разметку, стиль и поведение самостоятельно.',
    theory: 'Один обработчик может менять атрибуты и текст. Храните состояние в переменной или проверяйте data-theme. Повторный клик должен вернуть исходное состояние.',
    objectives: ['Создайте кнопку с id="toggle" и текстом «Включить ночь».', 'По нажатию задайте body data-theme="dark" и измените текст на «Включить день».', 'Повторное нажатие задаёт data-theme="light" и возвращает «Включить ночь».', 'Оформите обе темы на свой вкус с помощью CSS.'],
    hints: ['Сначала добавьте <button id="toggle">Включить ночь</button>.', 'В обработчике переключайте document.body.dataset.theme между dark и light.', 'Вы можете оформить ночную тему селектором body[data-theme="dark"].'],
    starter: {
      html: `<main class="profile">
  <div class="avatar">◐</div>
  <h1>У каждой идеи две стороны.</h1>
  <p>День для вдохновения. Ночь для кода.</p>

</main>`,
      css: `${counterFiles.css}
body { transition: background 0.3s, color 0.3s; }
body[data-theme="dark"] { background: #1e2821; color: #edf3e7; }
body[data-theme="dark"] .profile { background: #2c3a2e; }
body[data-theme="dark"] h1 { color: #edf3e7; }`, javascript: '',
    },
    tests: [
      { id: 'button', label: 'Переключатель создан', selector: '#toggle', kind: 'text', expected: '^Включить ночь$', feedback: 'Добавьте кнопку #toggle с текстом «Включить ночь».' },
      { id: 'dark', label: 'Ночная тема включается', selector: 'body', kind: 'attribute', property: 'data-theme', expected: 'dark', actions: [{ kind: 'click', selector: '#toggle' }], feedback: 'Первый клик должен установить body.dataset.theme = "dark".' },
      { id: 'dark-label', label: 'Подпись ночного режима', selector: '#toggle', kind: 'text', expected: '^Включить день$', feedback: 'В ночном режиме кнопка должна предлагать включить день.' },
      { id: 'light', label: 'Дневная тема возвращается', selector: 'body', kind: 'attribute', property: 'data-theme', expected: 'light', actions: [{ kind: 'click', selector: '#toggle' }], feedback: 'Второй клик должен установить body.dataset.theme = "light".' },
      { id: 'light-label', label: 'Исходная подпись возвращается', selector: '#toggle', kind: 'text', expected: '^Включить ночь$', feedback: 'После второго клика верните подпись «Включить ночь».' },
    ],
  },
];

export const playgroundStarter: CodeFiles = {
  html: `<main class="profile">
  <div class="avatar">✳</div>
  <h1>Здесь начинается ваша идея.</h1>
  <p>Меняйте код. Пробуйте новое. Ошибаться можно.</p>
  <button id="hello">Попробовать ↗</button>
  <p id="message"></p>
</main>`,
  css: counterFiles.css,
  javascript: `document.querySelector('#hello').addEventListener('click', () => {
  document.querySelector('#message').textContent = 'У вас всё получится.';
  console.log('Первый шаг сделан!');
});`,
};
