import { expect, test, type Page } from '@playwright/test';
import { seedSyntheticProfile, readRecords } from './controls-helpers';
import { mkdir } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
test.beforeAll(async () => { await mkdir('artifacts/typing-motion', { recursive: true }); });

test('native erasing reverses the same effect and keeps rapid deletions independent',async({page})=>{
  await open(page);
  const input=page.getByRole('textbox',{name:'Попробовать анимацию букв',exact:true});
  await input.fill('abc');await input.blur();await input.focus();await input.press('End');
  await trackLiveLetters(page);await input.press('Backspace');await input.press('Backspace');
  await expect(input).toHaveValue('a');
  await expect(page.locator('.typing-erasing-glyph')).toHaveText(['c','b']);
  expect(await page.evaluate(()=>(window as any).liveLetters.every(({animation}:any)=>animation.effect.getTiming().duration===660&&animation.effect.getTiming().delay===0))).toBe(true);
  expect(await page.evaluate(()=>(window as any).liveLetters.map(({animation,node}:any)=>({direction:animation.effect.getTiming().direction,connected:node.isConnected,state:animation.playState})))).toEqual([0,1].map(()=>({direction:'reverse',connected:true,state:'paused'})));
  await page.evaluate(()=>(window as any).liveLetters.forEach(({animation}:any)=>animation.play()));
  await expect(page.locator('.typing-erasing-glyph')).toHaveCount(0);
  expect(await input.evaluate((element:HTMLInputElement)=>element.selectionStart)).toBe(1);
});

test('Monaco erasing plays the selected letter effect in reverse',async({page})=>{
  await open(page);await page.goto('/#/playground/python');
  const input=page.getByRole('textbox',{name:'Редактор python',exact:true});
  await input.focus();await input.press('ControlOrMeta+A');await page.keyboard.insertText('abc');await input.press('Escape');
  await input.blur();await input.focus();await input.press('ControlOrMeta+End');await trackLiveLetters(page);
  await input.press('Backspace');await input.press('Backspace');
  await expect(page.locator('.typing-erasing-glyph')).toHaveText(['c','b']);
  expect(await page.evaluate(()=>(window as any).liveLetters.map(({animation}:any)=>animation.effect.getTiming().direction))).toEqual(['reverse','reverse']);
  await page.evaluate(()=>(window as any).liveLetters.forEach(({animation}:any)=>animation.play()));
  await expect(page.locator('.typing-erasing-glyph')).toHaveCount(0);
});

async function trackLiveLetters(page: Page) {
  await page.evaluate(()=>{
    const native=Element.prototype.animate;
    (window as any).liveLetters=[];
    Element.prototype.animate=function(frames,options){
      const animation=native.call(this,frames,options);
      if(this.classList.contains('typing-glyph')){
        animation.pause();animation.currentTime=80;
        (window as any).liveLetters.push({animation,node:this});
      }
      return animation;
    };
  });
}

test('rapid native typing keeps every earlier letter animation alive',async({page})=>{
  await open(page);await trackLiveLetters(page);
  const input=page.getByRole('textbox',{name:'Попробовать анимацию букв',exact:true});
  await input.pressSequentially('abc',{delay:35});
  await expect(page.locator('.typing-glyph')).toHaveCount(3);
  expect(await page.evaluate(()=>(window as any).liveLetters.map(({animation,node}:any)=>({text:node.textContent,connected:node.isConnected,state:animation.playState,time:animation.currentTime})))).toEqual(['a','b','c'].map(text=>({text,connected:true,state:'paused',time:80})));
  await input.press('Home');await input.pressSequentially('x');
  await page.evaluate(()=>document.documentElement.setAttribute('data-typing-style',document.documentElement.getAttribute('data-typing-style')!));
  await expect(page.locator('.typing-glyph')).toHaveText(['x','a','b','c']);
  await page.evaluate(()=>(window as any).liveLetters.forEach(({animation}:any)=>animation.play()));
  await expect(input).not.toHaveClass(/typing-native-masked/);
  await expect(input).toHaveValue('xabc');
});

