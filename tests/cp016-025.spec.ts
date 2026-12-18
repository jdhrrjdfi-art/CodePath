import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { mockAiSetup, readStoredProfile } from './onboarding-helpers';

test.beforeEach(async ({ page }) => {
  await mockAiSetup(page);
  await page.route('**/api/accounts/config', route => route.fulfill({ json: { configured: false } }));
});

test('the shell keeps one account capsule and the requested topbar order', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.goto('/');
  await expect(page.locator('.sidebar .profile-chip, .sidebar .profile-identity')).toHaveCount(0);
  await expect(page.locator('.sidebar > .pro-sidebar-trigger')).toBeVisible();
  const pro = await page.locator('.sidebar > .pro-sidebar-trigger').boundingBox();
  const limit = await page.locator('.sidebar-hour-limit').boundingBox();
  expect(pro!.y + pro!.height).toBeLessThanOrEqual(limit!.y);

  const account = page.locator('.topbar-account-profile');
  const language = page.locator('.topbar-actions .language-switch');
  const palette = page.locator('.topbar-actions [data-palette-control]');
  const settings = page.locator('.topbar-settings');
  const boxes = await Promise.all([account, language, palette, settings].map(locator => locator.boundingBox()));
  expect(boxes.every(Boolean)).toBe(true);
  expect(boxes.map(box => box!.x)).toEqual([...boxes.map(box => box!.x)].sort((a, b) => a - b));

  await account.getByRole('button').click();
  const menu = page.getByRole('dialog').filter({ has: page.getByText(/Демо-профиль|Выбери свой ник/) });
  await expect(menu).toHaveClass(/account-profile-popover/);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
});

test('phone account dropdown and learning preferences stay inside the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSyntheticProfile(page);
  await page.goto('/');
  await page.getByRole('button',{name:'Изменить выбор',exact:true}).waitFor();
  const account=page.locator('.topbar-account-profile');
  await account.getByRole('button').click();
  const menu=page.locator('.account-profile-popover');
  await expect(menu).toBeVisible();
  const bounds=await menu.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.y).toBeGreaterThanOrEqual(0);
  expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(390);
  expect(bounds!.y+bounds!.height).toBeLessThanOrEqual(844);
  await menu.getByRole('button',{name:/Закрыть/}).click();
  await page.getByRole('button',{name:'Изменить выбор',exact:true}).click();
  const preferences=page.locator('.preferences-sheet');
  const preferencesBounds=await preferences.boundingBox();
  expect(preferencesBounds).not.toBeNull();
  expect(preferencesBounds!.width).toBeLessThanOrEqual(390);
  expect(preferencesBounds!.x).toBeGreaterThanOrEqual(0);
  expect(preferencesBounds!.x+preferencesBounds!.width).toBeLessThanOrEqual(390);
  const cardGrid=preferences.locator('.interest-options').first();
  await expect(cardGrid).toBeVisible();
  expect(await cardGrid.evaluate(element=>getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(2);
});

