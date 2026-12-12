import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockAiSetup, readStoredProfile } from './onboarding-helpers';
import { solutions } from './solutions';
import type { Profile } from '../src/domain/types';

async function allLanguages(page: Page) {
  await page.getByRole('button', {name:'Продолжить',exact:true}).click();
  await expandLanguages(page);
}
async function expandLanguages(page: Page) {
  while(await page.getByRole('button',{name:/Ещё языки/}).count()) await page.getByRole('button',{name:/Ещё языки/}).click();
}
async function finishSetup(page: Page) {
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  const server=page.getByRole('radio',{name:/На сервере/});
  if(await server.count())await server.click();
  await page.getByRole('button',{name:'Подключить',exact:true}).click();
  await expect(page.getByRole('button',{name:'Подключено',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Завершить настройку',exact:true}).click();
}
test.beforeEach(async ({page}) => mockAiSetup(page));

test('first screen has no defaults; multiple interests persist and Python selects its program', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button',{name:'Начать настройку',exact:true}).click();
  await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
  await expect(page.locator('.language-group-card[aria-pressed="true"]')).toHaveCount(0);
  await allLanguages(page);
  await expect(page.locator('.interest-option[aria-pressed="true"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Продолжить', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Python', exact: true }).click();
  await expandLanguages(page);
  await page.getByRole('button', { name: 'TypeScript', exact: true }).click();
  await page.getByRole('textbox',{name:'Название',exact:true}).fill('Основы информатики');
  await page.getByRole('button',{name:'Добавить',exact:true}).click();
  await page.getByRole('radio', { name: 'Уже знаком с основами', exact: true }).click();
  await finishSetup(page);
  await expect(page.locator('main[data-page="home"]')).toBeVisible();
  await expect.poll(async () => (await readStoredProfile(page)).learningPreferences?.interests.length).toBe(3);
  await page.reload();
  const stored = await readStoredProfile(page);
  expect(stored.learningPreferences?.interests).toEqual([
    { kind: 'language', languageId: 'typescript' }, { kind: 'language', languageId: 'python' }, expect.objectContaining({ kind: 'custom', title: 'Основы информатики' }),
  ]);
  expect(stored.learningPreferences?.experience).toBe('familiar');
  expect(stored.learningPreferences?.dailyGoal).toBeNull();
  expect(stored.selectedCourseId).toBe('python-basics');
  expect(stored.completed).toEqual({});
  expect(stored.attempts).toEqual([]);
  await page.goto('/#/progress');
  await expect(page.getByRole('heading',{name:'Твоя статистика',exact:true})).toBeVisible();
  await expect(page.getByRole('group',{name:'Период статистики'})).toBeVisible();
});

test('onboarding cannot finish without AI and settings can add or remove interests without deleting history', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button',{name:'Начать настройку',exact:true}).click();
  await allLanguages(page);
  await page.getByRole('button', { name: 'Python', exact: true }).click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByRole('button',{name:'Завершить настройку',exact:true})).toBeDisabled();
  await expect(page.getByRole('status')).toContainText('Подключи ИИ, чтобы завершить настройку');
  await page.getByRole('radio',{name:/Через API|На сервере/}).first().click();
  await page.getByRole('button',{name:'Подключить',exact:true}).click();
  await expect(page.getByRole('button',{name:'Подключено',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Завершить настройку',exact:true}).click();
  await page.goto('/');
  await page.getByRole('button', { name: 'Изменить выбор', exact: true }).click();
  const dialog=page.getByRole('dialog',{name:'Изменить предпочтения'});
  await expandLanguages(page);
  await dialog.getByRole('button',{name:'JavaScript',exact:true}).click();
  await dialog.getByRole('button',{name:'Сохранить',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect.poll(async () => (await readStoredProfile(page)).learningPreferences?.interests.map(item=>item.kind==='language'?item.languageId:'')).toEqual(['javascript','python']);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=(await loadProfile())!;
    profile.completed={...profile.completed,'python-first-program':'2026-12-12T00:00:00Z'};
    profile.languageLearning={...profile.languageLearning,python:{version:1,path:{skillIds:['python.print'],currentSkillId:'python.print'},goal:{kind:'projects',description:'Synthetic goal'},activityGoals:[]}};
    await saveProfile(profile);
  });
  await page.reload();
  await expect.poll(async()=>(await readStoredProfile(page)).languageLearning?.python?.goal?.description).toBe('Synthetic goal');
  await page.getByRole('button', { name: 'Изменить выбор', exact: true }).click();
  const edit=page.getByRole('dialog',{name:'Изменить предпочтения'});
  await edit.getByRole('button',{name:'Python',exact:true}).click();
  await edit.getByRole('button',{name:'Сохранить',exact:true}).click();
  await expect.poll(async () => (await readStoredProfile(page)).learningPreferences?.interests.map(item=>item.kind==='language'?item.languageId:'')).toEqual(['javascript']);
  const afterRemoval=await readStoredProfile(page);
  expect(afterRemoval.languageLearning?.python?.goal?.description).toBe('Synthetic goal');
  expect(afterRemoval.completed['python-first-program']).toBe('2026-12-12T00:00:00Z');
});

test('legacy v0.2.1 data survives preference changes, planned courses and clearing the active course', async ({ page }) => {
  const at = '2026-10-18T18:00:00.000Z';
  const legacy: Profile = {
    version: 1, selectedCourseId: 'web-workshop',
    completed: { 'hello-web': at, unknown: at },
    attempts: [{ lessonId: 'hello-web', courseId: 'web-workshop', at, passed: true, failedTests: [] }],
    lessonLearning: { 'hello-web': { contentVersion: 1, completedStepIds: ['page', 'tags', 'attributes', 'files'], currentStepId: 'files', phase: 'understanding', lastAnswer: 'heading', understandingPassedAt: at, editorGuide: { status: 'completed', at } } },
    settings: { theme: 'light', fontSize: 18, wordWrap: false },
  };
  await page.goto('/');
  await expect(page.getByRole('button',{name:'Начать настройку',exact:true})).toBeVisible();
  await page.evaluate(async ({ legacy, draft }) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('codepath-ai', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(['profile', 'drafts'], 'readwrite');
      transaction.objectStore('profile').put(legacy, 'local');
      transaction.objectStore('drafts').put(draft, 'hello-web');
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { reject(transaction.error); db.close(); };
    };
  }), { legacy, draft: solutions[0] });
  await page.reload();
  await expect(page.locator('main[data-page="home"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toHaveCount(0);
  await page.goto('/');
  await page.getByRole('button', { name: 'Изменить выбор', exact: true }).click();
  const dialog=page.getByRole('dialog',{name:'Изменить предпочтения'});
  await expandLanguages(page);
  await dialog.getByRole('button', { name: 'Python', exact: true }).click();
  await dialog.getByRole('button', { name: 'C++', exact: true }).click();
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect.poll(async () => (await readStoredProfile(page)).learningPreferences?.interests.length).toBe(2);
  await expect.poll(async () => (await readStoredProfile(page)).selectedCourseId).toBe('python-basics');
  await page.reload();
  const stored = await readStoredProfile(page);
  expect(stored.completed).toEqual(legacy.completed);
  expect(stored.attempts).toEqual(legacy.attempts);
  expect(stored.lessonLearning).toEqual(legacy.lessonLearning);
  expect(stored.settings).toMatchObject(legacy.settings);
  expect(stored.learningPreferences?.interests).toHaveLength(2);
  await page.goto('/#/learn/hello-web/practice');
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Привет, я разработчик', exact: true })).toBeVisible();
  expect((await readStoredProfile(page)).learningPreferences?.interests).toEqual(stored.learningPreferences?.interests);
});

test('storage failure is honest and onboarding remains usable in memory', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Storage denied', 'SecurityError'); } }); });
  await page.goto('/');
  await page.getByRole('button',{name:'Начать настройку',exact:true}).click();
  await allLanguages(page);
  await page.getByRole('button', { name: 'Python', exact: true }).click();
  await finishSetup(page);
  await expect(page.locator('main[data-page="home"]')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Не удалось сохранить данные' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button',{name:'Начать настройку',exact:true})).toBeVisible();
});

test('onboarding, empty home and preferences are responsive and accessible in both themes', async ({ page }) => {
  test.setTimeout(150000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const widths=[320,390,768,1024,1440];
  const audit=async(label:string)=>{
    for(const width of widths){
      await page.setViewportSize({width,height:960});
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      if(width===320||width===1440){
        const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
        expect(result.violations.map(({id,nodes})=>({id,targets:nodes.map(node=>node.target)}))).toEqual([]);
        await page.screenshot({path:`test-results/onboarding-${label}-${width}.png`,fullPage:true});
      }
    }
  };
  await page.goto('/');
  await expect(page.getByRole('button',{name:'Начать настройку',exact:true})).toBeVisible();
  await audit('welcome-dark');
  await page.getByRole('button',{name:'Начать настройку',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Что хочешь освоить?',exact:true})).toBeVisible();
  await audit('groups-dark');
  await page.getByRole('button',{name:'Включить светлую тему',exact:true}).click();
  await audit('groups-light');
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Какие языки изучать?',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Python',exact:true}).click();
  await audit('interests-light');
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await expect(page.getByRole('button',{name:'Завершить настройку',exact:true})).toBeDisabled();
  await expect(page.getByRole('status')).toContainText('Подключи ИИ, чтобы завершить настройку');
  await audit('ai-required-light');
  await page.getByRole('radio',{name:/На сервере|Через API/}).first().click();
  await page.getByRole('button',{name:'Подключить',exact:true}).click();
  await expect(page.getByRole('button',{name:'Подключено',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Завершить настройку',exact:true}).click();
  await page.goto('/');
  await page.getByRole('button',{name:'Изменить выбор',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Изменить предпочтения'})).toBeVisible();
  await audit('preferences-light');
});
