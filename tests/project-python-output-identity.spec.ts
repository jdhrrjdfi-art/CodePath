import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test('local Python output belongs to the selected project after create and import', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 503, json: {} });
    return route.continue();
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/playground/projects');
  const upload = page.getByLabel('Выберите файл', { exact: true });
  const importProject = async (name: string, printed: string) => {
    const source = { id: 'fixture', name, entry: 'main.py', files: { 'main.py': 'print("' + printed + '")' }, folders: [], stdin: '' };
    await expect(upload).toBeEnabled();
    await upload.setInputFiles({ name: 'project.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(source)) });
    await expect(page.locator('.project-heading h2')).toHaveText(name);
  };
  const run = page.getByRole('button', { name: 'Запустить проект', exact: true });
  const log = page.getByRole('log', { name: 'Консоль проекта' });
  await importProject('Alpha fixture', 'only-alpha');
  await run.click();
  await expect(log).toHaveText('only-alpha', { timeout: 30000 });
  await page.getByLabel('Название нового проекта', { exact: true }).fill('Beta fixture');
  await page.getByRole('button', { name: 'Создать проект', exact: true }).click();
  await expect(page.locator('.project-heading h2')).toHaveText('Beta fixture');
  await expect(log).toContainText('Запусти проект, чтобы увидеть результат', { timeout: 4000 });

  await page.getByRole('navigation', { name: 'Сохранённые проекты' }).getByRole('button', { name: 'Alpha fixture' }).click();
  await run.click();
  await expect(log).toHaveText('only-alpha', { timeout: 30000 });
  await importProject('Gamma fixture', 'only-gamma');
  await expect(log).toContainText('Запусти проект, чтобы увидеть результат', { timeout: 4000 });
  await run.click();
  await expect(log).toHaveText('only-gamma', { timeout: 30000 });
});
