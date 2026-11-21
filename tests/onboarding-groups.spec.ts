import { expect, test } from '@playwright/test';
import { seedSyntheticProfile, readRecords } from './controls-helpers';
import { mockAiSetup, readStoredProfile } from './onboarding-helpers';

test('touch onboarding uses the shared groups, keeps cross-group choices and custom interests without losing old work', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await mockAiSetup(page);
  try {
    await seedSyntheticProfile(page);
    const before = await readRecords(page);
    await page.evaluate(async () => {
      const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
      const profile = await loadProfile();
      await saveProfile({ ...profile!, learningPreferences: { version: 1, interests: [], dailyGoal: null, onboarding: null } });
    });
    await page.goto('/#/onboarding'); await page.reload();
    await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Этапы настройки', exact: true }).getByRole('listitem')).toHaveCount(4);
    await expect(page.getByRole('button', { name: 'Продолжить', exact: true })).toBeDisabled();
    await expect(page.getByRole('checkbox', { name: 'Python', exact: true })).toHaveCount(0);
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.locator('.setup-surface .language-group-grid').first().screenshot({ path: 'test-results/onboarding-groups-' + width + '.png', animations: 'disabled' });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Группа: ИИ и данные', exact: true }).tap();
    await expect(page.getByRole('checkbox', { name: 'Python', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Продолжить', exact: true }).tap();
    await expect(page.getByRole('heading', { name: 'Какие языки изучать?', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Продолжить', exact: true })).toBeDisabled();
    await page.getByRole('checkbox', { name: 'Python', exact: true }).tap();
    await page.getByRole('button', { name: 'К группам', exact: true }).tap();
    await page.getByRole('button', { name: 'Группа: Веб-разработка', exact: true }).tap();
    await page.getByRole('button', { name: 'Продолжить', exact: true }).tap();
    await expect(page.getByRole('checkbox', { name: 'Python', exact: true })).toBeChecked();
    await page.getByRole('checkbox', { name: 'JavaScript', exact: true }).tap();
    await page.getByRole('checkbox', { name: 'Python', exact: true }).tap();
    await expect(page.getByRole('button', { name: 'Убрать Python', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'К группам', exact: true }).tap();
    await page.getByRole('button', { name: 'Группа: Игры', exact: true }).tap();
    await page.getByRole('button', { name: 'Продолжить', exact: true }).tap();
    await page.getByRole('checkbox', { name: 'C++', exact: true }).tap();
    await page.getByRole('textbox', { name: 'Название', exact: true }).fill('Zig');
    await page.getByRole('button', { name: 'Добавить', exact: true }).tap();
    await expect(page.getByRole('checkbox', { name: 'Zig', exact: true })).toBeChecked();
    await page.getByRole('button', { name: 'Продолжить', exact: true }).tap();
    await expect(page.getByRole('heading', { name: 'Сколько времени тебе удобно уделять?', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'К языкам', exact: true }).tap();
    await expect(page.getByRole('button', { name: 'Убрать JavaScript', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Убрать C++', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Убрать C++', exact: true })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Zig', exact: true })).toBeChecked();
    await expect(page.getByRole('heading', { name: 'Какие языки изучать?', exact: true })).toBeVisible();
    expect((await readStoredProfile(page)).onboardingDraft?.groupId).toBe('games');
    await page.getByRole('button', { name: 'К группам', exact: true }).tap();
    await page.getByRole('button', { name: 'Все языки', exact: true }).tap();
    await page.getByRole('button', { name: 'Продолжить', exact: true }).tap();
    await expect(page.getByRole('group', { name: 'Языки программирования', exact: true }).getByRole('checkbox')).toHaveCount(4);
    while (await page.getByRole('button', { name: /Ещё языки/ }).count()) await page.getByRole('button', { name: /Ещё языки/ }).tap();
    await expect(page.getByRole('group', { name: 'Языки программирования', exact: true }).getByRole('checkbox')).toHaveCount(20);
    await expect(page.getByRole('checkbox', { name: 'JavaScript', exact: true })).toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'Python', exact: true })).not.toBeChecked();
    await page.getByRole('button', { name: 'Продолжить', exact: true }).tap();
    await page.getByRole('button', { name: 'Продолжить', exact: true }).tap();
    await page.getByRole('radio', { name: /Пока без ИИ/ }).check();
    await page.getByRole('button', { name: 'Продолжить без ИИ', exact: true }).tap();
    await page.getByRole('button', { name: 'Завершить настройку', exact: true }).tap();
    const profile = await readStoredProfile(page);
    expect(profile.learningPreferences?.interests).toEqual(expect.arrayContaining([{ kind: 'language', languageId: 'javascript' }, { kind: 'language', languageId: 'cpp' }, expect.objectContaining({ kind: 'custom', title: 'Zig' })]));
    expect(profile.learningPreferences?.interests).toHaveLength(3);
    const after = await readRecords(page);
    expect(after.drafts).toEqual(before.drafts); expect(after.profile.local.completed).toEqual(before.profile.local.completed);
  } finally { await context.close(); }
});

test('grouped first launch still offers an explicit skip with no automatically selected language', async ({ page }) => {
  await page.goto('/#/');
  await page.getByRole('button', { name: 'Группа: Игры', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Продолжить', exact: true })).toBeEnabled();
  expect((await readStoredProfile(page)).onboardingDraft?.interests).toEqual([]);
  await page.getByRole('button', { name: 'Выберу позже', exact: true }).click();
  expect((await readStoredProfile(page)).learningPreferences?.interests).toEqual([]);
});
