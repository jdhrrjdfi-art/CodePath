import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockAiSetup, readStoredProfile } from './onboarding-helpers';
import { executionLanguages } from '../src/content/execution-contract.mjs';
import { firstPythonFlow } from '../src/content/python-course';

const solution = 'print("Привет, мир!")';

async function choosePython(page: Page, others: string[] = []) {
  await mockAiSetup(page);
  await page.goto('/');
  await page.getByRole('button',{name:'Все языки',exact:true}).click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  while(await page.getByRole('button',{name:/Ещё языки/}).count())await page.getByRole('button',{name:/Ещё языки/}).click();
  for (const name of ['Python', ...others]) await page.getByRole('checkbox', { name, exact: true }).check();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await page.getByRole('radio',{name:/Пока без ИИ/}).check();
  await page.getByRole('button',{name:'Продолжить без ИИ',exact:true}).click();
  await page.getByRole('button',{name:'Завершить настройку',exact:true}).click();
  await expect(page.getByRole('article', { name: 'Направление Python', exact: true })).toBeVisible();
}

async function replaceCode(page: Page, language: string, source: string) {
  const editor = page.getByRole('textbox', { name: 'Редактор ' + language, exact: true });
  await editor.focus();
  await editor.press('ControlOrMeta+A');
  await page.keyboard.insertText(source);
  await expect(page.getByRole('status').filter({ hasText: 'Все изменения сохранены' })).toBeVisible();
}
async function openLegacyPythonHistory(page:Page){
  const history=page.getByRole('article',{name:'Направление Python',exact:true}).locator('details.interest-home-links');
  await history.locator('summary').click();
  await history.locator('a[href="#/learn/courses/python-basics"]').click();
}

async function run(page: Page) {
  await page.getByRole('button', { name: 'Запустить', exact: true }).click();
}

async function openPythonPractice(page: Page) {
  await page.goto('/#/learn/python-first-program');
  for (let index = 0; index < firstPythonFlow.steps.length - 1; index++) await page.getByRole('button', { name: 'Далее', exact: true }).click();
  await page.getByRole('button', { name: 'Проверить понимание', exact: true }).click();
  await page.getByRole('radio', { name: 'Привет! в первой строке, 5 во второй', exact: true }).check();
  await page.getByRole('button', { name: 'Ответить', exact: true }).click();
  await page.getByRole('button', { name: 'Перейти к практике', exact: true }).click();
  await page.getByRole('button', { name: 'Пропустить', exact: true }).click();
}