test('rapid Monaco typing keeps independent tracked letter animations',async({page})=>{
  await open(page);await page.goto('/#/playground/python');
  const input=page.getByRole('textbox',{name:'Редактор python',exact:true});
  await input.focus();await input.press('ControlOrMeta+A');await input.press('Backspace');await input.press('Escape');
  await trackLiveLetters(page);await page.keyboard.type('abc',{delay:45});
  await expect(page.locator('.typing-code-glyph')).toHaveCount(3);
  expect(await page.evaluate(()=>(window as any).liveLetters.map(({animation,node}:any)=>({text:node.textContent,connected:node.isConnected,state:animation.playState})))).toEqual(['a','b','c'].map(text=>({text,connected:true,state:'paused'})));
  await page.evaluate(()=>(window as any).liveLetters.forEach(({animation}:any)=>animation.play()));
  await expect(page.locator('.typing-code-glyph')).toHaveCount(0);
  await expect(page.locator('.typing-code-masked')).toHaveCount(0);
});

async function open(page: Page) {
  await seedSyntheticProfile(page); await page.goto('/#/settings');
  await page.getByRole('textbox', { name: 'Попробовать анимацию букв', exact: true }).focus();
}
async function freezeNewGlyphs(page: Page) {
  await page.evaluate(() => {
    const native = Element.prototype.animate;
    (window as any).typingFrames = [];
    Element.prototype.animate = function(frames, options) {
      const animation = native.call(this, frames, options);
      if (this.classList.contains('typing-glyph')) {
        animation.pause(); animation.currentTime = 60;
        (window as any).typingFrames.push(frames);
      }
      return animation;
    };
  });
}

test('all four styles animate real letters in both themes and persist independently', async ({ page }) => {
  await open(page); const before = await readRecords(page); await freezeNewGlyphs(page);
  const input = page.getByRole('textbox', { name: 'Попробовать анимацию букв', exact: true });
  const frames: string[] = [];
  for (const theme of ['Светлая', 'Тёмная']) {
    await page.getByRole('button', { name: theme, exact: true }).click();
    for (const title of ['Размытие', 'Проявление', 'Лёгкий взлёт', 'Световой след']) {
      await page.getByRole('button', { name: title }).click();
      await input.fill(''); await input.pressSequentially('Ж');
      await expect(page.locator('.typing-glyph:not(.typing-erasing-glyph)')).toHaveText('Ж');
      await expect(input).toHaveValue('Ж');
      await expect(input).toHaveCSS('-webkit-text-fill-color', 'rgba(0, 0, 0, 0)');
      const glyph = page.locator('.typing-glyph:not(.typing-erasing-glyph)');
      const computed = await glyph.evaluate(node => { const s = getComputedStyle(node); return { opacity: s.opacity, filter: s.filter, transform: s.transform, shadow: s.textShadow }; });
      frames.push(JSON.stringify(computed));
      expect(Number(computed.opacity)).toBeGreaterThan(0);
      await page.locator('section[aria-label="Появление букв"]').screenshot({ path: 'artifacts/typing-motion/' + (theme === 'Светлая' ? 'light' : 'dark') + '-' + frames.length + '.png' });
      await page.getByRole('heading', { name: 'Ваше пространство', exact: true }).click();
      await expect(input).not.toHaveClass(/typing-native-masked/);
    }
  }
  expect(new Set(frames.slice(0, 4)).size).toBe(4);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Световой след' })).toHaveAttribute('aria-pressed', 'true');
  const after = await readRecords(page);
  expect(after.drafts).toEqual(before.drafts);
  expect(after.profile.local).toMatchObject({ completed: (before.profile.local as any).completed });
});

test('off, reduced motion, selection and navigation immediately restore native ink', async ({ page }) => {
  await open(page); await freezeNewGlyphs(page);
  const input = page.getByRole('textbox', { name: 'Попробовать анимацию букв', exact: true });
  await input.pressSequentially('x'); await expect(page.locator('.typing-glyph')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.typing-motion-layer')).toHaveCount(0);
  await expect(input).not.toHaveClass(/typing-native-masked/);
  await input.pressSequentially('y'); await expect(page.locator('.typing-motion-layer')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'Без анимации букв', exact: true }).click();
  await input.pressSequentially('z'); await expect(page.locator('.typing-motion-layer')).toHaveCount(0);
  await page.getByRole('button', { name: 'Размытие' }).click();
  await input.pressSequentially('a'); await input.press('ControlOrMeta+A');
  await expect(input).not.toHaveClass(/typing-native-masked/);
  await input.press('End'); await input.pressSequentially('b');
  await page.goto('/#/playground/python'); await expect(page.locator('.typing-motion-layer')).toHaveCount(0);
});

