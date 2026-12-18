import { test, expect } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';
import { selectDesignOption } from './select-helpers';

test('changing the editor font in an older tab keeps the variant and its checked source in the practice tab', async ({ page: settings, context, baseURL }) => {
  test.setTimeout(90000);
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/accounts/')) return route.fulfill({ json: { configured: false } });
    if (url.pathname === '/api/tutor/status') return route.fulfill({ json: { available: true, session: 'synthetic-practice', providerKind: 'local' } });
    if (url.pathname.startsWith('/api/tutor') && route.request().method() !== 'GET') return route.abort();
    return route.continue();
  });
  await seedSyntheticProfile(settings);
  await settings.goto('/#/playground/python');
  await settings.getByRole('button', { name: 'Шрифт и вид · настройки редактора', exact: true }).click();
  await expect(settings.getByRole('combobox', { name: 'Размер шрифта редактора', exact: true })).toBeVisible();
  expect((await readStoredProfile(settings)).exerciseVariants).toBeUndefined();

  const practice = await context.newPage();
  await practice.goto('/#/learn/python-first-program/practice');
  await practice.getByRole('button', { name: 'Другое задание', exact: true }).click();
  const picker = practice.getByRole('dialog', { name: 'Другое задание', exact: true });
  await picker.getByRole('button', { name: 'Открыть подготовленный вариант', exact: true }).click();
  const variants = practice.getByRole('combobox', { name: 'Мои варианты', exact: true });
  await expect(variants).not.toHaveValue('');
  const id = await variants.inputValue();
  await expect.poll(async () => Boolean((await readStoredProfile(practice)).exerciseVariants?.items[id])).toBe(true);
  const item = (await readStoredProfile(practice)).exerciseVariants!.items[id];
  const source = item.exercise.example!.trim() + ' # synthetic local solution';
  // Monaco can expose an initially zero-sized EditContext. Use its actual visible canvas,
  // then desktop text input, rather than asserting visibility of that accessibility anchor.
  await practice.locator('.monaco-editor .view-lines').first().click();
  await practice.keyboard.press('ControlOrMeta+A');
  await practice.keyboard.insertText(source);
  await expect(practice.locator('.monaco-editor .view-line')).toHaveText(source.split('\n'));
  await practice.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(practice.locator('.test-success')).toBeVisible();
  await expect.poll(async () => (await readStoredProfile(practice)).exerciseVariants?.items[id]?.attempts.at(-1)?.code).toBe(source);

  await selectDesignOption(settings, 'Размер шрифта редактора', '28');
  await expect.poll(async () => (await readStoredProfile(settings)).settings.fontSize).toBe(28);
  const afterOtherSave = await readStoredProfile(settings);
  expect(afterOtherSave.exerciseVariants?.activeByLesson['python-first-program']).toBe(id);
  expect(afterOtherSave.exerciseVariants?.items[id]?.attempts).toEqual([expect.objectContaining({ code: source, passed: true })]);
  await practice.reload();
  await expect(variants).toHaveValue(id);
  await expect(practice.locator('.reinforcement-banner')).toContainText('попыток: 1');
  await expect(practice.locator('.monaco-editor .view-line')).toHaveText(source.split('\n'));
});
