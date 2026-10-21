import { lessons } from '../src/content/web-course';
import type { CodeFiles } from '../src/domain/types';
export const solutions: CodeFiles[] = [
  { ...lessons[0].starter, html: '<main class="profile"><h1>Привет, я разработчик</h1><p class="bio">Я создаю свои первые проекты.</p><a href="#projects">Мои проекты</a></main>' },
  { ...lessons[1].starter, css: lessons[1].starter.css + '\n.profile { display: flex; gap: 24px; padding: 32px; border-radius: 24px; align-items: center; }' },
  { ...lessons[2].starter, javascript: lessons[2].starter.javascript.replace('count = 1;', 'count += 1;') },
  { ...lessons[3].starter, javascript: "document.querySelector('#greet').addEventListener('click', () => { const name = document.querySelector('#name').value.trim(); document.querySelector('#greeting').textContent = name ? 'Привет, ' + name + '!' : 'Как вас зовут?'; });" },
  { ...lessons[4].starter, javascript: lessons[4].starter.javascript.replace('.innerHTML', '.textContent') },
  { ...lessons[5].starter, html: lessons[5].starter.html + '<button id="toggle">Включить ночь</button>', javascript: "document.querySelector('#toggle').addEventListener('click', () => { const dark = document.body.dataset.theme !== 'dark'; document.body.dataset.theme = dark ? 'dark' : 'light'; document.querySelector('#toggle').textContent = dark ? 'Включить день' : 'Включить ночь'; });" },
];