test('settings use compact theme cards, a persistent custom color wheel and hide duplicated controls', async ({ page }) => {
  await seedSyntheticProfile(page);
  await expect(page.getByRole('heading', { name: 'Язык интерфейса', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Появление букв', exact: true })).toHaveCount(0);
  await expect(page.locator('.theme-option')).toHaveCount(4);
  await page.getByRole('button', { name: /Своя тема/ }).click();
  await expect(page.getByRole('group', { name: 'Палитра своей темы', exact: true })).toBeVisible();
  const paletteWheelHandle = await page.getByRole('slider', { name: 'Выбор цвета' }).elementHandle();
  expect(paletteWheelHandle).not.toBeNull();
  await expect(page.locator('input[type="color"]')).toHaveCount(0);
  const ring=page.getByRole('slider',{name:'Выбор цвета'}); await ring.scrollIntoViewIfNeeded();
  expect(await page.locator('.color-wheel-marker').evaluate(element=>getComputedStyle(element).transitionProperty)).toContain('left');
  expect(await page.locator('.color-brightness>span').evaluate(element=>getComputedStyle(element).transitionProperty)).toContain('top');
  expect(await page.locator('.color-brightness>span').evaluate(element=>getComputedStyle(element).backgroundColor)).not.toBe('rgb(255, 0, 0)');
  const startingAccent=await page.locator('html').evaluate(element=>getComputedStyle(element).getPropertyValue('--accent').trim());
  const ringBox=await ring.boundingBox();
  expect(ringBox).not.toBeNull();
  await page.mouse.move(ringBox!.x+ringBox!.width/2,ringBox!.y+6);
  await page.mouse.down();
  await page.mouse.move(ringBox!.x+ringBox!.width-6,ringBox!.y+ringBox!.height/2,{steps:8});
  expect(await page.locator('.color-wheel').getAttribute('data-dragging')).toBe('true');
  expect(await page.locator('.color-wheel-marker').evaluate(element=>getComputedStyle(element).transitionDuration)).toBe('0s');
  await expect.poll(()=>page.locator('html').evaluate(element=>getComputedStyle(element).getPropertyValue('--accent').trim())).not.toBe(startingAccent);
  await page.mouse.up();
  const tone=page.getByRole('slider',{name:'Яркость'}); await tone.scrollIntoViewIfNeeded();
  const toneBox=await tone.boundingBox();
  expect(toneBox).not.toBeNull();
  await page.mouse.move(toneBox!.x+toneBox!.width/2,toneBox!.y+toneBox!.height*.28);
  await page.mouse.down(); await page.mouse.move(toneBox!.x+toneBox!.width/2,toneBox!.y+toneBox!.height*.28,{steps:4}); await page.mouse.up();
  await expect(tone).toHaveAttribute('aria-valuenow', '72');
  expect(await tone.evaluate(element=>parseFloat(getComputedStyle(element).getPropertyValue('--brightness-y')))).toBeCloseTo(28,1);
  const saved=await readStoredProfile(page);
  const customAccent=saved.settings.appearance?.customAccent as string;
  expect(customAccent).toMatch(/^#[0-9a-f]{6}$/i);
  await expect(page.locator('html')).toHaveCSS('--accent-original', customAccent);
  const derivedAccent=await page.locator('html').evaluate(element=>getComputedStyle(element).getPropertyValue('--accent').trim());
  expect(derivedAccent.toLowerCase()).not.toBe(customAccent.toLowerCase());
  const customPanel=await page.locator('html').evaluate(element=>getComputedStyle(element).getPropertyValue('--panel').trim());
  await page.getByRole('button',{name:'Чистый'}).click();
  await expect.poll(async()=>(await readStoredProfile(page)).settings.appearance?.customAccent).toBe(customAccent);
  await expect(page.locator('html')).toHaveCSS('--accent-original',customAccent);
  await page.getByRole('button',{name:'Тёмная'}).click();
  await expect(page.getByRole('group', { name: 'Палитра своей темы', exact: true })).toBeVisible();
  expect(await paletteWheelHandle!.evaluate(element=>element.isConnected)).toBe(true);
  await expect(page.locator('html')).toHaveCSS('--accent-original',customAccent);
  const darkPanel=await page.locator('html').evaluate(element=>getComputedStyle(element).getPropertyValue('--panel').trim());
  expect(darkPanel).not.toBe(customPanel);
  await page.getByRole('button',{name:'Светлая'}).click();
  await expect(page.getByRole('group', { name: 'Палитра своей темы', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveCSS('--accent-original',customAccent);
  await page.getByRole('button',{name:'Как в системе'}).click();
  await expect(page.getByRole('group', { name: 'Палитра своей темы', exact: true })).toBeVisible();
  expect(await paletteWheelHandle!.evaluate(element=>element.isConnected)).toBe(true);
  await page.getByRole('button',{name:'Светлая'}).click();
  await expect(page.locator('html')).toHaveCSS('--panel',customPanel);
  await page.getByRole('button',{name:/Своя тема/}).click();
  await expect(page.locator('.custom-theme-palette-disclosure')).toHaveAttribute('data-open','false');
  expect(await paletteWheelHandle!.evaluate(element=>element.isConnected)).toBe(true);
  await page.getByRole('button',{name:/Своя тема/}).click();
  await expect(page.locator('.custom-theme-palette-disclosure')).toHaveAttribute('data-open','true');
  await page.reload();
  await expect(page.locator('html')).toHaveCSS('--accent-original',customAccent);
  await page.getByRole('button',{name:/Своя тема/}).click();
  await expect(page.locator('.accent-wheel-current code')).toHaveText(customAccent.toUpperCase());
  await expect(page.getByRole('heading', { name: 'Рекомендации ИИ', exact: true })).toHaveCount(0);
});

test('Julia and supplementary courses persist and appear on home', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Изменить выбор', exact: true }).click();
  while (await page.getByRole('button', { name: /Ещё языки/ }).count()) await page.getByRole('button', { name: /Ещё языки/ }).click();
  await page.getByRole('button', { name: 'Julia', exact: true }).click();
  await page.getByRole('button', { name: 'Основы информатики', exact: true }).click();
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect.poll(async () => (await readStoredProfile(page)).learningPreferences?.interests).toEqual(expect.arrayContaining([
    { kind: 'language', languageId: 'julia' }, { kind: 'course', courseId: 'cs-foundations' },
  ]));
  await page.goto('/');
  await expect(page.getByRole('article', { name: 'Направление Julia', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('article', { name: 'Направление Julia', exact: true })).toBeVisible();
  await page.goto('/#/settings');
  await expect(page.locator('.ai-language-preferences')).toHaveCount(0);
  await expect(page.locator('.breadcrumb')).toHaveCount(0);
  await page.goto('/#/');
  await page.getByRole('button',{name:'Изменить выбор',exact:true}).click();
  const preferences=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
  await preferences.locator('.preferences-step').filter({hasText:'Языки'}).click();
  while(!await preferences.getByRole('button',{name:'Julia',exact:true}).count())await preferences.getByRole('button',{name:/Ещё языки/}).click();
  await preferences.getByRole('button',{name:'Julia',exact:true}).click();
  await preferences.getByRole('button',{name:'Сохранить',exact:true}).click();
  await expect.poll(async()=>(await readStoredProfile(page)).learningPreferences?.interests).not.toEqual(expect.arrayContaining([{kind:'language',languageId:'julia'}]));
  await page.goto('/#/learn');
  await expect(page.getByText('Julia',{exact:true})).toHaveCount(0);
  await page.goto('/#/progress');
  await expect(page.locator('.statistics-answers-empty')).toContainText('нет проверенных ответов');
  await page.getByRole('button',{name:'Всё время'}).click();
  await expect(page.locator('.statistics-answers-empty')).toContainText('только за одну дату');
});

test('the custom color wheel accepts touch input and fits a phone viewport', async ({ browser }) => {
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  try {
    const phone=await context.newPage();
    await mockAiSetup(phone);
    await phone.route('**/api/accounts/config',route=>route.fulfill({json:{configured:false}}));
    await seedSyntheticProfile(phone);
    await phone.getByRole('button',{name:/Своя тема/}).click();
    const ring=phone.getByRole('slider',{name:'Выбор цвета'}); await ring.scrollIntoViewIfNeeded(); const bounds=await ring.boundingBox();
    expect(bounds).not.toBeNull();
    const x=bounds!.x+bounds!.width*.5,y=bounds!.y+6,cdp=await context.newCDPSession(phone);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:bounds!.x+bounds!.width-6,y:bounds!.y+bounds!.height/2,id:1}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await expect.poll(async()=>(await readStoredProfile(phone)).settings.appearance?.customAccent).toMatch(/^#[0-9a-f]{6}$/i);
    const wheel=await phone.locator('.accent-wheel-control').boundingBox();
    expect(wheel).not.toBeNull();
    expect(wheel!.x).toBeGreaterThanOrEqual(0);
    expect(wheel!.x+wheel!.width).toBeLessThanOrEqual(390);
    expect(await phone.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  } finally { await context.close(); }
});

test('first-run welcome leads to setup and AI offers only the three connection modes', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Научиться программировать/ })).toBeVisible();
  await page.getByRole('button', { name: 'Начать настройку', exact: true }).click();
  await page.getByRole('button', { name: 'Группа: ИИ и данные', exact: true }).click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('button', { name: 'Python', exact: true }).click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('radio', { name: 'Уже знаком с основами', exact: true }).click();
  await page.getByRole('radio', { name: /10.*15 минут/, exact: true }).check();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByText('Пока без ИИ', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'На этом устройстве' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'На сервере' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Через API' })).toBeVisible();
  await page.getByRole('radio', { name: 'На сервере' }).click();
  await page.getByRole('button', { name: 'Подключить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Подключено', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Завершить настройку', exact: true }).click();
  await expect.poll(async () => (await readStoredProfile(page)).learningPreferences?.experience).toBe('familiar');
  await expect.poll(async () => (await readStoredProfile(page)).learningPreferences?.dailyGoal).toEqual({ kind: 'preset', id: 'ten-fifteen' });
  await page.reload();
  await expect(page.getByRole('heading', { name: /Научиться программировать/ })).toHaveCount(0);
});
