import { expect, test } from '@playwright/test';
import { openFirstPractice } from './learning-helpers';
import { configureWebCourse, readStoredProfile } from './onboarding-helpers';
import { readRecords } from './controls-helpers';
import { lessons } from '../src/content/web-course';
import { buildDocument } from '../src/runtime/document';
import { solutions } from './solutions';
import type { Page } from '@playwright/test';

async function replaceCode(page: Page, language: string, code: string) {
  const editor = page.getByRole('textbox', { name: 'Редактор ' + language });
  await editor.focus();
  await editor.press('ControlOrMeta+A');
  await page.keyboard.insertText(code);
}

test('learner edits Monaco, runs code, checks it and returns after reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await configureWebCourse(page);
  await page.getByRole('button', { name: 'Сделать первый шаг', exact: true }).click();
  await openFirstPractice(page);
  await expect(page.getByRole('heading', { name: 'Ваша первая веб-страница', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Ещё немного.*и получится/ })).toBeVisible();
  await replaceCode(page, 'html', solutions[0].html);
  await page.getByRole('button', { name: /^Запустить/ }).click();
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Привет, я разработчик' })).toBeVisible();
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.getByText('Получилось. Отличная работа!')).toBeVisible();
  await page.getByRole('button', { name: 'Следующее занятие' }).click();
  await expect(page.getByRole('heading', { name: 'Дайте идее форму', exact: true })).toBeVisible();
  await page.goBack();
  await page.reload();
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Привет, я разработчик' })).toBeVisible();
  await page.goto('/#/learn/courses/web-workshop');
  await expect(page.getByText('1 из 6 занятий завершено', {exact:true})).toBeVisible();
  expect((await readStoredProfile(page)).completed['hello-web']).toBeTruthy();
  expect(errors).toEqual([]);
});

test('all six lessons reject starters and pass real reference solutions', async ({ page }) => {
  await page.goto('/');
  for (const [index, lesson] of lessons.entries()) {
    for (const [label, files] of [['starter', lesson.starter], ['solution', solutions[index]]] as const) {
      const runId = lesson.id + '-' + label;
      const source = buildDocument(files, lesson.tests, runId, 'test-nonce');
      const results = await page.evaluate(({ source, runId }) => new Promise<{ passed: boolean; id: string }[]>((resolve, reject) => {
        const frame = document.createElement('iframe');
        frame.sandbox.add('allow-scripts');
        const timeout = setTimeout(() => reject(new Error('No runtime response: ' + runId)), 10000);
        function receive(event: MessageEvent) {
          if (event.source !== frame.contentWindow || event.data?.runId !== runId || event.data?.kind !== 'results') return;
          clearTimeout(timeout);
          window.removeEventListener('message', receive);
          frame.remove();
          resolve(event.data.results);
        }
        window.addEventListener('message', receive);
        frame.srcdoc = source;
        document.body.append(frame);
      }), { source, runId });
      expect(results.every((result) => result.passed), runId + ': ' + JSON.stringify(results)).toBe(label === 'solution');
    }
  }
});

test('sandbox blocks parent storage and fetch, reports actual runtime errors', async ({ page }) => {
  await page.goto('/#/playground/web');
  await expect(page.frameLocator('iframe').getByRole('heading')).toBeVisible();
  const securityCode = "try { parent.document.body.dataset.compromised = 'yes'; } catch { console.log('parent blocked'); } try { localStorage.setItem('probe', 'x'); } catch { console.log('storage blocked'); } fetch('https://example.com/probe').catch(() => console.log('fetch blocked'));";
  await page.getByRole('tab', { name: 'script.js' }).click();
  await replaceCode(page, 'javascript', securityCode);
  await page.getByRole('button', { name: /^Запустить/ }).click();
  await expect(page.getByText('parent blocked', { exact: true })).toBeVisible();
  await expect(page.getByText('storage blocked', { exact: true })).toBeVisible();
  await expect(page.getByText('fetch blocked', { exact: true })).toBeVisible();
  expect(await page.locator('body').getAttribute('data-compromised')).toBeNull();
  await replaceCode(page, 'javascript', "throw new Error('Проверка ошибки');");
  await page.getByRole('button', { name: /^Запустить/ }).click();
  await expect(page.getByText('Проверка ошибки', { exact: true })).toBeVisible();
  await replaceCode(page, 'javascript', 'unknownVariable + 1;');
  await page.getByRole('textbox', { name: 'Редактор javascript' }).press('ControlOrMeta+Enter');
  await expect(page.getByText('unknownVariable is not defined', { exact: true })).toBeVisible();
  await expect(page.getByText('Переменная не найдена. Проверьте её имя и объявите её до использования', { exact: true })).toBeVisible();
});

test('draft reset, gradual hints and file export are real actions', async ({ page }) => {
  await page.goto('/#/learn/hello-web');
  await openFirstPractice(page);
  await page.getByRole('button', { name: 'Нужна подсказка?' }).click();
  await expect(page.getByText('У элемента есть открывающий и закрывающий теги: <h1>Текст</h1>')).toBeVisible();
  await replaceCode(page, 'html', solutions[0].html);
  await expect.poll(async () => Object.values((await readRecords(page)).drafts)
    .some((draft: any) => JSON.stringify(draft).includes('Привет, я разработчик'))).toBe(true);
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать код', exact: true }).click();
  expect((await downloaded).suggestedFilename()).toBe('codepath-hello-web.json');
  await page.getByRole('button', { name: 'Вернуть исходный код', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Вернуть исходный код', exact: true }).click();
  await page.getByRole('button', { name: 'Вернуть заготовку', exact: true }).click();
  await page.getByRole('button', { name: /^Запустить/ }).click();
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Привет, мир.' })).toBeVisible();
});

test('unavailable storage is reported without blocking practice', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Storage denied', 'SecurityError'); } }); });
  await page.goto('/#/learn/hello-web');
  await openFirstPractice(page);
  await expect(page.getByRole('alert').filter({ hasText: 'Не удалось сохранить данные' })).toBeVisible();
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Привет, мир.' })).toBeVisible();
  await replaceCode(page, 'html', solutions[0].html);
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.getByText('Все проверки пройдены, но сохранить прогресс не удалось. Проверьте предупреждение о хранилище')).toBeVisible();
});

test('mobile layout, panel switching and persistent theme settings', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await configureWebCourse(page);
  await expect(page.getByRole('button', { name: 'Сделать первый шаг', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Включить светлую тему' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Сделать первый шаг', exact: true }).click();
  await openFirstPractice(page);
  await page.getByRole('button', { name: 'Задание', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Попробуем вместе' })).toBeVisible();
  await page.getByRole('button', { name: 'Результат', exact: true }).click();
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Привет, мир.' })).toBeVisible();
  await page.getByRole('button', { name: 'Код', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'index.html' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/mobile-editor.png', fullPage: true });
});
