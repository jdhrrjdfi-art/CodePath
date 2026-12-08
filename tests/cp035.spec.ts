import { expect, test } from '@playwright/test';
import { readRecords, seedSyntheticProfile } from './controls-helpers';
import { portableState } from '../src/accounts/portable-state.js';

test('settings header stays pinned and its controls remain on the right', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.goto('/#/settings');
  const header=page.locator('.topbar');
  const actions=header.locator('.topbar-actions');
  expect((await actions.boundingBox())!.x).toBeGreaterThan((await header.boundingBox())!.width/2);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(async () => (await header.boundingBox())?.y).toBe(0);
});

test('stale course does not displace selected languages; tiles react across their surface', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.goto('/#/learn');
  await expect(page.locator('.path-course-card.is-active')).toContainText('Python');
  const card=page.locator('.path-course-card.is-active');
  const before=await card.evaluate(element => getComputedStyle(element).backgroundColor);
  await card.locator('.path-course-select').hover();
  await expect.poll(() => card.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(before);
  await page.goto('/#/');
  await page.getByRole('button',{name:'Изменить выбор',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
  await dialog.locator('.preferences-step').filter({hasText:'Языки'}).click();
  while(!await dialog.getByRole('button',{name:'Julia',exact:true}).count()) await dialog.getByRole('button',{name:/Ещё языки/}).click();
  await dialog.getByRole('button',{name:'Julia',exact:true}).click();
  await dialog.getByRole('button',{name:'Сохранить',exact:true}).click();
  await page.reload();
  await page.goto('/#/learn');
  await expect(page.locator('.path-interest-chip').filter({hasText:'Julia'})).toHaveCount(1);
  await page.goto('/#/');
  await page.getByRole('button',{name:'Изменить выбор',exact:true}).click();
  const edit=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
  await edit.locator('.preferences-step').filter({hasText:'Языки'}).click();
  while(!await edit.getByRole('button',{name:'Julia',exact:true}).count()) await edit.getByRole('button',{name:/Ещё языки/}).click();
  await edit.getByRole('button',{name:'Julia',exact:true}).click();
  await edit.getByRole('button',{name:'Сохранить',exact:true}).click();
  await page.reload();
  await page.goto('/#/learn');
  await expect(page.locator('.path-interest-chip').filter({hasText:'Julia'})).toHaveCount(0);
  expect(((await readRecords(page)).profile.local as {completed:Record<string,string>}).completed['python-first-program']).toBeTruthy();
});

test('English home, settings, path and prepared lesson contain no Russian interface text', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({json:{available:false,configured:false,session:null,user:null,csrf:null}}));
  await seedSyntheticProfile(page);
  await page.getByRole('button',{name:'EN - English',exact:true}).click();
  for (const route of ['/', '/settings', '/learn', '/learn/python-first-program']) {
    await page.goto('/#' + route);
    await expect(page.locator('main')).toBeVisible();
    const russian=await page.locator('body').evaluate(element => (element as HTMLElement).innerText.match(/[А-Яа-яЁё][^\n]*/g)?.slice(0,8) ?? []);
    expect(russian.filter(line => !line.includes('друг') && !line.includes('Привет, мир!')), route).toEqual([]);
  }
});

test('a cloud revision conflict does not restore a removed language', async ({ page }) => {
  let signedIn=false, revision=0, remoteState:ReturnType<typeof portableState>|null=null, conflicted=false;
  const progress={version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}};
  await page.route('**/api/accounts/**', route => {
    const path=new URL(route.request().url()).pathname;
    const body=route.request().method()==='POST'?route.request().postDataJSON():{};
    if(path.endsWith('/config')) return route.fulfill({json:{configured:signedIn,clientId:'synthetic'}});
    if(path.endsWith('/me')) return route.fulfill({json:{user:signedIn?{id:'synthetic-account',username:'Student',admin:false}:null,csrf:signedIn?'synthetic-csrf':null}});
    if(path.endsWith('/progress')) {
      if(body.action==='read') return route.fulfill({json:{progress,state:remoteState,stateRevision:revision}});
      const removing=body.state && !(body.state.learningPreferences?.interests??[]).some((item:{languageId?:string})=>item.languageId==='julia');
      if(removing && !conflicted && remoteState?.learningPreferences?.interests.some((item:{languageId?:string})=>item.languageId==='julia')) {
        conflicted=true;
        return route.fulfill({json:{progress,state:remoteState,stateRevision:revision,conflict:true}});
      }
      if(body.state){remoteState=body.state;revision++;}
      return route.fulfill({json:{progress,state:remoteState,stateRevision:revision,conflict:false}});
    }
    return route.fulfill({json:{ok:true}});
  });
  await seedSyntheticProfile(page);
  signedIn=true;
  await page.reload();
  await expect.poll(async()=>((await readRecords(page)).profile.local as {settings:{cloudSyncAccountId?:string}}).settings.cloudSyncAccountId).toBe('synthetic-account');
  const chooseJulia=async()=>{
    await page.goto('/#/');
    await page.getByRole('button',{name:'Изменить выбор',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
    await dialog.locator('.preferences-step').filter({hasText:'Языки'}).click();
    while(!await dialog.getByRole('button',{name:'Julia',exact:true}).count()) await dialog.getByRole('button',{name:/Ещё языки/}).click();
    await dialog.getByRole('button',{name:'Julia',exact:true}).click();
    await dialog.getByRole('button',{name:'Сохранить',exact:true}).click();
  };
  await chooseJulia();
  await expect.poll(()=>remoteState?.learningPreferences?.interests.some((item:{languageId?:string})=>item.languageId==='julia')).toBe(true);
  await chooseJulia();
  await expect.poll(()=>conflicted).toBe(true);
  await expect.poll(()=>remoteState?.learningPreferences?.interests.some((item:{languageId?:string})=>item.languageId==='julia')).toBe(false);
  await page.reload();
  await page.goto('/#/learn');
  await expect(page.locator('.path-interest-chip').filter({hasText:'Julia'})).toHaveCount(0);
});

test('custom accent keeps sidebar labels and icons white in dark, light and system themes', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const {appearanceSettings}=await import('/src/appearance/settings.ts');
    const profile=(await loadProfile())!;
    profile.settings.appearance=appearanceSettings({customAccent:'#ffdf00'});
    await saveProfile(profile);
  });
  await page.reload();
  for(const theme of ['Тёмная','Светлая','Как в системе']) {
    await page.goto('/#/settings');
    await page.getByRole('button',{name:theme,exact:true}).click();
    for(const selector of ['.sidebar .nav-caption','.sidebar .nav-item','.sidebar .nav-item svg','.sidebar .sidebar-limit-heading strong']) {
      await expect(page.locator(selector).first()).toHaveCSS('color','rgb(255, 255, 255)');
    }
    await page.goto('/#/');
    await expect(page.locator('.sidebar .nav-item.active')).toHaveCSS('color','rgb(255, 255, 255)');
  }
});