test('Monaco animates inserted code glyphs without moving its box or losing undo and execution', async ({ page }) => {
  await open(page); await page.goto('/#/playground/python'); await freezeNewGlyphs(page);
  const input = page.getByRole('textbox', { name: 'Редактор python', exact: true });
  await input.focus(); await input.press('ControlOrMeta+A'); await page.keyboard.insertText('print("ok")');
  await input.press('Escape'); await input.press('ControlOrMeta+End');
  await input.blur(); await expect(page.locator('.typing-code-glyph')).toHaveCount(0);
  await input.focus(); await input.press('ControlOrMeta+End');
  const box = await page.locator('.monaco-editor').boundingBox();
  await page.keyboard.type('#');
  await expect(page.locator('.typing-code-glyph')).toHaveText('#');
  await expect(page.locator('.typing-code-masked').first()).toHaveCSS('opacity', '0');
  expect(await page.locator('.monaco-editor').boundingBox()).toEqual(box);
  await expect(page.locator('.typing-code-glyph')).toHaveCSS('font-size', '18px');
  expect(await page.locator('.typing-code-glyph').evaluate(node => getComputedStyle(node).fontFamily)).toBe(await page.locator('.view-lines').first().evaluate(node => getComputedStyle(node).fontFamily));
  await page.screenshot({ path: 'artifacts/typing-motion/monaco.png' });
  await input.press('ControlOrMeta+Z'); await expect(page.locator('.typing-code-glyph')).toHaveCount(0);
  await page.getByRole('button', { name: 'Запустить', exact: true }).click();
  await expect(page.getByRole('log', { name: 'Вывод программы Python' })).toContainText('ok');
});

test('page scrolling and editor settings cancel code ink without leaving hidden tokens', async ({ page }) => {
  await open(page); await page.goto('/#/playground/python'); await freezeNewGlyphs(page);
  const input = page.getByRole('textbox', { name: 'Редактор python', exact: true });
  await input.focus(); await input.press('ControlOrMeta+A'); await page.keyboard.type('x');
  await expect(page.locator('.typing-code-glyph')).toBeVisible();
  await page.evaluate(() => document.dispatchEvent(new Event('scroll')));
  await expect(page.locator('.typing-code-glyph')).toHaveCount(0);
  await expect(page.locator('.typing-code-masked')).toHaveCount(0);
});

