import { expect, test } from '@playwright/test';
import { seedSyntheticProfile, readRecords } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

test('clicking the subject card opens AI settings when the assistant is unavailable',async({page})=>{
 await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:false,session:null}}));
 await seedSyntheticProfile(page);await page.goto('/');
 const card=page.locator('.supplementary-choice-card').filter({has:page.getByRole('heading',{name:'Основы информатики',exact:true})}).first();
 await card.click({position:{x:24,y:24}});await expect(page.locator('#ai-settings')).toBeVisible();
});

test('explicit supplemental interests are peer home cards and historical records remain intact', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.evaluate(async () => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const profile = await loadProfile();
    profile!.learningPreferences!.interests.push({ kind: 'course', courseId: 'web-workshop' }, { kind: 'direction', directionId: 'computer-science' });
    await saveProfile(profile!);
  });
  await page.reload();
  const before = await readRecords(page);
  await page.goto('/#/');
  await expect(page.getByRole('article', { name: 'Направление Веб-практикум', exact: true })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Направление Основы информатики', exact: true })).toBeVisible();
  const groups = page.getByRole('region', { name: 'Языки по направлениям', exact: true });
  await expect(groups.getByText('Основы информатики', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Открыть.*Веб-практикум/ })).toHaveCount(0);
  await groups.getByRole('button', { name: 'Группа: Игры', exact: true }).click();
  const supplements = groups.getByRole('region', { name: 'Другие курсы', exact: true });
  await expect(supplements).toContainText('Игровая логика и механики');
  await expect(supplements.getByRole('button',{name:'Продолжить обучение',exact:true})).not.toHaveCount(0);
  await groups.getByRole('button', { name: 'Все группы', exact: true }).click();
  await groups.getByRole('button', { name: 'Группа: Веб-разработка', exact: true }).click();
  await expect(supplements.getByText('Веб-практикум',{exact:true})).toBeVisible();
  await expect(supplements.locator('article').filter({has:page.getByRole('heading',{name:'Веб-практикум',exact:true})}).getByRole('button',{name:'Продолжить обучение',exact:true})).toHaveCount(1);
  await page.goto('/#/learn');
  await expect(page.locator('.direction-grid, .catalog-practice')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Открыть.*Веб-практикум/ })).toHaveCount(0);
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  await page.locator('.preferences-step').filter({hasText:'Языки'}).click();
  await expect(page.getByRole('button',{name:'Убрать Основы информатики',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Убрать Веб-практикум',exact:true})).toBeVisible();
  const after = await readRecords(page);
  expect(after.drafts).toEqual(before.drafts); expect(after.profile.local.completed).toEqual(before.profile.local.completed);
  expect((await readStoredProfile(page)).learningPreferences).toEqual(before.profile.local.learningPreferences);
  expect(after.profile.local.selectedCourseId).toBe(before.profile.local.selectedCourseId);
});

test('a JavaScript interest does not promote the supplementary web course on home', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.evaluate(async () => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const profile = await loadProfile();
    profile!.learningPreferences!.interests = [{ kind: 'language', languageId: 'javascript' }];
    await saveProfile(profile!);
  });
  await page.goto('/#/'); await page.reload();
  await expect(page.getByRole('article', { name: 'Направление JavaScript', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Открыть.*Веб-практикум/ })).toHaveCount(0);
  const learning=page.getByRole('article',{name:'Направление JavaScript',exact:true});
  await expect(learning.getByRole('button',{name:'Продолжить обучение',exact:true})).toHaveCount(1);
  await expect(learning.getByRole('progressbar')).toHaveCount(0);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;profile.aiSetup={mode:'none'};await saveProfile(profile);
  });
  await page.reload();
  await expect(learning).not.toContainText('Веб-практикум');
  await learning.getByRole('button',{name:'Продолжить обучение',exact:true}).click();
  await expect(page.locator('#ai-settings')).toBeVisible();
  await page.goto('/#/');
  await expect(page.getByRole('heading',{name:'JavaScript',level:1,exact:true})).toBeVisible();
  await page.getByRole('button', { name: 'Группа: Веб-разработка', exact: true }).click();
  await expect(page.getByRole('region',{name:'Другие курсы',exact:true}).getByText('Веб-практикум',{exact:true})).toBeVisible();
});