test('legacy lesson remains accessible in history, completes three exercises and resumes saved code', async ({ page, context }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await choosePython(page);
  await expect(page.locator('main')).not.toContainText('HTML');
  expect((await readStoredProfile(page)).selectedCourseId).toBe('python-basics');
  await openLegacyPythonHistory(page);
  await page.getByRole('button', { name: 'Сделать первый шаг', exact: true }).click();
  await page.getByRole('button', { name: 'Далее', exact: true }).click();
  await expect.poll(async () => (await readStoredProfile(page)).lessonLearning?.['python-first-program']?.currentStepId).toBe('execution');
  await page.reload();
  for (let index = 0; index < 2; index++) await page.getByRole('button', { name: 'Далее', exact: true }).click();
  await page.getByRole('button', { name: 'Проверить понимание', exact: true }).click();
  await page.getByRole('radio', { name: 'Сам код, включая print и кавычки', exact: true }).check();
  await page.getByRole('button', { name: 'Ответить', exact: true }).click();
  await expect(page.getByText('Разберём ещё раз', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Перейти к практике', exact: true })).toHaveCount(0);
  await page.getByRole('radio', { name: 'Привет! в первой строке, 5 во второй', exact: true }).check();
  await page.getByRole('button', { name: 'Ответить', exact: true }).click();
  await page.getByRole('button', { name: 'Перейти к практике', exact: true }).click();
  const guide = page.getByRole('complementary', { name: 'Знакомство с редактором', exact: true });
  for (const target of ['files', 'editor', 'run', 'preview', 'check']) {
    await expect(guide).toHaveAttribute('data-guide-step', target);
    await expect(guide).not.toHaveCSS('position', 'fixed');
    if (target !== 'check') await guide.getByRole('button', { name: 'Дальше', exact: true }).click();
  }
  await guide.getByRole('button', { name: 'Начать практику', exact: true }).click();
  await run(page);
  await expect(page.getByRole('log', { name: 'Вывод программы Python' })).toContainText('Привет, друг!');
  expect((await readStoredProfile(page)).attempts).toEqual([]);
  await replaceCode(page, 'python', 'print("Привет мир!")');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.locator('.test-feedback')).toContainText('Проверка пока не пройдена');
  await expect(page.locator('.output-comparison')).toContainText('Привет, мир!');
  await replaceCode(page, 'python', 'print("Привет, мир!", end="")');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Следующее упражнение', exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/python-exercise-success.png', fullPage: true });
  expect((await readStoredProfile(page)).completed).toEqual({});
  await expect(page.getByRole('progressbar', { name: 'Упражнения текущей версии' })).toHaveAttribute('aria-valuenow', '33');
  await page.getByRole('button', { name: 'Следующее упражнение', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Представься', exact: true })).toBeVisible();
  await expect(guide).toHaveCount(0);
  await replaceCode(page, 'python', "name = '李雷'\nprint(name)");
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Представься', exact: true })).toBeVisible();
  await run(page);
  await expect(page.getByRole('log', { name: 'Вывод программы Python' })).toContainText('李雷');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Следующее упражнение', exact: true })).toBeVisible();
  expect((await readStoredProfile(page)).completed).toEqual({});
  await page.getByRole('button', { name: 'К упражнению 1', exact: true }).click();
  await run(page);
  await expect(page.getByRole('log', { name: 'Вывод программы Python' })).toHaveText('Привет, мир!');
  await page.getByRole('button', { name: 'К упражнению 3', exact: true }).click();
  await replaceCode(page, 'python', 'print("Люблю музыку\\nХочу писать игры")');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.locator('.test-feedback')).toContainText('print');
  await expect(page.getByRole('button', { name: 'Вернуться к уроку', exact: true })).toHaveCount(0);
  expect((await readStoredProfile(page)).completed).toEqual({});
  await replaceCode(page, 'python', "say = print\nsay('Люблю музыку')\nsay('Хочу писать игры')");
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.getByText('Три упражнения пройдены', { exact: true })).toBeVisible();
  await expect.poll(async () => (await readStoredProfile(page)).completed['python-first-program']).toBeTruthy();
  await page.goto('/');
  await openLegacyPythonHistory(page);
  await expect(page.getByRole('progressbar', { name: 'Завершение курса' })).toHaveAttribute('aria-valuenow', '33');
  const restored = await context.newPage();
  await page.close();
  await restored.goto('/');
  await openLegacyPythonHistory(restored);
  await restored.locator('.chapter-row').first().click();
  await run(restored);
  await expect(restored.getByRole('log', { name: 'Вывод программы Python' })).toContainText('Хочу писать игры');
  await restored.getByRole('button', { name: 'Теория урока', exact: true }).click();
  await expect(restored.getByRole('dialog', { name: 'Теория урока', exact: true })).toBeVisible();
  expect((await readStoredProfile(restored)).attempts).toHaveLength(5);
  expect(errors).toEqual([]);
});