test('native Android textarea preserves composition, caret, fast input and saved source', async ({ browser }) => {
  const context = await browser.newContext({ userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 CodePathAndroidApp/1', viewport: { width: 390, height: 844 } });
  const page = await context.newPage(); await seedSyntheticProfile(page);
  await page.goto('/#/playground/python'); await freezeNewGlyphs(page);
  const input = page.getByRole('textbox', { name: 'Редактор python', exact: true });
  await input.fill(''); await input.dispatchEvent('compositionstart');
  await input.fill('привет');
  await expect(input).not.toHaveClass(/typing-native-masked/);
  await expect(page.locator('.typing-glyph')).toHaveCount(0);
  await input.dispatchEvent('compositionend', { data: 'привет' });
  await expect(page.locator('.typing-glyph')).toHaveText(['п', 'р', 'и', 'в', 'е', 'т']);
  await expect(input).toHaveValue('привет');
  const glyph = page.locator('.typing-glyph').first();
  await expect(glyph).toBeVisible();
  const positions = await glyph.evaluate(element => {
    const animation = element.getAnimations()[0];
    animation.pause();
    animation.currentTime = 1;
    const x = element.getBoundingClientRect().left;
    animation.currentTime = Number(animation.effect!.getTiming().duration) - 1;
    return [x, element.getBoundingClientRect().left];
  });
  expect(Math.abs(positions[0] - positions[1])).toBeLessThan(0.5);
  await input.press('Escape'); await input.fill('print("быстрый ввод")');
  await expect.poll(async () => (await readRecords(page)).drafts['source:python:playground']).toMatchObject({ source: 'print("быстрый ввод")' });
  expect(await input.evaluate((field: HTMLTextAreaElement) => field.selectionStart)).toBe('print("быстрый ввод")'.length);
  await input.press('ControlOrMeta+A'); await expect(input).not.toHaveClass(/typing-native-masked/);
  await page.reload(); await expect(input).toHaveValue('print("быстрый ввод")');
  await context.close();
});

test('settings fit narrow screens, remain keyboard accessible and pass axe', async ({ page }) => {
  await open(page);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const section = page.locator('section[aria-label="Появление букв"]');
    await section.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const button of await section.locator('button').all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  const button = page.getByRole('button', { name: 'Лёгкий взлёт' });
  await button.focus(); await button.press('Enter');
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  expect((await new AxeBuilder({ page }).include('section[aria-label="Появление букв"]').withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([]);
});

test('letters finish cleanly and textarea wrapping, long paste, deletion and password stay native', async ({ page }) => {
  await open(page);
  const input = page.getByRole('textbox', { name: 'Попробовать анимацию букв', exact: true });
  await input.pressSequentially('Abc');
  await expect(page.locator('.typing-motion-layer')).toHaveCount(0, { timeout: 2000 });
  await expect(input).not.toHaveClass(/typing-native-masked/);
  await input.fill('a'.repeat(200)); await expect(page.locator('.typing-motion-layer')).toHaveCount(0);
  await input.press('Backspace'); await expect(page.locator('.typing-motion-layer')).toHaveCount(0);
  await input.evaluate(field => { field.setAttribute('type', 'password'); });
  await input.pressSequentially('private'); await expect(page.locator('.typing-motion-layer')).toHaveCount(0);
  await input.evaluate(field => { field.setAttribute('type', 'text'); });
});

test('custom topics animate through the global listener and save normally', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  await freezeNewGlyphs(page);
  const field = page.getByRole('textbox', { name: 'Название', exact: true });
  await field.pressSequentially('Задачи');
  await expect(page.locator('.typing-insert-overlay').first()).toBeVisible();
  await expect(field).toHaveValue('Задачи');
  await page.getByRole('button', { name: 'Добавить', exact: true }).click();
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect.poll(async () => (await readRecords(page)).profile.local).toMatchObject({
    learningPreferences: { interests: expect.arrayContaining([expect.objectContaining({ kind: 'custom', title: 'Задачи' })]) },
  });
});

test('letter animation remains visible inside a dialog without the WebView Popover API', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(HTMLElement.prototype, 'showPopover', { configurable: true, value: undefined }); });
  await seedSyntheticProfile(page); await page.goto('/#/settings?section=forecast');
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  await freezeNewGlyphs(page);
  const field = page.getByRole('textbox', { name: 'Название', exact: true });
  await field.pressSequentially('План');
  await expect(field).toHaveClass(/typing-native-masked/);
  await expect(page.locator('dialog[open] > .typing-motion-layer')).toBeAttached();
  await expect(page.locator('.typing-motion-layer .typing-glyph')).toHaveText(['П', 'л', 'а', 'н']);
});

