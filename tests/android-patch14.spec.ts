import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test.use({
  viewport: { width: 360, height: 800 },
  userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 CodePathAndroidApp/1',
  reducedMotion: 'no-preference',
});

test.beforeEach(async ({ page }) => {
  await page.route('**/api/accounts/**', route => route.fulfill({
    json: { configured: false },
  }));
});

test('onboarding aligns controls and selects an entire course tile', async ({ page }) => {
  await page.goto('/#/onboarding');
  await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
  await expect(page.locator('.setup-steps')).toHaveCount(0);
  await expect(page.locator('.setup-header .brand-wordmark')).toHaveCount(0);
  await expect(page.locator('.setup-trust')).toHaveCount(0);
  await expect(page.locator('.setup-intro')).not.toContainText('Сначала выбери');
  const positions = await page.locator('.setup-header').evaluate(header => {
    const brand = header.querySelector('.brand')!.getBoundingClientRect();
    const actions = header.querySelector('.setup-header-actions')!.getBoundingClientRect();
    return { brand: brand.y + brand.height / 2, actions: actions.y + actions.height / 2 };
  });
  expect(Math.abs(positions.brand - positions.actions)).toBeLessThan(2);
  const course = page.getByRole('button', { name: /Основы информатики/ });
  await course.click();
  await expect(course).toHaveAttribute('aria-pressed', 'true');
  await expect(course.locator('input')).toHaveCount(0);
  await course.click();
  await expect(course).toHaveAttribute('aria-pressed', 'false');
  expect(await page.locator('.animated-title-letter').first().evaluate(letter =>
    getComputedStyle(letter).animationName)).toBe('title-letter-reveal');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('Android keyboard composition animates the visible inserted letters', async ({ page }) => {
  await page.goto('/#/onboarding');
  await expect(page.locator('.animated-title')).toBeVisible();
  await page.evaluate(() => {
    const field = document.createElement('input');
    field.setAttribute('aria-label', 'Composition test');
    document.body.append(field);
    field.focus();
    field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    field.value = 'а';
    field.dispatchEvent(new InputEvent('input', {
      bubbles: true, data: 'а', inputType: 'insertCompositionText', isComposing: true,
    }));
  });
  await expect(page.locator('.typing-glyph')).toHaveCount(1);
  await expect(page.getByLabel('Composition test')).toHaveValue('а');
});

test('reset requests a native restart and returns to clean onboarding', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, {
      CodePathLifecycle: {
        postMessage(command: string) {
          sessionStorage.setItem('native-lifecycle-request', command);
          window.location.reload();
        },
      },
    });
  });
  await seedSyntheticProfile(page);
  await page.getByRole('button', { name: 'Сбросить все данные', exact: true }).click();
  await page.getByRole('textbox', { name: 'Введи СБРОС для подтверждения', exact: true }).fill('СБРОС');
  await page.getByRole('button', { name: 'Подтвердить полный сброс', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('native-lifecycle-request'))).toBe('reload');
});
