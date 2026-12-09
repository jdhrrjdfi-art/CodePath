import { expect, test } from '@playwright/test';
import { readRecords, seedSyntheticProfile } from './controls-helpers';

test('one saved preference set drives Home, My Path and language-specific course progress', async ({ page }) => {
  let aiPosts = 0;
  await page.route('**/api/**', route => {
    if (route.request().method() === 'POST') aiPosts++;
    return route.fulfill({json:{available:false,configured:false,session:null}});
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/settings');
  await expect(page.locator('.breadcrumb')).toHaveCount(0);
  await expect(page.locator('.ai-language-preferences')).toHaveCount(0);
  await page.goto('/#/');
  await page.getByRole('button',{name:'Изменить выбор',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
  const directions=dialog.locator('.preferences-step').filter({hasText:'Направление'});
  await directions.click();
  await expect(directions).toHaveAttribute('aria-pressed','true');
  await dialog.getByRole('button',{name:'Группа: Веб-разработка',exact:true}).click();
  await expect(dialog.locator('.preferences-step').filter({hasText:'Языки'})).toHaveAttribute('aria-pressed','true');
  await dialog.locator('.preferences-step').filter({hasText:'Языки'}).click();
  while(!await dialog.getByRole('button',{name:'Julia',exact:true}).count()) await dialog.getByRole('button',{name:/Ещё языки/}).click();
  const julia=dialog.getByRole('button',{name:'Julia',exact:true});
  await julia.click();
  await expect(julia).toHaveAttribute('aria-pressed','true');
  await dialog.getByRole('button',{name:'Отмена',exact:true}).click();
  await expect.poll(async()=>((await readRecords(page)).profile.local as {learningPreferences:{interests:{kind:string;languageId?:string}[]}}).learningPreferences.interests.some(item=>item.kind==='language'&&item.languageId==='julia')).toBe(false);
  await page.getByRole('button',{name:'Изменить выбор',exact:true}).click();
  const reopened=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
  await reopened.locator('.preferences-step').filter({hasText:'Языки'}).click();
  while(!await reopened.getByRole('button',{name:'Julia',exact:true}).count()) await reopened.getByRole('button',{name:/Ещё языки/}).click();
  await reopened.getByRole('button',{name:'Julia',exact:true}).click();
  while(!await reopened.getByRole('button',{name:'JavaScript',exact:true}).count()) await reopened.getByRole('button',{name:/Ещё языки/}).click();
  await reopened.getByRole('button',{name:'JavaScript',exact:true}).click();
  const foundations=reopened.getByRole('button',{name:'Основы информатики',exact:true});
  await foundations.click();
  await expect(foundations).toHaveAttribute('aria-pressed','true');
  await reopened.getByRole('button',{name:'Сохранить',exact:true}).click();
  await expect(reopened).toHaveCount(0);
  let stored=await readRecords(page);
  const interests=(stored.profile.local as {learningPreferences:{interests:{kind:string;languageId?:string}[]}}).learningPreferences.interests;
  expect(interests.filter(item=>item.kind==='language'&&['python','javascript','julia'].includes(item.languageId??'')).map(item=>item.languageId)).toEqual(expect.arrayContaining(['python','javascript','julia']));

  await page.goto('/#/learn');
  for(const language of ['Python','JavaScript','Julia']) await expect(page.locator('.path-interest-chip').filter({hasText:language})).toHaveCount(1);
  const pathLanguageOrder=await page.locator('.path-interest-chip').evaluateAll(nodes=>nodes.map(node=>['Python','Julia','JavaScript'].find(name=>node.textContent?.trim().startsWith(name))).filter((name):name is string=>Boolean(name)));
  expect(pathLanguageOrder).toEqual(['Python','Julia','JavaScript']);
  await expect(page.getByRole('heading',{name:'Нужна подготовка',exact:true})).toHaveCount(0);
  // Julia remains selected, but it has no published lesson course yet.
  // Keep it in the selected-interest list without inventing a course card.
  await expect(page.locator('.path-interest-chip').filter({hasText:'Julia'})).toHaveCount(1);
  await expect(page.locator('.path-interest-card').filter({hasText:'Julia'})).toHaveCount(0);
  const webCourse=page.locator('.path-course-card').filter({hasText:'Веб-практикум'}).first();
  await webCourse.click({position:{x:5,y:5}});
  await expect(webCourse.locator('.path-course-select')).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('button',{name:'Веб-практикум · Изучаю'})).toBeVisible();
  await expect(page.locator('.path-interest-chip').filter({hasText:'JavaScript'})).toContainText('Изучаю');
  await page.reload();
  await expect(page.getByRole('button',{name:'Веб-практикум · Изучаю'})).toBeVisible();
  const lessonLink=page.locator('.path-course-card.is-active .path-lesson a').first();
  const lessonHref=await lessonLink.getAttribute('href');
  expect(lessonHref).toMatch(/^#\/learn\/[\w-]+$/);
  await lessonLink.click();
  await expect(page).toHaveURL(new RegExp(lessonHref!.replace('#','\\#')));

  await page.goto('/#/');
  await page.getByRole('button',{name:'Изменить выбор',exact:true}).click();
  const edit=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
  await edit.locator('.preferences-step').filter({hasText:'Языки'}).click();
  while(!await edit.getByRole('button',{name:'Julia',exact:true}).count()) await edit.getByRole('button',{name:/Ещё языки/}).click();
  await edit.getByRole('button',{name:'Julia',exact:true}).click();
  await edit.getByRole('button',{name:'Сохранить',exact:true}).click();
  await expect.poll(async()=>((await readRecords(page)).profile.local as {learningPreferences:{interests:{kind:string;languageId?:string}[]}}).learningPreferences.interests.some(item=>item.kind==='language'&&item.languageId==='julia')).toBe(false);
  await page.goto('/#/learn');
  await expect(page.locator('.path-interest-chip').filter({hasText:'Julia'})).toHaveCount(0);
  expect(aiPosts).toBe(0);
});

test('preference cards and save work with touch input; removal never clears lesson history', async ({ browser }) => {
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  try {
    const page=await context.newPage();
    await seedSyntheticProfile(page);
    await page.evaluate(async()=>new Promise<void>((resolve,reject)=>{const request=indexedDB.open('codepath-ai');request.onsuccess=()=>{const db=request.result,tx=db.transaction('profile','readwrite'),store=tx.objectStore('profile'),get=store.get('local');get.onsuccess=()=>{const profile=get.result;profile.completed['julia-sample-lesson']='2026-10-19T00:00:00Z';store.put(profile,'local');};tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};request.onerror=()=>reject(request.error);}));
    await page.reload();
    await page.goto('/#/');
    await page.getByRole('button',{name:'Изменить выбор',exact:true}).tap();
    const dialog=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
    await dialog.locator('.preferences-step').filter({hasText:'Направление'}).tap();
    await expect(dialog.locator('.preferences-step').filter({hasText:'Направление'})).toHaveAttribute('aria-pressed','true');
    await dialog.locator('.preferences-step').filter({hasText:'Языки'}).tap();
    while(!await dialog.getByRole('button',{name:'Julia',exact:true}).count()) await dialog.getByRole('button',{name:/Ещё языки/}).tap();
    await dialog.getByRole('button',{name:'Julia',exact:true}).tap();
    await dialog.getByRole('button',{name:'Сохранить',exact:true}).tap();
    await expect.poll(async()=>((await readRecords(page)).profile.local as {learningPreferences:{interests:{kind:string;languageId?:string}[]}}).learningPreferences.interests.some(item=>item.kind==='language'&&item.languageId==='julia')).toBe(true);
    await page.getByRole('button',{name:'Изменить выбор',exact:true}).tap();
    const removeDialog=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
    await removeDialog.locator('.preferences-step').filter({hasText:'Языки'}).tap();
    while(!await removeDialog.getByRole('button',{name:'Julia',exact:true}).count()) await removeDialog.getByRole('button',{name:/Ещё языки/}).tap();
    await removeDialog.getByRole('button',{name:'Julia',exact:true}).tap();
    await removeDialog.getByRole('button',{name:'Сохранить',exact:true}).tap();
    const stored=await readRecords(page);
    expect((stored.profile.local as {completed:Record<string,string>}).completed['julia-sample-lesson']).toBe('2026-10-19T00:00:00Z');
    expect(((stored.profile.local as {learningPreferences:{interests:{kind:string;languageId?:string}[]}}).learningPreferences.interests).some(item=>item.kind==='language'&&item.languageId==='julia')).toBe(false);
  } finally { await context.close(); }
});

test('My Path and settings switch between English and Russian without reloading', async ({ page },info) => {
  await seedSyntheticProfile(page);
  await page.goto('/#/learn');
  await expect(page.getByRole('heading',{name:'Мой путь',exact:true})).toBeVisible();
  await page.screenshot({path:info.outputPath('my-path-light.png')});
  await page.getByRole('button',{name:'Включить тёмную тему',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await page.screenshot({path:info.outputPath('my-path-dark.png')});
  await page.getByRole('button',{name:'Включить светлую тему',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.getByRole('button',{name:'EN - English',exact:true}).click();
  await expect(page.getByRole('heading',{name:'My path',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'In progress',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Ready to choose',exact:true})).toBeVisible();
  await page.goto('/#/settings');
  await expect(page.getByRole('heading',{name:'AI settings',exact:true})).toBeVisible();
  await expect(page.locator('.breadcrumb')).toHaveCount(0);
  await expect(page.locator('.ai-language-preferences')).toHaveCount(0);
  const topbar=page.locator('.topbar');
  await page.evaluate(()=>window.scrollTo(0,900));
  await expect.poll(()=>topbar.evaluate(element=>Math.round(element.getBoundingClientRect().top))).toBe(0);
  await page.screenshot({path:info.outputPath('settings-light-en.png')});
  await page.locator('button[data-palette-control]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await page.screenshot({path:info.outputPath('settings-dark-en.png')});
  const pro=page.locator('.sidebar .pro-sidebar-trigger');
  const geometry=await pro.evaluate(element=>{const rect=element.getBoundingClientRect(),style=getComputedStyle(element);return {x:rect.x,y:rect.y,width:rect.width,height:rect.height,border:style.borderTopWidth,radius:style.borderRadius};});
  for(const accent of ['#000000','#0000EF','#F9FF00','#16A34A']){
    await page.evaluate(value=>document.documentElement.style.setProperty('--accent',value),accent);
    await page.waitForTimeout(240);
    expect(await pro.evaluate(element=>{const rect=element.getBoundingClientRect(),style=getComputedStyle(element);return {x:rect.x,y:rect.y,width:rect.width,height:rect.height,border:style.borderTopWidth,radius:style.borderRadius};})).toEqual(geometry);
  }
  await page.evaluate(()=>document.documentElement.style.removeProperty('--accent'));
  await page.getByRole('button',{name:'RU - Русский',exact:true}).click();
  await page.goto('/#/learn');
  await expect(page.getByRole('heading',{name:'Мой путь',exact:true})).toBeVisible();
});
