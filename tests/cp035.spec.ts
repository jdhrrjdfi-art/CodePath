import { expect, test, type Locator } from '@playwright/test';
import { readRecords, seedSyntheticProfile } from './controls-helpers';
import { portableState } from '../src/accounts/portable-state.js';

async function contrastRatio(locator:Locator){return locator.evaluate(element=>{
  const parse=(value:string)=>{const match=value.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)/);return match?[Number(match[1]),Number(match[2]),Number(match[3]),Number(match[4]??1)] as const:null;};
  const foreground=parse(getComputedStyle(element).color);if(!foreground)return 0;
  let background:null|readonly[number,number,number,number]=null;
  for(let node:Element|null=element;node;node=node.parentElement){const value=parse(getComputedStyle(node).backgroundColor);if(value&&value[3]>.95){background=value;break;}}
  if(!background){const probe=document.createElement('span');probe.style.backgroundColor='var(--bg)';document.querySelector('.sidebar')!.append(probe);background=parse(getComputedStyle(probe).backgroundColor);probe.remove();}
  if(!background)return 0;
  const luminance=(color:readonly[number,number,number,number])=>color.slice(0,3).map(channel=>{const s=channel/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;}).reduce((sum,channel,index)=>sum+channel*[.2126,.7152,.0722][index],0);
  const a=luminance(foreground),b=luminance(background);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
});}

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
  await page.mouse.move(0,0);
  await expect.poll(()=>card.evaluate(element=>element.matches(':hover'))).toBe(false);
  await card.locator('.path-course-select').hover();
  await expect.poll(() => card.evaluate(element => getComputedStyle(element).transform)).not.toBe('none');
  await page.goto('/#/');
  await page.getByRole('button',{name:'Изменить выбор',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
  await dialog.locator('.preferences-step').filter({hasText:'Языки'}).click();
  while(!await dialog.getByRole('button',{name:'Julia',exact:true}).count()) await dialog.getByRole('button',{name:/Ещё языки/}).click();
  await dialog.getByRole('button',{name:'Julia',exact:true}).click();
  await dialog.getByRole('button',{name:'Сохранить',exact:true}).click();
  await page.reload();
  await page.goto('/#/learn');
  const selected=(await readRecords(page)).profile.local as {learningPreferences:{interests:{kind:string;languageId?:string}[]}};
  expect(selected.learningPreferences.interests.some(item=>item.kind==='language'&&item.languageId==='julia')).toBe(true);
  await expect(page.locator('.path-interest-card').filter({hasText:'Julia'})).toHaveCount(0);
  await page.goto('/#/');
  await page.getByRole('button',{name:'Изменить выбор',exact:true}).click();
  const edit=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
  await edit.locator('.preferences-step').filter({hasText:'Языки'}).click();
  while(!await edit.getByRole('button',{name:'Julia',exact:true}).count()) await edit.getByRole('button',{name:/Ещё языки/}).click();
  await edit.getByRole('button',{name:'Julia',exact:true}).click();
  await edit.getByRole('button',{name:'Сохранить',exact:true}).click();
  await page.reload();
  await page.goto('/#/learn');
  const removed=(await readRecords(page)).profile.local as {learningPreferences:{interests:{kind:string;languageId?:string}[]};completed:Record<string,string>};
  expect(removed.learningPreferences.interests.some(item=>item.kind==='language'&&item.languageId==='julia')).toBe(false);
  await expect(page.locator('.path-interest-card').filter({hasText:'Julia'})).toHaveCount(0);
  expect(removed.completed['python-first-program']).toBeTruthy();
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
  let signedIn=false, revision=0, remoteState:ReturnType<typeof portableState>|null=null, conflicted=false,conflictNext=false;
  const mergeRequests:{baseRevision:number|undefined;hasJulia:boolean}[]=[];
  const progress={version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}};
  await page.route('**/api/accounts/**', route => {
    const path=new URL(route.request().url()).pathname;
    const body=route.request().method()==='POST'?route.request().postDataJSON():{};
    if(path.endsWith('/config')) return route.fulfill({json:{configured:signedIn,clientId:'synthetic'}});
    if(path.endsWith('/me')) return route.fulfill({json:{user:signedIn?{id:'synthetic-account',username:'Student',admin:false}:null,csrf:signedIn?'synthetic-csrf':null}});
    if(path.endsWith('/progress')) {
      if(body.action==='read') return route.fulfill({json:{progress,state:remoteState,stateRevision:revision}});
      if(body.action==='merge'&&body.state)mergeRequests.push({baseRevision:body.baseStateRevision,hasJulia:body.state.learningPreferences?.interests.some((item:{languageId?:string})=>item.languageId==='julia')??false});
      const removing=body.state && !(body.state.learningPreferences?.interests??[]).some((item:{languageId?:string})=>item.languageId==='julia');
      if(removing && conflictNext && !conflicted && remoteState?.learningPreferences?.interests.some((item:{languageId?:string})=>item.languageId==='julia')) {
        conflictNext=false;
        conflicted=true;
        revision=Math.max(revision,(body.baseStateRevision??revision)+1);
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
  await expect.poll(async()=>{
    const settings=((await readRecords(page)).profile.local as {settings:{localMutationVersion?:number;lastSyncedMutationVersion?:number;lastSyncedSnapshot?:string;cloudStateRevision?:number}}).settings;
    let snapshot:ReturnType<typeof portableState>|null=null;
    try{snapshot=settings.lastSyncedSnapshot?JSON.parse(settings.lastSyncedSnapshot):null;}catch{}
    return settings.localMutationVersion===settings.lastSyncedMutationVersion&&settings.cloudStateRevision===revision&&snapshot?.learningPreferences?.interests.some((item:{languageId?:string})=>item.languageId==='julia')===true;
  }).toBe(true);
  // Another device changes an unrelated field after the local snapshot was confirmed.
  const externalFontSize=remoteState!.settings.fontSize===24?23:24;
  remoteState={...remoteState!,settings:{...remoteState!.settings,fontSize:externalFontSize}};
  revision++;
  conflictNext=true;
  const requestsBeforeRemoval=mergeRequests.length;
  await chooseJulia();
  await expect.poll(()=>conflicted).toBe(true);
  await expect.poll(()=>remoteState?.learningPreferences?.interests.some((item:{languageId?:string})=>item.languageId==='julia')).toBe(false);
  expect(mergeRequests.slice(requestsBeforeRemoval).some(item=>item.hasJulia===false&&item.baseRevision===revision-1)).toBe(true);
  expect(remoteState?.settings.fontSize).toBe(externalFontSize);
  await page.reload();
  await page.goto('/#/learn');
  await expect(page.locator('.path-interest-card').filter({hasText:'Julia'})).toHaveCount(0);
});

test('custom accent keeps sidebar labels and icons aligned with contrast tokens in every theme', async ({ page }) => {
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
    await expect.poll(()=>contrastRatio(page.locator('.sidebar .nav-caption').first())).toBeGreaterThanOrEqual(4.5);
    await expect.poll(()=>contrastRatio(page.locator('.sidebar .nav-item:not(.active)').first())).toBeGreaterThanOrEqual(4.5);
    await expect.poll(()=>contrastRatio(page.locator('.sidebar .sidebar-limit-heading strong').first())).toBeGreaterThanOrEqual(4.5);
    await page.goto('/#/');
    await expect.poll(()=>contrastRatio(page.locator('.sidebar .nav-item.active'))).toBeGreaterThanOrEqual(4.5);
    await expect.poll(()=>contrastRatio(page.locator('.sidebar .nav-item.active svg').first())).toBeGreaterThanOrEqual(3);
    await expect(page.locator('.sidebar .nav-item.active svg').first()).toHaveCSS('color',await page.locator('.sidebar .nav-item.active').evaluate(element=>getComputedStyle(element).color));
  }
});
