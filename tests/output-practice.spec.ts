import { expect, test } from '@playwright/test';
import { createTutorServer } from '../server/app.mjs';
import { readStoredProfile } from './onboarding-helpers';

test('generated beginner print exercises use real stdout, retain history and never accept a missing final newline', async ({ page }, testInfo) => {
  test.setTimeout(120000);
  const curriculum = { title: 'Первый вывод Python', summary: 'Controlled model fixture; Python execution is real.', modules: [{ id: 'printing', title: 'Вывод текста', parentId: null }], nodes: [{ id: 'print-intro', moduleId: 'printing', title: 'Первый print', outcome: 'Выводить текст через print.', prerequisites: [] }] };
  const wire = { title: 'Первый print', sections: [
    { id: 'text', title: 'Текст', body: 'Текст записывается в кавычках.', example: 'print("Привет!")', explanation: 'Кавычки ограничивают текст.' },
    { id: 'newline', title: 'Перевод строки', body: 'Обычный print добавляет перевод строки.', example: 'print("Ещё строка")', explanation: 'Каждый вызов заканчивает строку.' },
  ], question: { prompt: 'Untrusted model quiz', options: ['duplicate', 'duplicate'], answer: 99, explanation: 'Not used for grading.' }, sources: [], practice: { kind: 'python-output', lines: ['Привет!'] } };
  let requests = 0;
  const server = createTutorServer({ origin: new URL(testInfo.project.use.baseURL as string).origin, provider: { kind: 'local', respond: async (context: { intent: string }) => { requests++; return context.intent === 'curriculum-plan' ? curriculum : wire; } } });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
  try {
    await page.route(/\/api\/tutor(?:\/status|\/jobs\/[a-f0-9-]+)?$/, async route => { const response = await route.fetch({ url: base + new URL(route.request().url()).pathname }); await route.fulfill({ response }); });
    await page.goto('/#/settings');
    await page.evaluate(async () => {
      const { createProfile, saveProfile } = await import('/src/storage/database.ts');
      await saveProfile({ ...createProfile(), selectedCourseId: 'python-basics', learningPreferences: { version: 1, interests: [{ kind: 'language', languageId: 'python' }], dailyGoal: null, onboarding: { status: 'completed', at: '2026-10-26T10:00:00Z' } } });
    });
    await page.reload(); await page.goto('/#/studio?language=python');
    await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).check();
    await page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true }).uncheck();
    await page.getByRole('button', { name: 'Создать программу с ИИ', exact: true }).click();
    await page.getByRole('button', { name: 'Принять программу', exact: true }).click();
    await page.getByRole('link', { name: 'Открыть тему', exact: true }).click();
    await page.getByRole('button', { name: 'Создать материал с ИИ', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Задания персональной темы', exact: true })).toBeVisible({ timeout: 60000 });
    await page.locator('.dynamic-activity-navigation button').nth(3).click();
    await expect(page.getByText('Нужен точный вывод:', { exact: true })).toBeVisible();
    await expect(page.getByText(/solve\(/)).toHaveCount(0);
    const editor = page.getByRole('textbox', { name: 'Редактор python', exact: true });
    const write = async (text: string) => {
      await editor.focus(); await editor.press('ControlOrMeta+A');
      await editor.evaluate((element, source) => { const clipboardData = new DataTransfer(); clipboardData.setData('text/plain', source); element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })); }, text);
    };
    await write('print("Привет!", end="")');
    await page.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(page.getByText(/^Вывод отличается от условия\. Сравни текст и переносы строк\.?$/)).toBeVisible();
    await write('print("Привет!")');
    await page.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(page.getByText(/^Вывод совпал с условием\.?$/)).toBeVisible();
    const before = await readStoredProfile(page), program = Object.values(before.dynamicLearning!.programs)[0];
    const attempts = program.progress['print-intro'].activities!.entries['repair-output'].attempts;
    expect(attempts.map(attempt => attempt.passed)).toEqual([false, true]);
    expect(attempts[0].check!.rows[0].actual).toBe('Привет!');
    expect(attempts[1].check!.rows[0].actual).toBe('Привет!\n');
    expect(program.progress['print-intro'].activities!.completedAt).toBeUndefined();
    await page.reload();
    await expect(page.getByText(/^Вывод совпал с условием\.?$/)).toBeVisible();
    await expect(page.locator('.monaco-editor')).toContainText('Привет!');
    const savedCode = await page.evaluate(async ({ programId, materialId }) => {
      const { loadSourceDraft } = await import('/src/storage/database.ts');
      return (await loadSourceDraft('python', 'dynamic:' + programId + ':print-intro:' + materialId + ':activity-v1:repair-output'))?.source;
    }, { programId: program.id, materialId: program.materials['print-intro'] });
    expect(savedCode).toBe('print("Привет!")');
    expect((await readStoredProfile(page)).dynamicLearning).toEqual(before.dynamicLearning);
    expect(requests).toBe(2);
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