test('Python, server JavaScript, legacy web and TypeScript retain independent drafts', async ({ page }) => {
  await choosePython(page, ['JavaScript', 'TypeScript']);
  await expect(page.getByRole('article', { name: 'Направление JavaScript', exact: true })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Направление TypeScript', exact: true })).toContainText('Без ИИ');
  await page.goto('/#/playground');
  const openSandbox = (language: string) => page.goto('/#/playground/' + language);
  const executionId='11111111-1111-4111-8111-111111111111';
  await page.route('**/api/tutor/executions', async route => {
    if(route.request().method()==='GET')return route.fulfill({json:{session:'synthetic-session',languages:executionLanguages.map(item=>({...item,available:item.id==='javascript'}))}});
    const body=route.request().postDataJSON();expect(body.language).toBe('javascript');expect(body.files['main.js']).toContain('Отдельный JavaScript');
    return route.fulfill({status:202,json:{id:executionId,receipt:'a'.repeat(72)}});
  });
  await page.route('**/api/tutor/executions/'+executionId, route=>route.fulfill({json:{state:'completed',result:{status:'success',stdout:'Отдельный JavaScript\n',stderr:'',exitCode:0}}}));
  await openSandbox('python');
  await replaceCode(page, 'python', 'print("Отдельный Python")');
  await run(page);
  await expect(page.getByRole('log', { name: 'Вывод программы Python' })).toContainText('Отдельный Python');
  await openSandbox('javascript');
  await replaceCode(page, 'javascript', 'console.log("Отдельный JavaScript");');
  await page.getByRole('button', { name: /^Запустить/ }).click();
  await expect(page.getByText('Отдельный JavaScript', { exact: true })).toBeVisible();
  await openSandbox('web');
  await expect(page.getByRole('heading', { name: 'Веб-песочница', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'script.js', exact: true }).click();
  await replaceCode(page, 'javascript', 'console.log("Прежняя веб-песочница");');
  await page.getByRole('button', { name: /^Запустить/ }).click();
  await expect(page.getByText('Прежняя веб-песочница', { exact: true })).toBeVisible();
  await openSandbox('typescript');
  await expect(page.getByRole('heading', { name: 'TypeScript', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Запустить', exact:true })).toBeDisabled();
  await expect(page.locator('.monaco-editor')).toBeVisible();
  await replaceCode(page, 'typescript', 'const value: number = 7;');
  await expect(page.getByRole('status').filter({ hasText: 'Все изменения сохранены' })).toBeVisible();
  await page.reload();
  await openSandbox('python');
  await run(page);
  await expect(page.getByRole('log', { name: 'Вывод программы Python' })).toContainText('Отдельный Python');
  await openSandbox('javascript');
  await page.getByRole('button',{name:'Запустить',exact:true}).click();
  await expect(page.getByRole('log',{name:'Вывод программы',exact:true})).toContainText('Отдельный JavaScript');
  await openSandbox('web');
  await expect(page.getByText('Прежняя веб-песочница', { exact: true })).toBeVisible();
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  await page.locator('.preferences-step').filter({hasText:'Языки'}).click();
  await page.getByRole('checkbox', { name: 'Python', exact: true }).uncheck();
  await page.getByRole('button', { name: 'Сохранить предпочтения', exact: true }).click();
  await expect.poll(async () => (await readStoredProfile(page)).learningPreferences?.interests.some((interest) => interest.kind === 'language' && interest.languageId === 'python')).toBe(false);
  await page.goto('/#/playground');
  await expect(page.locator('.playground-choices > a')).toHaveCount(20);
  await expect(page.getByRole('navigation',{name:'Языки песочницы'}).getByRole('link',{name:'Python',exact:true})).toBeVisible();
  expect((await readStoredProfile(page)).completed).toEqual({});
});

test('empty preferences offer choice, not an automatically assigned executor', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Выберу позже', exact: true }).click();
  await page.goto('/#/playground');
  await expect(page.getByRole('heading', { name: 'Песочница', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Запустить/ })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: /Редактор/ })).toHaveCount(0);
  await page.getByRole('link', { name: 'Веб-песочница', exact: true }).click();
  await expect(page.frameLocator('iframe').getByRole('heading')).toBeVisible();
});

test('a real infinite loop stops without blocking UI and syntax errors recover on next run', async ({ page }) => {
  await page.goto('/#/playground/python');
  await replaceCode(page, 'python', 'while True:\n    pass');
  await run(page);
  await expect(page.getByRole('status').filter({ hasText: 'Выполняем…' })).toBeVisible();
  await page.getByRole('button', { name: 'Остановить', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Программа остановлена', exact: true })).toBeVisible();
  await expect(page.locator('iframe[title="Изолированный исполнитель Python"]')).toHaveCount(0);
  await replaceCode(page, 'python', 'if True print("сломано")');
  await run(page);
  await expect(page.getByRole('alert', { name: 'Ошибка выполнения Python' })).toContainText('SyntaxError');
  await expect(page.getByRole('alert', { name: 'Ошибка выполнения Python' })).toContainText('правила Python');
  await replaceCode(page, 'python', 'print("Работает снова")');
  await run(page);
  await expect(page.getByRole('log', { name: 'Вывод программы Python' })).toContainText('Работает снова');
  await replaceCode(page, 'python', 'print(previous_value)');
  await run(page);
  await expect(page.getByRole('alert', { name: 'Ошибка выполнения Python' })).toContainText('NameError');
});

test('opaque worker cannot access app storage, DOM or network, including direct JS APIs', async ({ page }) => {
  const probes: string[] = [];
  page.on('request', (request) => { if (request.url().includes('/python-security-probe')) probes.push(request.url()); });
  await page.goto('/#/playground/python');
  const probe = [
    'async def security_check():',
    '    print("origin:", js.location.origin)',
    '    try:', '        js.indexedDB.open("codepath-ai")', '        print("BAD storage")', '    except Exception:', '        print("storage blocked")',
    '    try:', '        await js.fetch("http://127.0.0.1:5173/python-security-probe")', '        print("BAD network")', '    except Exception:', '        print("network blocked")',
    '    print("DOM:", hasattr(js, "document"), "parent:", hasattr(js, "parent"))',
    '    open("/tmp/scratch.txt", "w").write("virtual only")', '    print(open("/tmp/scratch.txt").read())',
  ].join('\n');
  await replaceCode(page, 'python', 'import js; exec(' + JSON.stringify(probe) + '); await security_check(); private_value = 42');
  await run(page);
  const output = page.getByRole('log', { name: 'Вывод программы Python' });
  await expect(output).toContainText('origin: null');
  await expect(output).toContainText('storage blocked');
  await expect(output).toContainText('network blocked');
  await expect(output).toContainText('DOM: False parent: False');
  await expect(output).toContainText('virtual only');
  await expect(output).not.toContainText('BAD');
  expect(probes).toEqual([]);
  await replaceCode(page, 'python', 'print(private_value)');
  await run(page);
  await expect(page.getByRole('alert', { name: 'Ошибка выполнения Python' })).toContainText('NameError');
  await replaceCode(page, 'python', 'print(open("/tmp/scratch.txt").read())');
  await run(page);
  await expect(page.getByRole('alert', { name: 'Ошибка выполнения Python' })).toContainText('FileNotFoundError');
  expect((await page.evaluate(() => indexedDB.databases())).map((database) => database.name)).toContain('codepath-ai');
});

test('load failure can retry and output is bounded without claiming a hard resource limit', async ({ page }) => {
  const wasmRoute = /pyodide\.asm.*\.wasm/;
  await page.route(wasmRoute, (route) => route.request().resourceType() === 'fetch' ? route.fulfill({ status: 503, body: 'Not available' }) : route.continue());
  await page.goto('/#/playground/python');
  await run(page);
  await expect(page.getByRole('alert', { name: 'Ошибка выполнения Python' })).toContainText('Не удалось загрузить Python');
  await page.unroute(wasmRoute);
  await replaceCode(page, 'python', 'print("Загрузка восстановлена")');
  await run(page);
  await expect(page.getByRole('log', { name: 'Вывод программы Python' })).toContainText('Загрузка восстановлена');
  await replaceCode(page, 'python', 'print("x" * 70000)');
  await run(page);
  await expect(page.getByRole('alert', { name: 'Ошибка выполнения Python' })).toContainText('Вывод превысил 64 КиБ');
  expect((await page.getByRole('log', { name: 'Вывод программы Python' }).innerText()).length).toBeLessThanOrEqual(65536);
});

test('Python execution has an actual wall-clock timeout and can run again', async ({ page }) => {
  await page.goto('/#/playground/python');
  await replaceCode(page, 'python', 'while True:\n    pass');
  await run(page);
  await expect(page.getByRole('alert', { name: 'Ошибка выполнения Python' })).toContainText('Выполнение дольше 10 секунд остановлено', { timeout: 25000 });
  await expect(page.getByRole('alert', { name: 'Ошибка выполнения Python' })).toContainText('не лимит памяти или CPU');
  await replaceCode(page, 'python', 'print(6 * 7)');
  await run(page);
  await expect(page.getByRole('log', { name: 'Вывод программы Python' })).toHaveText('42\n');
});

test('Python theory, editor and results adapt to desktop and mobile in both themes', async ({ page }) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#/learn/python-first-program/practice');
  await expect(page).toHaveURL(/python-first-program\/theory$/);
  await openPythonPractice(page);
  for (const theme of ['dark', 'light']) {
    await page.goto('/#/settings');
    await page.getByRole('button', { name: theme === 'dark' ? 'Тёмная' : 'Светлая', exact: true }).click();
    await page.goto('/#/learn/python-first-program/practice');
    await page.setViewportSize({ width: 1440, height: 960 });
    await replaceCode(page, 'python', solution);
    await run(page);
    await expect(page.getByRole('log', { name: 'Вывод программы Python' })).toContainText('Привет, мир!');
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      if (width < 760) await page.getByRole('button', { name: 'Результат', exact: true }).click();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
      await page.screenshot({ path: 'test-results/python-' + theme + '-' + width + '.png', fullPage: true });
      if (width < 760) {
        await page.getByRole('button', { name: 'Мой код', exact: true }).click();
        await expect(page.getByRole('textbox', { name: 'Редактор python' })).toBeVisible();
        await page.getByRole('button', { name: 'Задание', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Твоя цель', exact: true })).toBeVisible();
      }
    }
    await page.getByRole('button', { name: 'Теория урока', exact: true }).click();
    await page.setViewportSize({ width: 320, height: 960 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByRole('dialog', { name: 'Теория урока', exact: true })).toBeVisible();
    await page.getByRole('button',{name:'Вернуться к практике',exact:true}).click();
  }
});
