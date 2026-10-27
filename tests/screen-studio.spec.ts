import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { seedSyntheticProfile, readRecords } from './controls-helpers';
import { exampleScreen } from '../src/content/ui-screen-examples.mjs';
import { createTutorServer } from '../server/app.mjs';
import { appearanceTokens } from '../src/appearance/settings';

async function prepared(page: import('@playwright/test').Page) {
  await seedSyntheticProfile(page);
  await page.goto('/#/screens');
  await page.getByRole('button', { name: 'Открыть пример без ИИ', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Моя учебная мастерская', exact: true })).toBeVisible();
}
async function replaceCode(region: import('@playwright/test').Locator, language: string, source: string) {
  const editor = region.getByRole('textbox', { name: 'Редактор ' + language, exact: true });
  await editor.focus(); await editor.press('ControlOrMeta+A');
  await editor.evaluate((element, source) => { const clipboardData = new DataTransfer(); clipboardData.setData('text/plain', source); element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })); }, source);
}

test('screen blocks run real Python, preserve independent drafts and keep versioned manual edits', async ({ page }) => {
  test.setTimeout(120000);
  await prepared(page);
  const before = await readRecords(page);
  const editor = page.locator('[data-screen-block="code"]'), console = page.locator('[data-screen-block="output"]'), check = page.locator('[data-screen-block="check"]');
  await replaceCode(editor, 'python', 'print("Привет, мир!")');
  await check.getByRole('button', { name: 'Проверить код', exact: true }).click();
  await expect(check.getByRole('status')).toContainText('Вывод совпал с условием');
  await expect(console.getByRole('log')).toContainText('Привет, мир!');
  await page.getByRole('button', { name: 'Редактировать экран', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Редактировать экран', exact: true });
  await dialog.getByLabel('Название экрана', { exact: true }).fill('Мой понятный экран');
  await dialog.getByLabel('Расположение блоков', { exact: true }).selectOption('focus');
  await dialog.getByRole('button', { name: 'Опустить блок: От идеи к работающей программе', exact: true }).click();
  await dialog.getByLabel('Заголовок блока', { exact: true }).fill('Моё понятное условие');
  await dialog.getByRole('button', { name: 'Сохранить версию экрана', exact: true }).click();
  await expect(dialog).toHaveCount(0, { timeout: 60000 });
  await expect(page.getByRole('heading', { name: 'Мой понятный экран', exact: true })).toBeVisible();
  await expect(page.locator('[data-screen-layout]')).toHaveAttribute('data-screen-layout','focus');
  await expect(page.locator('[data-screen-block]').first()).toHaveAttribute('data-screen-block','code');
  await expect(page.getByRole('heading', { name: 'Моё понятное условие', exact: true })).toBeVisible();
  await expect(editor.locator('.monaco-editor')).toContainText('Привет, мир!');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Мой понятный экран', exact: true })).toBeVisible();
  const versions = page.getByLabel('Версия экрана', { exact: true });
  const original = await versions.locator('option').first().getAttribute('value');
  await versions.selectOption(original!);
  await expect(page.getByRole('heading', { name: 'Моя учебная мастерская', exact: true })).toBeVisible();
  await expect(editor.locator('.monaco-editor')).toContainText('Привет, мир!');
  const after = await readRecords(page);
  expect(after.profile.local).toEqual(before.profile.local);
  expect(after.drafts['source:python:python-first-program:exercise-v2:change-greeting']).toEqual(before.drafts['source:python:python-first-program:exercise-v2:change-greeting']);
});

test('trace records actual algorithm states and object references; generated mini-app handlers really run', async ({ page }) => {
  test.setTimeout(120000); await prepared(page);
  const trace = page.locator('[data-screen-block="trace"]');
  await trace.getByRole('button', { name: 'Записать выполнение Python', exact: true }).click();
  await expect(trace.locator('.screen-trace')).toBeVisible({ timeout: 60000 });
  for (let step = 0; step < 5; step++) await trace.getByRole('button', { name: 'Следующий шаг', exact: true }).click();
  await expect(trace.locator('table')).toContainText('numbers');
  await expect(trace.locator('table')).toContainText('list');
  await trace.getByRole('button', { name: 'Воспроизвести', exact: true }).click();
  await expect(trace.getByRole('button', { name: 'Пауза', exact: true })).toBeVisible();
  await trace.getByRole('button', { name: 'Пауза', exact: true }).click();
  await trace.getByText('Вывод программы', { exact: true }).click();
  await expect(trace.getByText('[1, 2, 3]', { exact: true })).toBeVisible();
  const mini = page.locator('[data-screen-block="miniapp"]');
  const frame = mini.frameLocator('iframe[title="Изолированный результат программы"]');
  await frame.getByRole('button', { name: 'Добавить один', exact: true }).click();
  await expect(frame.locator('#count')).toHaveText('1');
  await frame.getByRole('button', { name: 'Добавить один', exact: true }).click();
  await expect(frame.locator('#count')).toHaveText('2');
});

test('CSS exercise changes the actual CodePath learning surface, checks computed styles and rejects global CSS', async ({ page }) => {
  test.setTimeout(90000); await prepared(page);
  const region = page.locator('[data-screen-block="interface"]');
  await replaceCode(region, 'css', '.screen-action { border-radius: 16px; }\n.screen-title { font-size: 24px; color: var(--accent); }\n.screen-block { padding: 24px; grid-column: auto; }\n.screen-block-grid { grid-template-columns: 1fr; }');
  await region.getByRole('button', { name: 'Применить и проверить CSS', exact: true }).click();
  await expect(region.getByRole('status').filter({ hasText: 'Стиль применён, проверка пройдена' })).toBeVisible();
  await expect(page.locator('.screen-title')).toHaveCSS('font-size','24px');
  await expect(page.locator('.screen-canvas .screen-action').first()).toHaveCSS('border-top-left-radius','16px');
  await expect(page.locator('.screen-block').first()).toHaveCSS('padding-top','24px');
  expect(await page.locator('.screen-block-grid').evaluate(element => getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length)).toBe(1);
  await replaceCode(region, 'css', 'body { font-size: 24px; }');
  await region.getByRole('button', { name: 'Применить и проверить CSS', exact: true }).click();
  await expect(region.getByRole('alert')).toContainText('Используй только');
  await expect(page.locator('.screen-title')).toHaveCSS('font-size','24px');
  await expect(region.getByRole('status').filter({hasText:'Все изменения сохранены'})).toBeVisible();
  await page.reload();
  await expect(page.locator('.screen-title')).toHaveCSS('font-size','24px');
  await expect(region.locator('.monaco-editor')).toContainText('body');
  await page.getByRole('button',{name:'Сбросить учебный CSS',exact:true}).click();
  await expect(page.locator('.screen-title')).toHaveCSS('font-size','28px');
  await expect(region.locator('.monaco-editor')).toContainText('body');
});

test('AI creates and adapts a versioned screen through protected real HTTP with no learner source in its request', async ({ page }, testInfo) => {
  test.setTimeout(150000);
  const contexts: any[] = [];
  const server = createTutorServer({ origin: new URL(testInfo.project.use.baseURL as string).origin, provider: { kind: 'local', respond: async (context: any) => {
    contexts.push(context);
    const spec = exampleScreen(), mode = context.screenRequest.mode;
    spec.title = mode === 'create' ? 'Экран от контролируемой модели' : mode === 'adapt' ? 'Экран после адаптации' : mode === 'miniapp' ? 'Счётчик от модели' : 'Экран по моей команде';
    spec.layout = mode === 'create' ? 'lesson' : mode === 'edit' ? 'dashboard' : 'focus';
    if (mode === 'miniapp') spec.blocks = spec.blocks.filter((block: any) => block.type === 'text' || block.type === 'miniapp');
    return spec;
  } } });
  await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve));
  const base = 'http://127.0.0.1:' + (server.address() as {port:number}).port;
  try {
    await page.route(/\/api\/tutor(?:\/status)?$/, async route => { const response = await route.fetch({ url: base + new URL(route.request().url()).pathname }); await route.fulfill({ response }); });
    await seedSyntheticProfile(page); await page.goto('/#/screens');
    await page.getByRole('button', { name: 'Создать экран с ИИ', exact: true }).click();
    let dialog = page.getByRole('dialog', { name: 'Создать экран с ИИ', exact: true });
    await dialog.getByLabel('Что нужно на экране?', { exact: true }).fill('Урок про print, схема и практика');
    await dialog.getByRole('button', { name: 'Получить предложение', exact: true }).click();
    await expect(dialog.getByRole('heading', { name: 'Экран от контролируемой модели', exact: true })).toBeVisible({ timeout: 60000 });
    await dialog.getByRole('button', { name: 'Применить экран', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await replaceCode(page.locator('[data-screen-block="code"]'), 'python', 'print("PRIVATE_STUDENT_DRAFT")');
    await page.locator('[data-screen-block="check"]').getByRole('button', { name: 'Проверить код', exact: true }).click();
    await expect(page.locator('[data-screen-block="check"]').getByRole('status')).toContainText('Проверка не пройдена');
    await page.getByRole('button', { name: 'Подстроить под меня', exact: true }).click();
    dialog = page.getByRole('dialog', { name: 'Подстроить под меня', exact: true });
    await dialog.getByRole('button', { name: 'Получить предложение', exact: true }).click();
    await expect(dialog.getByRole('heading', { name: 'Экран после адаптации', exact: true })).toBeVisible({ timeout: 60000 });
    expect(contexts[1].screenRequest.facts).toEqual({ checks: 1, passed: 0, failed: 1, quizMatches: 0 });
    expect(JSON.stringify(contexts)).not.toContain('PRIVATE_STUDENT_DRAFT');
    expect(contexts[1].screenRequest.previous.blocks.every((block: any) => !block.code && !block.markup && !block.style)).toBe(true);
    await dialog.getByRole('button', { name: 'Применить экран', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Экран после адаптации', exact: true })).toBeVisible();
    await expect(page.locator('[data-screen-layout]')).toHaveAttribute('data-screen-layout','focus');
    await expect(page.locator('[data-screen-block="code"] .monaco-editor')).toContainText('PRIVATE_STUDENT_DRAFT');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Экран после адаптации', exact: true })).toBeVisible();
    await expect(page.getByLabel('Версия экрана', { exact: true }).locator('option')).toHaveCount(2);
    await page.getByRole('button', { name: 'Изменить с ИИ', exact: true }).click();
    dialog = page.getByRole('dialog', { name: 'Изменить с ИИ', exact: true });
    await dialog.getByLabel('Что нужно на экране?', { exact: true }).fill('Размести карточки рядом и обнови заголовок');
    await dialog.getByRole('button', { name: 'Получить предложение', exact: true }).click();
    await expect(dialog.getByRole('heading', { name: 'Экран по моей команде', exact: true })).toBeVisible({ timeout: 60000 });
    await dialog.getByRole('button', { name: 'Применить экран', exact: true }).click();
    await expect(page.locator('[data-screen-layout]')).toHaveAttribute('data-screen-layout','dashboard');
    expect(contexts[2].screenRequest.mode).toBe('edit');
    expect(JSON.stringify(contexts)).not.toContain('PRIVATE_STUDENT_DRAFT');
    await page.goto('/#/screens');
    await page.getByRole('button', { name: 'Создать мини-приложение с ИИ', exact: true }).click();
    dialog = page.getByRole('dialog', { name: 'Создать мини-приложение с ИИ', exact: true });
    await dialog.getByLabel('Что нужно на экране?', { exact: true }).fill('Интерактивный счётчик для изучения переменных');
    await dialog.getByRole('button', { name: 'Получить предложение', exact: true }).click();
    await expect(dialog.getByRole('heading', { name: 'Счётчик от модели', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Применить экран', exact: true }).click();
    const mini = page.locator('[data-screen-block="miniapp"]');
    const frame = mini.frameLocator('iframe[title="Изолированный результат программы"]');
    await frame.getByRole('button', { name: 'Добавить один', exact: true }).click();
    await expect(frame.locator('#count')).toHaveText('1');
    expect(contexts[3].screenRequest.mode).toBe('miniapp');
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});

test('chart and diagram controls are interactive; a quiz match stays separate from real code checks', async ({ page }) => {
  await prepared(page);
  const before = await readRecords(page);
  const chart = page.locator('[data-screen-block="chart"]');
  await chart.getByRole('spinbutton', { name: 'Значение: Третья попытка', exact: true }).fill('9');
  await expect(chart.locator('svg')).toContainText('9');
  const diagram = page.locator('[data-screen-block="diagram"]');
  await diagram.getByRole('button', { name: 'Следующий шаг', exact: true }).click();
  await expect(diagram.locator('[aria-current="step"]')).toContainText('Обработать данные');
  const quiz = page.locator('[data-screen-block="quiz"]');
  await quiz.getByRole('radio', { name: 'Выводит значение', exact: true }).check();
  await quiz.getByRole('button', { name: 'Проверить ответ', exact: true }).click();
  await expect(quiz.getByRole('status')).toContainText('Ответ совпал с ключом автора');
  await expect.poll(async () => page.evaluate(async () => { const {loadScreenLibrary} = await import('/src/storage/database.ts'); return (await loadScreenLibrary()).screens[0].facts; })).toEqual({checks:0,passed:0,failed:0,quizMatches:1});
  expect((await readRecords(page)).profile.local).toEqual(before.profile.local);
});

test('an incorrect model reference is rejected by real Python before any screen is saved', async ({ page }, testInfo) => {
  test.setTimeout(90000);
  const spec = exampleScreen();
  spec.blocks = spec.blocks.filter((block: any) => ['editor','console','tests'].includes(block.type));
  spec.blocks.find((block: any) => block.type === 'tests')!.code = 'print("Неверный эталон")';
  const server = createTutorServer({origin:new URL(testInfo.project.use.baseURL as string).origin,provider:{kind:'local',respond:async()=>spec}});
  await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve));
  const base = 'http://127.0.0.1:' + (server.address() as {port:number}).port;
  try {
    await page.route(/\/api\/tutor(?:\/status)?$/, async route => { const response = await route.fetch({url:base + new URL(route.request().url()).pathname}); await route.fulfill({response}); });
    await seedSyntheticProfile(page); await page.goto('/#/screens');
    await page.getByRole('button',{name:'Создать экран с ИИ',exact:true}).click();
    const dialog = page.getByRole('dialog',{name:'Создать экран с ИИ',exact:true});
    await dialog.getByLabel('Что нужно на экране?',{exact:true}).fill('Проверяемый урок Python');
    await dialog.getByRole('button',{name:'Получить предложение',exact:true}).click();
    await expect(dialog.getByRole('alert')).toContainText('не прошёл настоящий Python', {timeout:60000});
    await expect(dialog.getByRole('button',{name:'Применить экран',exact:true})).toHaveCount(0);
    expect(await page.evaluate(async()=>{const {loadScreenLibrary}=await import('/src/storage/database.ts');return (await loadScreenLibrary()).screens.length;})).toBe(0);
  } finally {server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
});

test('screen blocks and constructor remain accessible and fit both themes at narrow widths', async ({ page }) => {
  test.setTimeout(120000); await prepared(page);
  const url = page.url();
  for (const theme of ['dark','light']) {
    await page.goto('/#/settings'); await page.getByRole('button', { name: theme === 'dark' ? 'Тёмная' : 'Светлая', exact: true }).click();
    await page.goto(url);
    await expect(page.locator('.screen-block-editor .monaco-editor')).toBeVisible();
    await expect(page.locator('.screen-block-interface .monaco-editor')).toBeVisible();
    await expect(page.locator('.screen-block-miniapp').frameLocator('iframe').getByRole('button', { name: 'Добавить один', exact: true })).toBeVisible();
    for (const width of [1440,390,320]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.locator('.screen-block-grid')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const audit = await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
      expect(audit.violations.map(item => ({id:item.id,targets:item.nodes.map(node=>node.target)}))).toEqual([]);
      await page.evaluate(() => scrollTo(0,0));
      await page.screenshot({ path: 'test-results/screen-' + theme + '-' + width + '.png', fullPage: true, animations: 'disabled' });
    }
  }
});

test('generated surfaces inherit fonts, palette and motion and produce real opt-in audio while typing stays silent', async ({ page }) => {
  test.setTimeout(120000);
  await page.addInitScript(() => {
    const probe = { starts: 0, active: 0, peak: 0 };
    (window as any).__screenAudio = probe;
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      observed = false;
      createGain() {
        const node = super.createGain();
        if (!this.observed) {
          this.observed = true; const analyser = super.createAnalyser(), sink = super.createGain(); sink.gain.value = 0;
          node.connect(analyser); analyser.connect(sink); sink.connect(this.destination);
          const data = new Float32Array(analyser.fftSize);
          setInterval(() => { analyser.getFloatTimeDomainData(data); for (const value of data) probe.peak = Math.max(probe.peak,Math.abs(value)); }, 10);
        }
        return node;
      }
      createBufferSource() {
        const node = super.createBufferSource(), start = node.start.bind(node);
        node.start = (...args) => { probe.starts++; probe.active++; node.addEventListener('ended',()=>probe.active--,{once:true}); start(...args); };
        return node;
      }
    };
    const animate = Element.prototype.animate;
    (window as any).__screenMotion = [];
    Element.prototype.animate = function(frames,options) { const animation = animate.call(this,frames,options); (window as any).__screenMotion.push({target:this.getAttribute('data-screen-block'),animation}); return animation; };
  });
  await prepared(page); const url = page.url();
  await page.goto('/#/settings');
  await page.getByRole('button',{name:'Небо',exact:true}).click();
  await page.getByRole('button',{name:'Шрифт: Manrope',exact:true}).click();
  await page.getByRole('button',{name:'Анимации: Пружинный',exact:false}).click();
  await page.getByRole('checkbox',{name:'Нажатия и переключения',exact:true}).check();
  await page.getByRole('switch',{name:'Звуки интерфейса',exact:true}).click();
  await page.goto(url);
  await expect(page.locator('.screen-title')).toHaveCSS('font-family',/CodePath Manrope/);
  const accent = appearanceTokens('light','sky')['--accent'];
  const rgb = 'rgb(' + accent.slice(1).match(/../g)!.map(value=>parseInt(value,16)).join(', ') + ')';
  await expect(page.locator('.screen-chart rect').first()).toHaveCSS('fill',rgb);
  await page.locator('[data-screen-block="chart"]').scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() => (window as any).__screenMotion.some((item: any)=>item.target==='chart'&&item.animation.id==='codepath-item'))).toBe(true);
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(page.locator('html')).toHaveAttribute('data-motion','off');
  const region = page.locator('[data-screen-block="code"]');
  const editor = region.getByRole('textbox',{name:'Редактор python',exact:true});
  await editor.focus(); await editor.press('ControlOrMeta+End');
  await expect.poll(() => page.evaluate(() => (window as any).__screenAudio.active)).toBe(0);
  const starts = await page.evaluate(() => (window as any).__screenAudio.starts);
  await page.keyboard.insertText(' # silent'); await page.waitForTimeout(150);
  expect(await page.evaluate(() => (window as any).__screenAudio.starts)).toBe(starts);
  await page.evaluate(() => { (window as any).__screenAudio.peak=0; });
  await region.getByRole('button',{name:'Запустить',exact:true}).click();
  await expect.poll(() => page.evaluate(() => (window as any).__screenAudio.starts)).toBeGreaterThan(starts);
  await expect.poll(() => page.evaluate(() => (window as any).__screenAudio.peak)).toBeGreaterThan(.0001);
  await expect(page.locator('[data-screen-block="output"]').getByRole('log')).toContainText('Привет!');
  await page.goto('/#/settings'); await page.getByRole('switch',{name:'Звуки интерфейса',exact:true}).click();
  await page.goto(url); const muted = await page.evaluate(() => (window as any).__screenAudio.starts);
  await region.getByRole('button',{name:'Запустить',exact:true}).click();
  await expect(page.locator('[data-screen-block="output"]').getByRole('log')).toContainText('Привет!');
  expect(await page.evaluate(() => (window as any).__screenAudio.starts)).toBe(muted);
});
