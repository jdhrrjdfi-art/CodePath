import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test('a stalled native lesson request at 26 percent times out and offers retry', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: navigator.userAgent + ' CodePathAndroidApp/1' });
    const messages: { id: string; action: string }[] = [];
    const channel: any = {
      onmessage: null,
      postMessage(raw: string) {
        const message = JSON.parse(raw);
        messages.push({ id: message.id, action: message.action });
        if (message.action === 'ask') setTimeout(() => channel.onmessage?.({ data: JSON.stringify({ id: message.id, state: 'generating', progress: 60 }) }), 0);
      },
    };
    (window as any).__nativeMessages = messages;
    (window as any).CodePathDeviceAssistant = channel;
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/learn/device-lesson?' + new URLSearchParams({ topic: 'Циклы', subject: 'python' }));
  await expect(page.getByRole('heading', { name: 'Циклы', exact: true })).toBeVisible();
  await page.clock.runFor(16);
  await expect(page.getByRole('progressbar', { name: 'Подготовка занятия' })).toHaveAttribute('aria-valuenow', '26');

  await page.clock.fastForward(180000);
  await expect(page.getByRole('alert')).toContainText('Время ожидания ответа истекло. Попробуй ещё раз');
  await expect(page.getByRole('progressbar', { name: 'Подготовка занятия' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Повторить', exact: true })).toBeVisible();
  const actions = await page.evaluate(() => (window as any).__nativeMessages.map((item: { action: string }) => item.action));
  expect(actions).toEqual(['ask', 'cancel']);
});
