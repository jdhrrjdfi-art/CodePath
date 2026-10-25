import { expect, test } from '@playwright/test';
import { seedSyntheticProfile, readRecords } from './controls-helpers';

test('skipped language selection resumes as grouped settings without restarting onboarding', async ({page})=>{
  await page.route('**/api/**',route=>route.fulfill({json:{available:false,configured:false,session:null}}));
  await page.goto('/#/onboarding');
  await page.getByRole('button',{name:'Выберу позже',exact:true}).click();
  await page.goto('/#/progress');
  await expect(page.getByText('Выбери свою цель обучения в настройках',{exact:true})).toBeVisible();
  await expect(page.getByRole('combobox',{name:'Язык',exact:true})).toHaveCount(0);
  await page.getByRole('link',{name:'Выбрать цель обучения',exact:true}).click();
  await expect(page).toHaveURL(/settings\?section=learning/);
  const dialog=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button',{name:'Изменить предпочтения',exact:true}).click();
  await expect(dialog.locator('.language-group-card')).toHaveCount(7);
  await dialog.getByRole('button',{name:'Группа: ИИ и данные',exact:true}).click();
  await dialog.getByRole('checkbox',{name:/Python/}).check();
  await dialog.getByRole('button',{name:'Сохранить предпочтения',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/#\/progress$/);
  await expect(page.getByText('Выбери свою цель обучения в настройках',{exact:true})).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await page.getByRole('link',{name:'Выбрать цель обучения',exact:true}).click();
  await page.getByRole('button',{name:'Изменить предпочтения',exact:true}).click();
  await expect(page.locator('.preferences-sheet textarea')).toBeVisible();
});

test('home and My path group languages, match real courses and prefill AI without sending a request', async ({ page }) => {
  let modelRequests = 0;
  await page.route('**/api/**', route => {
    if (route.request().method() === 'POST') modelRequests++;
    return route.fulfill({ json: { available: false, configured: false, session: null } });
  });
  await seedSyntheticProfile(page);
  const before = await readRecords(page);
  await page.goto('/#/');
  const groups = page.getByRole('region', { name: 'Языки по направлениям', exact: true });
  await expect(groups.getByRole('button', { name: 'Группа: ИИ и данные', exact: true })).toBeVisible();
  await groups.getByRole('button', { name: 'Группа: ИИ и данные', exact: true }).click();
  const python = groups.getByRole('group', { name: 'Курс Python', exact: true });
  await expect(python.getByRole('link', { name: 'Открыть: Python', exact: true })).toHaveAttribute('href', '#/learn/courses/python-basics');
  await python.getByRole('link', { name: 'Составить программу с ИИ', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Что изучать', exact: true })).toHaveValue('language:python');
  await expect(page.getByRole('textbox', { name: 'Зачем тебе это? Необязательно', exact: true })).toHaveValue(/машинное обучение/);
  await page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true }).uncheck();
  await expect(page.getByRole('button', { name: 'Создать программу с ИИ', exact: true })).toBeDisabled();
  expect(modelRequests).toBe(0);
  await page.goto('/#/learn');
  await groups.screenshot({ path: 'test-results/language-groups-catalog.png', animations: 'disabled' });
  await groups.getByRole('button', { name: 'Группа: Игры', exact: true }).click();
  const cpp = groups.getByRole('group', { name: 'Курс C++', exact: true });
  await expect(cpp).toContainText('Выполнение и проверка практики этого языка пока не готовы');
  await expect(cpp.getByRole('link', { name: /Открыть:/ })).toHaveCount(0);
  await cpp.getByRole('link', { name: 'Составить программу с ИИ', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Что изучать', exact: true })).toHaveValue('language:cpp');
  await expect(page.getByRole('textbox', { name: 'Зачем тебе это? Необязательно', exact: true })).toHaveValue(/игры/);
  await page.goto('/#/learn');
  await groups.getByRole('button', { name: 'Группа: Веб-разработка', exact: true }).click();
  const javascript = groups.getByRole('group', { name: 'Курс JavaScript', exact: true });
  await expect(javascript.getByRole('link', { name: /Открыть:/ })).toHaveCount(0);
  await expect(groups.getByRole('complementary', { name: 'Дополнительные курсы', exact: true }).getByRole('link', { name: 'Открыть Веб-практикум', exact: true })).toHaveAttribute('href', '#/learn/courses/web-workshop');
  expect(await groups.getByRole('group', { name: /^Курс / }).count()).toBe(4);
  await groups.getByRole('button', { name: /Ещё языки/ }).click();
  expect(await groups.getByRole('group', { name: /^Курс / }).count()).toBe(8);
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  const after = await readRecords(page);
  expect(after.drafts).toEqual(before.drafts);
  expect(after.profile.local.learningPreferences).toEqual(before.profile.local.learningPreferences);
  expect(after.profile.local.completed).toEqual(before.profile.local.completed);
  expect(modelRequests).toBe(0);
});
