import { test, expect } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test('playground custom language is saved, searchable, and opens as an honest source draft', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.goto('/#/playground');
  await page.getByRole('heading', { name: 'Свой язык программирования' }).scrollIntoViewIfNeeded();
  await page.getByLabel('Название', { exact: true }).fill('Zig');
  await page.getByRole('button', { name: 'Добавить', exact: true }).click();

  await expect(page.getByRole('link', { name: /Zig/ })).toBeVisible();
  const saved = await page.evaluate(async () => {
    const { loadProfile } = await import('/src/storage/database.ts');
    return (await loadProfile())?.learningPreferences?.interests;
  });
  expect(saved).toContainEqual(expect.objectContaining({ kind: 'custom', subjectKind: 'language', title: 'Zig' }));

  await page.getByRole('link', { name: /Zig/ }).click();
  await expect(page.getByRole('heading', { name: 'Zig' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Редактор черновика' })).toBeVisible();
  await expect(page.getByText(/среда выполнения пока недоступна/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Запустить' })).toBeDisabled();
});
