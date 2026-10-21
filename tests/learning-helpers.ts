import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export async function readFirstTheory(page: Page) {
  for (let index = 0; index < 3; index += 1) await page.getByRole('button', { name: 'Далее', exact: true }).click();
  await page.getByRole('button', { name: 'Проверить понимание', exact: true }).click();
}

export async function openFirstPractice(page: Page) {
  await readFirstTheory(page);
  await page.getByRole('radio', { name: 'Главный заголовок «Моя страница»', exact: true }).check();
  await page.getByRole('button', { name: 'Ответить', exact: true }).click();
  await page.getByRole('button', { name: 'Перейти к практике', exact: true }).click();
  await page.getByRole('button', { name: 'Пропустить', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Редактор html', exact: true })).toBeVisible();
}
