import { test, expect } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

for (const temporarilyOffline of [false, true]) test(`an open tutor recovers from a restarted backend without replaying the question (status temporarily offline: ${temporarilyOffline})`, async ({ page }) => {
  let session = 'first-session';
  let freshStatusReads = 0;
  const sessions: string[] = [];
  const questions: string[] = [];
  await page.context().route('**/api/tutor/status', route => {
    if (session === 'second-session' && ++freshStatusReads === 1 && temporarilyOffline) {
      return route.fulfill({ status: 503, json: { error: 'Temporarily offline' } });
    }
    return route.fulfill({ json: { available: true, configured: true, providerKind: 'local', engine: 'embedded', session } });
  });
  await page.route('**/api/tutor', route => {
    const sent = route.request().headers()['x-codepath-session'];
    sessions.push(sent);
    questions.push(route.request().postDataJSON().question);
    if (sent !== session) return route.fulfill({ status: 403, json: { error: 'Session no longer current', code: 'TUTOR_SESSION_CHANGED' } });
    return route.fulfill({ json: { source: 'external-model', providerKind: 'local', text: 'Synthetic explanation', recommendations: [] } });
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/skills/python');
  const panel = page.locator('.tutor-panel');
  const question = panel.getByRole('textbox', { name: 'Твой вопрос', exact: true });
  const send = panel.getByRole('button', { name: 'Отправить наставнику', exact: true });
  await question.fill('Why does print return None?');
  session = 'second-session';
  await send.click();
  await expect(panel.getByRole('alert')).toContainText('Session no longer current');
  await expect.poll(() => freshStatusReads, { timeout: 3000 }).toBeGreaterThan(0);
  if (temporarilyOffline) {
    await expect(question).toHaveCount(0);
    await panel.getByRole('button', { name: 'Проверить подключение', exact: true }).click();
  }
  await expect(question).toHaveValue('Why does print return None?');
  expect(sessions).toEqual(['first-session']);
  await send.click();
  await expect(panel.locator('.tutor-answer')).toContainText('Synthetic explanation');
  expect(sessions).toEqual(['first-session', 'second-session']);
  expect(questions).toEqual(['Why does print return None?', 'Why does print return None?']);
});
