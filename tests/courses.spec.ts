import { expect, test } from '@playwright/test';
import { openFirstPractice } from './learning-helpers';
import AxeBuilder from '@axe-core/playwright';
import { lessons } from '../src/content/web-course';
import { solutions } from './solutions';

test('catalog separates foundations, languages and available web practice on desktop and mobile', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');await page.evaluate(async()=>{const {loadProfile,createProfile,saveProfile}=await import('/src/storage/database.ts');const p=(await loadProfile())??createProfile();p.aiSetup={mode:'none'};await saveProfile(p);});await page.reload();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 960 });
    await page.goto('/#/learn');
    await expect(page.getByRole('heading', { name: 'С чего начнём?' })).toBeVisible();
    await expect(page.getByRole('region',{name:'Другие курсы',exact:true})).toContainText('Основы информатики');
    await page.getByRole('button',{name:'Группа: Игры',exact:true}).click();
    const planned=page.getByRole('group',{name:'Курс C++',exact:true});
    await expect(planned).toContainText('ИИ-программа по твоей цели');
    await expect(planned.getByRole('link',{name:/^Открыть:/})).toHaveCount(0);
    await page.getByRole('button',{name:'Все группы',exact:true}).click();
    await page.getByRole('button',{name:'Группа: Веб-разработка',exact:true}).click();
    for(const language of ['JavaScript','Python']) await expect(page.getByRole('heading',{name:language,exact:true})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
    await page.screenshot({ path: 'test-results/catalog-' + width + '.png', fullPage: true, animations: 'disabled' });
    await page.getByRole('region',{name:'Другие курсы',exact:true}).locator('article').filter({has:page.getByRole('heading',{name:'Веб-практикум',exact:true})}).getByRole('button',{name:'Продолжить обучение',exact:true}).click();
    await expect(page).toHaveURL(/#\/learn\/hello-web$/);
    await page.goto('/#/learn/courses/web-workshop');
    await expect(page).toHaveURL(/#\/learn\/courses\/web-workshop$/);
    await expect(page.getByRole('heading', { name: 'Веб-практикум', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Структура и форма' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Живой интерфейс' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Собственный проект' })).toBeVisible();
    await expect(page.locator('.chapter-row')).toHaveCount(6);
    await page.getByRole('button', { name: 'Сделать первый шаг', exact: true }).click();
    await expect(page).toHaveURL(/#\/learn\/hello-web$/);
  }
});

test('all legacy lesson URLs still open their actual editors and previews', async ({ page }) => {
  for (const lesson of lessons) {
    await page.goto('/#/learn/' + lesson.id);
    if (lesson.id === 'hello-web') await openFirstPractice(page);
    await expect(page.getByRole('heading', { name: lesson.title, exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Редактор ' + (lesson.topic === 'CSS' ? 'css' : lesson.topic === 'JavaScript' ? 'javascript' : 'html') })).toBeVisible();
    await expect(page.locator('iframe')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Проверить', exact: true })).toBeEnabled();
  }
});

test('v0.1 IndexedDB profile and drafts survive catalog selection and old deep links', async ({ page }) => {
  const legacy = {
    version: 1,
    completed: { 'hello-web': '2026-10-18T09:00:00Z', 'unknown-preserved': '2026-10-17T09:00:00Z' },
    attempts: [{ lessonId: 'hello-web', at: '2026-10-18T09:00:00Z', passed: true, failedTests: [] }],
    settings: { theme: 'dark', fontSize: 16, wordWrap: false },
  };
  await page.goto('/');
  await page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true }).waitFor();
  await page.evaluate(async ({ legacy, draft }) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('codepath-ai', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction(['profile', 'drafts'], 'readwrite');
        transaction.objectStore('profile').put(legacy, 'local');
        transaction.objectStore('drafts').put(draft, 'hello-web');
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error);
      };
    });
  }, { legacy, draft: solutions[0] });
  await page.reload();
  await page.goto('/#/learn/hello-web');
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Привет, я разработчик' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Знакомство с редактором' })).toHaveCount(0);
  await page.getByRole('button',{name:'Теория урока',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Теория урока',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Вернуться к практике',exact:true}).click();
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Привет, я разработчик' })).toBeVisible();
  await page.goto('/#/learn/courses/web-workshop');
  await expect(page.getByText('1 из 6 занятий завершено', { exact: true })).toBeVisible();
  await page.goto('/#/progress');
  await expect(page.getByRole('heading', { name: /^Твой прогресс/ })).toBeVisible();
  await page.goto('/#/learn/courses/cs-foundations');
  await expect(page.getByRole('heading', { name: 'Основы информатики', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name:'Продолжить обучение',exact:true })).toHaveCount(1);
  const restored = await page.evaluate(async () => new Promise<{ profile: typeof legacy & { selectedCourseId?: string }; version: number }>((resolve, reject) => {
    const request = indexedDB.open('codepath-ai', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('profile').objectStore('profile').get('local');
      read.onsuccess = () => { resolve({ profile: read.result, version: db.version }); db.close(); };
    };
  }));
  expect(restored.version).toBe(1);
  expect(restored.profile.completed).toEqual(legacy.completed);
  expect(restored.profile.attempts).toEqual(legacy.attempts);
  expect(restored.profile.settings).toEqual(legacy.settings);
  expect(restored.profile.selectedCourseId).toBe('cs-foundations');
});
