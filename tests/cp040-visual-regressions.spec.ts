import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test.use({ video: 'on' });

function watchBrowserErrors(page: import('@playwright/test').Page) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
  page.on('console', message => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
  page.on('requestfailed', request => {
    const failure = request.failure()?.errorText ?? '';
    if (request.url().startsWith('http://127.0.0.1:') && failure !== 'net::ERR_ABORTED') errors.push(`network: ${request.method()} ${request.url()} ${failure}`);
  });
  return errors;
}

test('theme modes, saved custom accent, logo and navigation stay synchronized', async ({ page }, info) => {
  const errors = watchBrowserErrors(page);
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({ contentType: 'application/javascript', body: 'window.google={accounts:{id:{initialize(){},renderButton(){},disableAutoSelect(){}}}}' }));
  await page.route('**/api/accounts/**', route => route.fulfill({ json: route.request().url().endsWith('/config') ? { configured: false } : { user: null } }));
  await page.emulateMedia({ colorScheme: 'light' });
  await seedSyntheticProfile(page, { theme: 'dark' });
  await page.goto('/#/settings');
  const theme = (name: string) => page.getByRole('button', { name, exact: true });
  const savedTheme = () => page.evaluate(async () => (await (await import('/src/storage/database.ts')).loadProfile())?.settings.theme);

  for (const [name, resolved] of [['Светлая', 'light'], ['Тёмная', 'dark']] as const) {
    await theme(name).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', resolved);
    await expect.poll(savedTheme).toBe(name === 'Светлая' ? 'light' : 'dark');
    await page.reload();
    await expect(theme(name)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-theme', resolved);
  }
  await page.goto('/#/');
  const darkLogoCode = page.locator('.sidebar .brand-wordmark span').first();
  await expect(darkLogoCode).toBeVisible();
  expect(await darkLogoCode.evaluate(element => getComputedStyle(element).color)).toBe('rgb(247, 251, 255)');
  await page.screenshot({ path: info.outputPath('cp040-dark-navigation.png'), fullPage: true, animations: 'disabled' });
  await page.goto('/#/settings');
  await theme('Как в системе').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect.poll(savedTheme).toBe('system');
  await page.reload();
  await expect(theme('Как в системе')).toHaveAttribute('aria-pressed', 'true');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await theme('Светлая').click();
  await expect.poll(savedTheme).toBe('light');
  const palette = page.locator('.custom-theme-option');
  await palette.click();
  const wheel = page.getByRole('slider', { name: 'Выбор цвета' });
  await wheel.scrollIntoViewIfNeeded();
  const bounds = await wheel.boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.click(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2);
  const brightness = page.getByRole('slider', { name: 'Яркость' });
  const brightnessBounds = await brightness.boundingBox();
  expect(brightnessBounds).not.toBeNull();
  const x = brightnessBounds!.x + brightnessBounds!.width / 2;
  await page.mouse.move(x, brightnessBounds!.y + 1);
  await page.mouse.down();
  for (const y of [brightnessBounds!.y + 25, brightnessBounds!.y + 70, brightnessBounds!.y + 120, brightnessBounds!.y + 170, brightnessBounds!.y]) {
    await page.mouse.move(x, y, { steps: 2 });
    await expect(brightness).toBeVisible();
    await expect(page.locator('.color-wheel-marker')).toBeVisible();
  }
  await page.mouse.up();
  await expect(page.locator('.accent-wheel-current code')).toHaveText('#FFFFFF');
  await page.locator('.app-shell').screenshot({ path: info.outputPath('cp040-custom-light-shell.png'), animations: 'disabled' });
  await expect.poll(() => page.evaluate(async () => (await (await import('/src/storage/database.ts')).loadProfile())?.settings.appearance?.customAccent)).toBe('#ffffff');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveAttribute('data-custom-accent', '#ffffff');
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--panel').trim()), { timeout: 5000 }).toBe('rgb(255, 255, 255)');
  const lightTokens = await page.evaluate(() => ({ panel: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim(), text: getComputedStyle(document.documentElement).getPropertyValue('--text').trim() }));
  expect(lightTokens).toEqual({ panel: 'rgb(255, 255, 255)', text: 'rgb(34, 43, 54)' });

  await page.goto('/#/');
  const logo = page.locator('.sidebar .brand-wordmark').first();
  await expect(logo).toBeVisible();
  const codeText = await logo.locator('span').first().evaluate(element => getComputedStyle(element).color);
  expect(codeText).toBe('rgb(34, 43, 54)');
  const items = page.locator('.sidebar .animated-navigation .nav-item');
  await expect(items.first()).toBeVisible();
  expect(await items.first().evaluate(element => getComputedStyle(element).borderStyle)).toBe('none');
  const indicator = page.locator('.sidebar .animated-navigation .navigation-indicator');
  await expect(indicator).toHaveAttribute('data-visible', 'true');
  expect(await indicator.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  expect(await indicator.evaluate(element => getComputedStyle(element).transitionProperty)).toContain('transform');
  const proLabel = page.locator('.pro-sidebar-trigger span').first();
  await expect(proLabel).toBeVisible();
  expect(await proLabel.evaluate(element => getComputedStyle(element).animationName)).toBe('pro-shimmer');
  await items.nth(1).focus();
  expect(await items.nth(1).evaluate(element => getComputedStyle(element).outlineStyle)).toBe('solid');
  await page.screenshot({ path: info.outputPath('cp040-light-navigation.png'), fullPage: true, animations: 'disabled' });
  await info.attach('console-network-errors.json', { body: JSON.stringify(errors, null, 2), contentType: 'application/json' });
  expect(errors).toEqual([]);
});

test('onboarding welcome fits 320px in Russian and English', async ({ page }, info) => {
  const errors = watchBrowserErrors(page);
  await seedSyntheticProfile(page);
  await page.evaluate(async () => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const profile = (await loadProfile())!;
    profile.learningPreferences!.onboarding = null;
    await saveProfile(profile);
  });
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/#/onboarding');
  await expect(page.locator('.onboarding-welcome-main h1')).toBeVisible();
  await expect(page.locator('.onboarding-welcome-mark')).toHaveCount(0);
  const ru = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, heading: document.querySelector('.onboarding-welcome-main h1')!.getBoundingClientRect().right }));
  expect(ru.scroll).toBeLessThanOrEqual(ru.width);
  expect(ru.heading).toBeLessThanOrEqual(ru.width);
  await page.getByRole('button', { name: /EN - English/ }).click();
  const en = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, heading: document.querySelector('.onboarding-welcome-main h1')!.getBoundingClientRect().right }));
  expect(en.scroll).toBeLessThanOrEqual(en.width);
  expect(en.heading).toBeLessThanOrEqual(en.width);
  await page.screenshot({ path: info.outputPath('cp040-onboarding-320.png'), fullPage: true, animations: 'disabled' });
  expect(errors).toEqual([]);
  await page.evaluate(() => {
    const view = document as Document & { startViewTransition?: (callback: () => void) => ViewTransition };
    if (!view.startViewTransition) return;
    const original = view.startViewTransition.bind(document);
    (window as Window & { __cpOnboardingDirections?: string[] }).__cpOnboardingDirections = [];
    view.startViewTransition = callback => {
      (window as Window & { __cpOnboardingDirections: string[] }).__cpOnboardingDirections.push(document.documentElement.dataset.onboardingDirection ?? '');
      return original(callback);
    };
  });
  await page.getByRole('button', { name: 'Start setup' }).click();
  await expect(page.getByRole('heading', { name: 'What do you want to master?' })).toBeVisible();
  await page.getByRole('button', { name: /Web development/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Which languages will you learn?' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as Window & { __cpOnboardingDirections?: string[] }).__cpOnboardingDirections?.at(-1))).toBe('forward');
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2');
  await page.getByRole('button', { name: 'JavaScript', exact: true }).click();
  await page.getByRole('radio', { name: 'I know the basics' }).click();
  await expect.poll(() => page.evaluate(async () => (await (await import('/src/storage/database.ts')).loadProfile())?.onboardingDraft?.step)).toBe('interests');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'What do you want to master?' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as Window & { __cpOnboardingDirections?: string[] }).__cpOnboardingDirections?.at(-1))).toBe('back');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'JavaScript', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('radio', { name: 'I know the basics' })).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Which languages will you learn?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'JavaScript', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'How would you like to use AI?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'Which languages will you learn?' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'How would you like to use AI?' })).toBeVisible();
  await expect(page.locator('.setup-stage-label')).toHaveCount(0);
  await expect(page.locator('.onboarding-progress-track')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Finish setup' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Continue without AI' })).toHaveCount(0);
  await expect(page.getByText('Connect AI to finish setup. Choose a method above and select Connect')).toBeVisible();
  await page.getByRole('button', { name: 'RU - Русский' }).click();
  await expect(page.getByText('Подключи ИИ, чтобы завершить настройку. Выбери способ выше и нажми «Подключить»')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Завершить настройку' })).toBeDisabled();
});
