import { expect, test } from '@playwright/test';
import { executionLanguages } from '../src/content/execution-contract.mjs';
import { seedSyntheticProfile } from './controls-helpers';

test.use({ video: 'off' });

test('a recovered execution service runs a playground draft without a page reload', async ({ page }) => {
  const id = '00000000-0000-4000-8000-000000000001';
  let available = false;
  let starts = 0;
  await page.route('**/api/tutor/executions', async route => {
    if (route.request().method() === 'POST') {
      starts++;
      expect(route.request().postDataJSON().files['main.cpp']).toBe('synthetic fixture code');
      return route.fulfill({ json: { id, receipt: id + id } });
    }
    if (!available) return route.fulfill({ status: 503, json: {} });
    return route.fulfill({ json: {
      session: 'recovered-execution-session',
      languages: executionLanguages.map(language => ({ ...language, available: language.id === 'cpp' })),
    } });
  });
  await page.route('**/api/tutor/executions/' + id, route => route.fulfill({ json: {
    state: 'completed', result: { status: 'success', stdout: 'Recovered execution', stderr: '', exitCode: 0 },
  } }));
  await seedSyntheticProfile(page, { interfaceLanguage: 'en' });
  await page.goto('/#/playground/cpp');
  const run = page.getByRole('button', { name: 'Run', exact: true });
  const retry = page.getByRole('button', { name: 'Check again', exact: true });
  await expect(retry).toBeVisible({ timeout: 8000 });
  await expect(run).toBeDisabled();
  expect(starts).toBe(0);

  available = true;
  await retry.click();
  await expect(run).toBeEnabled();
  await run.click();
  await expect(page.getByRole('log').getByText('Recovered execution')).toBeVisible();
  expect(starts).toBe(1);
});
test('a remote-only project shows unavailability instead of offering an inert Run button', async ({ page }) => {
  let ready = false;
  await page.route('**/api/tutor/executions', route => route.fulfill({ json: {
    session: 'project-execution-session',
    languages: executionLanguages.map(language => ({ ...language, available: ready && language.id === 'cpp' })),
  } }));
  await seedSyntheticProfile(page, { interfaceLanguage: 'en' });
  await page.goto('/#/playground/projects');
  await page.getByRole('combobox', { name: 'Project language', exact: true }).click();
  await page.getByRole('option', { name: 'C++', exact: true }).click();
  await page.getByRole('button', { name: 'Create project', exact: true }).click();
  const run = page.getByRole('button', { name: 'Run project', exact: true });
  const retry = page.getByRole('button', { name: 'Check again', exact: true });
  await expect(retry).toBeVisible();
  await expect(run).toBeDisabled();
  ready = true;
  await retry.click();
  await expect(run).toBeEnabled();
});