test('animated ink stays inside a transformed dialog and returns to the same text baseline', async ({ page }, info) => {
  await page.setViewportSize({width:375,height:760});
  await open(page);
  await page.getByRole('button',{name:'Изменить предпочтения',exact:true}).click();
  const field=page.getByRole('textbox',{name:'Название',exact:true});
  await field.focus();
  await page.locator('dialog[open]').evaluate(el=>{(el as HTMLElement).style.transform='translate(9px, 11px) scale(.95)';});
  await freezeNewGlyphs(page);
  await field.pressSequentially('Жёлтый');
  const glyph=page.locator('.typing-insert-overlay').first();
  await expect(glyph).toBeVisible();
  await glyph.evaluate(el=>{
    for(const animation of document.getAnimations())
      if((animation.effect as KeyframeEffect)?.target?.classList.contains('typing-insert-overlay'))
        animation.currentTime=Number(animation.effect!.getTiming().duration)-5;
  });
  const bounds=await field.boundingBox(), ink=await glyph.boundingBox();
  expect(ink!.x).toBeGreaterThan(bounds!.x);
  expect(ink!.x).toBeLessThan(bounds!.x+32);
  expect(Math.abs(ink!.y+ink!.height/2-(bounds!.y+bounds!.height/2))).toBeLessThan(3);
  await page.locator('dialog[open]').screenshot({path:info.outputPath('aligned-ink.png')});
  await expect(field).toHaveValue('Жёлтый');
});

test('long animated text stays aligned while a dialog is fractionally scaled', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Лёгкий взлёт' }).click();
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  const field = page.getByRole('textbox', { name: 'Название', exact: true });
  await field.focus();
  await page.locator('dialog[open]').evaluate(el => {
    (el as HTMLElement).style.transform = 'translate(9px,11px) scale(.993)';
  });
  await freezeNewGlyphs(page);
  await field.pressSequentially('ИнформатикаJavaScript', { delay: 12 });
  // Re-layout earlier animated letters by inserting text before them.
  await field.press('Home');
  await field.pressSequentially('Тест', { delay: 12 });
  const errors = await page.locator('.typing-field-mirror').evaluate(mirror => {
    const run = mirror.firstChild!;
    return Array.from(mirror.querySelectorAll<HTMLElement>('.typing-insert-overlay')).map(glyph => {
      const animation = glyph.getAnimations()[0];
      animation.currentTime = Number(animation.effect!.getTiming().duration);
      const index = run.textContent!.indexOf(glyph.textContent!);
      // Repeated characters can refer to different positions; compare their
      // baseline here and bound horizontal drift using unique prefix letters.
      const range = new Range(); range.setStart(run, index); range.setEnd(run, index + glyph.textContent!.length);
      const expected = range.getBoundingClientRect();
      const ink = new Range(); ink.selectNodeContents(glyph);
      const actual = ink.getBoundingClientRect();
      return { x: Math.abs(expected.left - actual.left), y: Math.abs(expected.top - actual.top), unique: run.textContent!.indexOf(glyph.textContent!) === run.textContent!.lastIndexOf(glyph.textContent!) };
    });
  });
  expect(errors.length).toBeGreaterThan(15);
  for (const error of errors) {
    expect(error.y).toBeLessThan(0.7);
    if (error.unique) expect(error.x).toBeLessThan(0.7);
  }
});

test('Android title reveals individual letters without moving them', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: navigator.userAgent + ' CodePathAndroidApp/1' });
  });
  await seedSyntheticProfile(page);
  await expect(page.getByRole('heading', { name: 'Ваше пространство' })).toBeVisible();
  const title = page.locator('.animated-title');
  const frame = await title.evaluate(element => {
    const heading = element.closest('h1')!;
    const letters = Array.from(element.querySelectorAll('.animated-title-letter'));
    const animations = letters.map(letter => letter.getAnimations()[0]);
    for (const animation of animations) { animation.pause(); animation.currentTime = 100; }
    const before = letters.map(letter => letter.getBoundingClientRect().toJSON());
    const opacity = letters.map(letter => Number(getComputedStyle(letter).opacity));
    for (const animation of animations) animation.currentTime = 800;
    const after = letters.map(letter => letter.getBoundingClientRect().toJSON());
    for (const animation of animations) animation.currentTime = 205;
    return {before, after, opacity, headingMotion: getComputedStyle(heading).animationName, text: element.textContent};
  });
  expect(frame.text).toBe('Ваше пространство');
  expect(frame.headingMotion).toBe('none');
  expect(frame.before).toEqual(frame.after);
  expect(frame.opacity[0]).toBeGreaterThan(frame.opacity.at(-1)!);
  await title.screenshot({ path: info.outputPath('title-reveal.png') });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(title.locator('.animated-title-letter').first()).toHaveCSS('animation-name', 'none');
});
