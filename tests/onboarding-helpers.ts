import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export async function configureWebHome(page: Page) {
  await page.goto('/');
  await page.getByRole('checkbox', { name: 'Веб-практикум', exact: true }).check();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('button', { name: 'Завершить настройку', exact: true }).click();
  await page.getByRole('link', { name: 'Открыть: Веб-практикум', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Веб-практикум.', exact: true })).toBeVisible();
  await expect.poll(() => readStoredProfile(page).then((profile) => profile.selectedCourseId)).toBe('web-workshop');
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Начать занятие', exact: true })).toBeVisible();
}

export async function readStoredProfile(page: Page) {
  return page.evaluate(async () => new Promise<import('../src/domain/types').Profile>((resolve, reject) => {
    const request = indexedDB.open('codepath-ai');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('profile').objectStore('profile').get('local');
      read.onsuccess = () => { resolve(read.result); db.close(); };
      read.onerror = () => { reject(read.error); db.close(); };
    };
  }));
}
