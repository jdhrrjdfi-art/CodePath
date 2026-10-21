import { expect, test } from '@playwright/test';
import { readRecords, seedSyntheticProfile } from './controls-helpers';

test('unknown synthetic profile format is left intact and no empty profile is written over it', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.evaluate(async () => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('codepath-ai');
    request.onsuccess = () => {
      const database = request.result, transaction = database.transaction('profile', 'readwrite'), store = transaction.objectStore('profile');
      const read = store.get('local');
      read.onsuccess = () => store.put({ ...read.result, version: 99, syntheticUnrecognized: true }, 'local');
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onerror = () => reject(transaction.error);
    };
    request.onerror = () => reject(request.error);
  }));
  const before = await readRecords(page);
  await page.addInitScript(() => {
    (window as any).syntheticProfileWrites = 0;
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'profile' && key === 'local') (window as any).syntheticProfileWrites++;
      return original.call(this, value, key);
    };
  });
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Формат локального профиля');
  await page.goto('/#/learn/python-first-program/practice');
  await expect(page.getByRole('alert')).toContainText('запись поверх них не начата');
  expect(await page.evaluate(() => (window as any).syntheticProfileWrites)).toBe(0);
  expect(await readRecords(page)).toEqual(before);
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Формат локального профиля');
  expect(await readRecords(page)).toEqual(before);
});

test('a synthetic IndexedDB read error cannot replace saved data with a fresh profile; another clean tab can still read it', async ({ page, context }) => {
  await seedSyntheticProfile(page);
  const before = await readRecords(page);
  await page.addInitScript(() => {
    const original = indexedDB.open.bind(indexedDB);
    let failed = false;
    (window as any).syntheticProfileWrites = 0;
    const originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'profile' && key === 'local') (window as any).syntheticProfileWrites++;
      return originalPut.call(this, value, key);
    };
    indexedDB.open = (name, version) => {
      if (!failed && name === 'codepath-ai') {
        failed = true;
        const denied = { error: new DOMException('Synthetic read denial', 'SecurityError'), onerror: null as (() => void) | null };
        queueMicrotask(() => denied.onerror?.());
        return denied as unknown as IDBOpenDBRequest;
      }
      return version === undefined ? original(name) : original(name, version);
    };
  });
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Не удалось прочитать локальный профиль');
  expect(await readRecords(page)).toEqual(before);
  await page.goto('/#/');
  await page.getByRole('checkbox', { name: 'JavaScript', exact: true }).check();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('button', { name: 'Завершить настройку', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'JavaScript', exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('остаются только в памяти');
  expect(await page.evaluate(() => (window as any).syntheticProfileWrites)).toBe(0);
  expect(await readRecords(page)).toEqual(before);
  const clean = await context.newPage();
  await clean.goto('/#/settings');
  await expect(clean.getByRole('heading', { name: 'Ваше пространство.', exact: true })).toBeVisible();
  expect(await readRecords(clean)).toEqual(before);
});
