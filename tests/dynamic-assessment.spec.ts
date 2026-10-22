import { expect, test } from '@playwright/test';
import { createTutorServer } from '../server/app.mjs';
import { curriculum, material } from './dynamic-fixtures.mjs';
import { readStoredProfile } from './onboarding-helpers';

test('the real HTTP adapter compiles model arithmetic and independently assesses a deliberately wrong model quiz', async ({ page }) => {
  test.setTimeout(90000);
  const wire = { ...material, question: { prompt: '5 * 3?', options: ['10', '12', '24'], answer: 2, explanation: '5 * 3 = 15.' },
    practice: { kind: 'python-function', parameters: ['width', 'height'], expression: 'height * width', hints: material.practice.hints } };
  const server = createTutorServer({ origin: 'http://127.0.0.1:5174', provider: { kind: 'local', respond: async (context: { intent: string }) => context.intent === 'curriculum-plan' ? curriculum : wire } });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
  try {
    await page.route(/\/api\/tutor(?:\/status|\/jobs\/[a-f0-9-]+)?$/, async route => { const response = await route.fetch({ url: base + new URL(route.request().url()).pathname }); await route.fulfill({ response }); });
    await page.goto('/'); await page.getByRole('checkbox', { name: 'Python', exact: true }).check();
    await page.getByRole('button', { name: 'Продолжить', exact: true }).click(); await page.getByRole('button', { name: 'Завершить настройку', exact: true }).click();
    await page.getByRole('link', { name: 'Персональная программа с ИИ', exact: true }).click();
    await page.getByRole('combobox', { name: 'Что изучать', exact: true }).selectOption('language:python');
    await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).check(); await page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true }).uncheck();
    await page.getByRole('button', { name: 'Создать программу с ИИ', exact: true }).click();
    await page.getByRole('button', { name: 'Принять программу', exact: true }).click(); await page.getByRole('link', { name: 'Открыть тему', exact: true }).first().click();
    await page.getByRole('button', { name: 'Создать материал с ИИ', exact: true }).click();
    await expect(page.getByText('Числовой вопрос и его ответ составлены приложением по проверяемой формуле.', { exact: false })).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole('radio', { name: '24', exact: true })).toHaveCount(0);
    await page.getByRole('radio', { name: '2', exact: true }).check(); await page.getByRole('button', { name: 'Проверить понимание', exact: true }).click();
    await page.getByRole('button', { name: 'К практике', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Редактор python', exact: true });
    await editor.focus(); await editor.press('ControlOrMeta+A');
    await editor.evaluate(element => { const clipboardData = new DataTransfer(); clipboardData.setData('text/plain', 'def solve(width, height):\n    return height * width'); element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })); });
    await page.getByRole('button', { name: 'Проверить', exact: true }).click(); await expect(page.locator('.test-success')).toBeVisible();
    const stored = await readStoredProfile(page), content = Object.values(stored.dynamicLearning!.materials)[0].content;
    expect(content.practice.kind).toBe('python-formula-v1'); expect(content.question.options[content.question.answer]).toBe('2');
    expect(stored.completed).toEqual({}); expect(stored.attempts).toEqual([]);
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
