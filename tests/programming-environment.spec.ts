import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readRecords, seedSyntheticProfile, writePython } from './controls-helpers';

test('projects and trace controls follow English and preserve the glass surface', async ({ page }) => {
  await seedSyntheticProfile(page);
  const records = await readRecords(page);
  const profile = records.profile.local as { settings: { interfaceLanguage: string } };
  profile.settings.interfaceLanguage = 'en';
  await page.evaluate(profile => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('codepath-ai');
    request.onsuccess = () => { const db = request.result, tx = db.transaction('profile', 'readwrite'); tx.objectStore('profile').put(profile, 'local'); tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error); };
    request.onerror = () => reject(request.error);
  }), profile);
  await page.goto('/#/playground/projects'); await page.reload();
  await expect(page.getByRole('heading', { name: 'My projects', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(page.getByText('Step through Python', { exact: true })).toBeVisible();
  const panel = page.locator('.project-code');
  expect(await panel.evaluate(element => getComputedStyle(element).backdropFilter)).not.toBe('none');
  expect(await panel.locator('p').first().evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(15);
});
async function replaceCode(page: Page, code: string) {
  const editor = page.getByRole('textbox', { name: 'Редактор python', exact: true });
  await editor.focus(); await editor.press('ControlOrMeta+A'); await editor.press('Delete');
  const lines = code.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (i) { await editor.press('Enter'); await editor.press('Home'); await editor.press('Shift+End'); await editor.press('Delete'); }
    await page.keyboard.insertText(lines[i]);
  }
  await expect.poll(async () => {
    const records = await readRecords(page);
    const library = records.drafts['code-projects:v1'] as { projects: { files: Record<string, string> }[] };
    return library.projects[0].files['main.py'];
  }).toBe(code);
}
async function create(page: Page) {
  await seedSyntheticProfile(page); await page.goto('/#/playground/projects');
  await page.getByRole('button', { name: 'Создать проект', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Мой проект', exact: true })).toBeVisible();
}

test('project runs real local modules, stdin, stdlib and data files; persists and exports without source loss', async ({ page }) => {
  test.setTimeout(120000); await create(page);
  await page.getByRole('button', { name: 'Запустить проект', exact: true }).click();
  const output = page.getByRole('log', { name: 'Консоль проекта', exact: true });
  await expect(output).toContainText('Привет, Мир!', { timeout: 65000 });
  await replaceCode(page, 'import json, math\nfrom utils.greeting import greeting\nprint(greeting(input()))\nprint(math.isqrt(81))\nprint(__name__, __file__)\nwith open("data/settings.json") as f:\n    print(json.load(f)["value"])');
  await page.getByLabel('Путь файла или папки', { exact: true }).fill('data/settings.json');
  await page.getByRole('button', { name: 'Новый файл', exact: true }).click();
  const json = page.getByRole('textbox', { name: 'Редактор json', exact: true });
  await json.focus(); await page.keyboard.insertText('{"value": 42}');
  await page.getByRole('button', { name: 'Запустить проект', exact: true }).click();
  await expect(output).toContainText('9\n__main__ main.py\n42', { timeout: 65000 });
  await page.screenshot({ path: 'test-results/projects-desktop.png', fullPage: true, animations: 'disabled' });
  await expect(page.getByRole('status').filter({ hasText: 'Все изменения сохранены' })).toBeVisible();
  const downloadPromise = page.waitForEvent('download'); await page.getByRole('button', { name: 'Экспорт проекта' }).click();
  const download = await downloadPromise; expect(download.suggestedFilename()).toMatch(/^codepath-project-/);
  await page.reload();
  await expect(page.getByRole('button', { name: 'data/settings.json', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'data/settings.json', exact: true }).click();
  await expect(page.locator('.monaco-editor')).toContainText('42');
  await page.locator('input[type="file"]').setInputFiles((await download.path())!);
  await expect(page.getByRole('navigation', { name: 'Сохранённые проекты' }).getByRole('button')).toHaveCount(2);
  await page.getByRole('button', { name: 'Запустить проект', exact: true }).click();
  await expect(output).toContainText('9\n__main__ main.py\n42', { timeout: 65000 });
});

test('Python diagnostics mark actual syntax errors; debugger records real loop states and invalidates stale traces', async ({ page }) => {
  test.setTimeout(120000); await create(page);
  await replaceCode(page, 'total = 0\nfor i in range(3):\n    total += i\nprint(total)');
  await page.getByText('Пошаговое выполнение Python', { exact: true }).click();
  await page.getByRole('button', { name: 'Записать выполнение', exact: true }).click();
  await expect(page.getByLabel('Вывод пошагового запуска')).toHaveText('3\n', { timeout: 65000 });
  const next = page.getByRole('button', { name: 'Следующий шаг', exact: true });
  while (await next.isEnabled()) await next.click();
  await expect(page.getByRole('table')).toContainText('totalint3');
  await replaceCode(page, 'total = * 2');
  await expect(page.getByLabel('Вывод пошагового запуска')).toHaveCount(0);
  await page.getByRole('button', { name: 'Проверить синтаксис проекта', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Найдены ошибки синтаксиса: 1' })).toBeVisible({ timeout: 65000 });
  await expect(page.locator('.monaco-editor .squiggly-error')).toHaveCount(1);
  await replaceCode(page, 'print("исправлено")');
  await expect(page.locator('.monaco-editor .squiggly-error')).toHaveCount(0);
});

test('project paths, import validation and destructive actions retain unrelated source and fit mobile', async ({ page }) => {
  await create(page);
  await page.getByLabel('Путь файла или папки', { exact: true }).fill('utils');
  await page.getByLabel('Новый путь', { exact: true }).fill('lib');
  await page.getByRole('button', { name: 'Переименовать / переместить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'lib/greeting.py', exact: true })).toBeVisible();
  await page.getByLabel('Путь файла или папки', { exact: true }).fill('../escape.py');
  await page.getByRole('button', { name: 'Новый файл', exact: true }).click();
  await expect(page.locator('.projects-page > [role="alert"]')).toContainText('относительный путь');
  await page.getByLabel('Путь файла или папки', { exact: true }).fill('lib');
  await page.getByRole('button', { name: 'Удалить путь', exact: true }).click();
  await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(page.getByRole('button', { name: 'lib/greeting.py', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Удалить путь', exact: true }).click();
  await page.getByRole('button', { name: 'Подтвердить удаление', exact: true }).click();
  await expect(page.getByRole('button', { name: 'lib/greeting.py', exact: true })).toHaveCount(0);
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 920 });
    const overflow = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, items: [...document.querySelectorAll('main *')].filter(node => { const box = node.getBoundingClientRect(); return box.width > 0 && box.right > innerWidth + 1 && !node.closest('.monaco-editor'); }).map(node => ({ tag: node.tagName, class: node.className, width: node.getBoundingClientRect().width })).slice(0, 10) }));
    expect(overflow.scroll, JSON.stringify(overflow)).toBeLessThanOrEqual(width);
  }
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map(v => v.id)).toEqual([]);
  await page.screenshot({ path: 'test-results/projects-mobile.png', fullPage: true, animations: 'disabled' });
});

test('Python sandbox blocks browser storage and outbound network, supports EOF and stops an infinite loop', async ({ page }) => {
  test.setTimeout(120000); await create(page);
  const output = page.getByRole('log', { name: 'Консоль проекта', exact: true });
  await replaceCode(page, 'import js\ntry:\n    print(js.document.cookie)\nexcept Exception:\n    print("NO_DOCUMENT")\ntry:\n    await js.fetch("https://example.invalid/private")\nexcept Exception:\n    print("NO_NETWORK")\ntry:\n    print(input())\n    print(input())\nexcept EOFError:\n    print("EOF")');
  await page.getByLabel('Строки для input()', { exact: true }).fill('Мир\n');
  await page.getByRole('button', { name: 'Запустить проект', exact: true }).click();
  await expect(output).toContainText('NO_DOCUMENT\nNO_NETWORK\nМир\nEOF', { timeout: 65000 });
  await replaceCode(page, 'while True:\n    pass');
  await page.getByRole('button', { name: 'Запустить проект', exact: true }).click();
  await page.getByRole('button', { name: 'Остановить', exact: true }).click();
  await expect(output).toContainText('остановлено');
  await replaceCode(page, 'print("Чистый запуск")');
  await page.getByRole('button', { name: 'Запустить проект', exact: true }).click();
  await expect(output).toContainText('Чистый запуск', { timeout: 65000 });
});

test('existing Python playground accepts stdin and exposes syntax diagnostics without changing learning progress', async ({ page }) => {
  test.setTimeout(90000); await seedSyntheticProfile(page);
  await page.goto('/#/playground/python');
  const before = await readRecords(page);
  await writePython(page, 'name = input(); print("Привет", name)');
  await page.getByText('Ввод программы · input()', { exact: true }).click();
  await page.getByLabel('Строки для input()', { exact: true }).fill('Ученик');
  await page.getByRole('button', { name: 'Запустить', exact: true }).click();
  await expect(page.getByRole('log', { name: 'Вывод программы Python', exact: true })).toContainText('Привет Ученик', { timeout: 65000 });
  await page.getByText('Диагностика Python', { exact: true }).click();
  await page.getByRole('button', { name: 'Проверить синтаксис', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Ошибок синтаксиса нет' })).toBeVisible({ timeout: 65000 });
  const after = await readRecords(page);
  expect(after.profile.local).toEqual(before.profile.local);
});
