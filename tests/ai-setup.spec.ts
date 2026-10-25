import { expect, test, type Page } from '@playwright/test';
import { readStoredProfile } from './onboarding-helpers';
import { seedSyntheticProfile } from './controls-helpers';

async function setupBackend(page: Page) {
  const selections: Record<string, unknown>[] = [];
  const downloads: string[] = [];
  let job: { modelId: string; state: string; percent: number } | null = null;
  const models = [
    { id: 'qwen3-4b-q4km', title: 'Qwen3-4B-Q4_K_M', bytes: 2497280256, installed: true },
    { id: 'qwen3-06b-q8', title: 'Qwen3-0.6B-Q8_0', bytes: 804753632, installed: false },
    { id: 'qwen3-1.7b-q4km', title: 'Qwen3-1.7B-Q4_K_M', bytes: 1282439264, installed: false },
    { id: 'qwen3-1.7b-q8', title: 'Qwen3-1.7B-Q8_0', bytes: 2165039200, installed: false },
  ];
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'GET' && url.pathname === '/api/tutor/setup') return route.fulfill({ json: { models, download: job, mode: 'local', modelId: models[0].id, session: 'test-only-session', engine: 'embedded' } });
    if (url.pathname === '/api/tutor/setup/select') { selections.push(route.request().postDataJSON()); return route.fulfill({ json: { mode: selections.at(-1)!.mode } }); }
    if (url.pathname === '/api/tutor/setup/download') { const { modelId } = route.request().postDataJSON(); downloads.push(modelId); job = { modelId, state: 'downloading', percent: 37 }; return route.fulfill({ json: job }); }
    if (url.pathname === '/api/tutor/setup/pause') { job!.state = 'paused'; return route.fulfill({ json: job }); }
    return route.fulfill({ json: { available: false } });
  });
  return { selections, downloads };
}

test('installed model requires no download and all four models are shown', async ({ page }) => {
  const backend = await setupBackend(page);
  await seedSyntheticProfile(page);
  const before = await readStoredProfile(page);
  await page.goto('/#/onboarding?step=ai');
  await page.getByRole('radio', { name: /На этом устройстве/ }).click();
  await expect(page.locator('.ai-setup-model')).toHaveCount(4);
  await expect(page.locator('.ai-setup-download')).toContainText('Модель уже загружена');
  await expect(page.getByRole('button', { name: 'Скачать модель', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Использовать модель' }).click();
  await expect(page.getByRole('button', { name: 'Завершить настройку' })).toBeEnabled();
  expect(backend.downloads).toEqual([]);
  expect(backend.selections).toEqual([{ mode: 'local', modelId: 'qwen3-4b-q4km' }]);
  const after = await readStoredProfile(page);
  expect(after.onboardingDraft).toEqual(before.onboardingDraft);
  expect(after.completed).toEqual(before.completed);
  await expect(page.locator('.ai-setup')).not.toContainText(/демо|предпросмотр|В EXE/);
  await page.getByRole('button', { name: 'К ритму', exact: true }).click();
  await expect(page.locator('.setup-actions-inner')).toHaveAttribute('data-step', 'goal');
  await expect(page.locator('.sidebar')).toHaveCount(0);
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.locator('.setup-actions-inner')).toHaveAttribute('data-step', 'ai');
});

test('download uses server progress and pause instead of a client timer', async ({ page }) => {
  const backend = await setupBackend(page);
  await page.goto('/#/onboarding?step=ai');
  await page.getByRole('radio', { name: /На этом устройстве/ }).click();
  await page.getByRole('radio', { name: /Qwen3 · 0.6B/ }).click();
  await page.getByRole('button', { name: 'Скачать модель', exact: true }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '37');
  await page.waitForTimeout(500);
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '37');
  await page.getByRole('button', { name: 'Пауза', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Продолжить загрузку' })).toBeVisible();
  expect(backend.downloads).toEqual(['qwen3-06b-q8']);
});

test('API key is submitted only on connect, cleared afterwards and never saved to profile', async ({ page }) => {
  const backend = await setupBackend(page);
  await seedSyntheticProfile(page);
  await page.goto('/#/onboarding?step=ai');
  await page.getByRole('radio', { name: /Через API/ }).click();
  const key = page.getByLabel('API-ключ', { exact: true });
  await expect(key).toHaveAttribute('type', 'password');
  await key.fill('placeholder');
  expect(backend.selections).toHaveLength(0);
  await page.getByRole('button', { name: 'Подключить', exact: true }).click();
  await expect(key).toHaveValue('');
  expect(backend.selections[0]).toMatchObject({ mode: 'api', provider: 'openrouter', apiKey: 'placeholder' });
  expect(JSON.stringify(await readStoredProfile(page))).not.toContain('placeholder');
  await page.locator('.language-switch').getByRole('button', { name: 'English', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'API connection' })).toBeVisible();
});

test('normal onboarding reaches the fourth step and can disable AI before completion', async ({ page }) => {
  const backend = await setupBackend(page);
  await page.goto('/');
  await page.locator('.language-group-card').first().click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Python', exact: true }).check();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.locator('.setup-actions-inner')).toHaveAttribute('data-step', 'goal');
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.locator('.setup-actions-inner')).toHaveAttribute('data-step', 'ai');
  await page.getByRole('radio', { name: /Пока без ИИ/ }).click();
  await page.getByRole('button', { name: 'Продолжить без ИИ' }).click();
  await page.getByRole('button', { name: 'Завершить настройку', exact: true }).click();
  await expect(page.locator('.setup-screen')).toHaveCount(0);
  expect(backend.selections).toEqual([{ mode: 'none' }]);
});
