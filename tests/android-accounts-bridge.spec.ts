import { expect, test } from '@playwright/test';

test.use({
  viewport: { width: 375, height: 800 },
  userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 CodePathAndroidApp/1',
});

test('standalone email login uses the account bridge and opens the code entry form', async ({ page }) => {
  await page.addInitScript(() => {
    const bridge = {
      onmessage: null as null | ((event: MessageEvent<string>) => void),
      postMessage(raw: string) {
        const request = JSON.parse(raw);
        const body = request.path === 'config'
          ? { configured: true, emailConfigured: true, githubConfigured: false, clientId: '' }
          : request.path === 'email/start'
            ? { csrf: 'synthetic-csrf', retryAfter: 60 }
            : { user: null, csrf: null };
        setTimeout(() => bridge.onmessage?.(new MessageEvent('message', {
          data: JSON.stringify({ id: request.id, status: 200, body }),
        })), 0);
      },
    };
    Object.assign(window, { CodePathAccounts: bridge });
  });
  await page.route('**/api/accounts/**', route => route.abort());
  await page.goto('/#/settings');
  await page.getByRole('banner').getByRole('button', { name: 'Гость', exact: true }).click();
  const email = page.getByRole('dialog').getByRole('button', { name: 'Войти по почте', exact: true });
  await expect(email).toBeEnabled();
  await email.click();
  await page.getByLabel('Твоя почта').fill('synthetic@example.test');
  await page.getByRole('button', { name: 'Получить код', exact: true }).click();
  await expect(page.getByLabel('Код из письма')).toBeVisible();
  await expect(page.getByText('Отправка кодов ещё не настроена')).toHaveCount(0);
  const resend = page.getByRole('button', { name: /Отправить ещё раз/ });
  await expect(resend).toHaveClass('account-inline-action');
  expect(await resend.evaluate(button => getComputedStyle(button).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  await expect(page.locator('.account-profile-sheet .sheet-close-icon')).toBeVisible();
});
