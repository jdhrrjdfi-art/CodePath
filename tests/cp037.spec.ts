import { expect, test, type Page } from '@playwright/test';
import { seedSyntheticProfile, readRecords } from './controls-helpers';
import type { Profile } from '../src/domain/types';
import { createPreparedCourse, preparedCourseId } from '../src/content/prepared/catalog';
import { isRestorableProfile } from '../src/storage/profile-format';

async function editLanguage(page:Page,name:string,selected:boolean){
  await page.getByRole('button',{name:'Изменить выбор',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
  const languages=dialog.locator('.preferences-step').filter({hasText:'Языки'});
  await languages.click();
  while(!await dialog.getByRole('button',{name,exact:true}).count())await dialog.getByRole('button',{name:/Ещё языки/}).click();
  const option=dialog.getByRole('button',{name,exact:true});
  if((await option.getAttribute('aria-pressed')==='true')!==selected)await option.click();
  await dialog.getByRole('button',{name:'Сохранить',exact:true}).click();
  await expect(dialog).toHaveCount(0);
}

test('CP-037 removes stale Julia recommendations and restores its retained progress when re-added',async({page},info)=>{
  await page.route('**/api/**',route=>route.fulfill({json:{available:false,configured:false,session:null}}));
  const seeded=await seedSyntheticProfile(page) as Profile;
  const profile=structuredClone(seeded);
  profile.learningPreferences!.interests=[{kind:'language',languageId:'python'},{kind:'language',languageId:'javascript'},{kind:'language',languageId:'julia'}];
  profile.completed['julia-sample-lesson']='2026-10-20T00:00:00Z';
  profile.languageLearning={...profile.languageLearning,julia:{version:1,path:{skillIds:['julia.intro'],currentSkillId:'julia.intro'},goal:{kind:'projects',description:'Kept synthetic Julia progress'},activityGoals:[]}};
  const dynamic=createPreparedCourse(preparedCourseId,'ru','2026-10-20T00:00:00Z');
  const program=structuredClone(Object.values(dynamic.programs)[0]);
  program.id='julia-guided';program.providerKind='local';program.request.subject={kind:'language',key:'julia',title:'Julia'};
  program.accepted!.curriculum.title='Первые шаги в Julia';
  program.materials={};program.progress={};
  program.guide={version:1,enabled:true,currentNodeId:program.accepted!.curriculum.nodes[0].id,requested:[],decisions:[]};
  profile.dynamicLearning={...dynamic,programs:{'julia-guided':program}};
  expect(isRestorableProfile(profile)).toBe(true);
  await page.evaluate(async value=>new Promise<void>((resolve,reject)=>{
    const request=indexedDB.open('codepath-ai');request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{const db=request.result,tx=db.transaction('profile','readwrite');tx.objectStore('profile').put(value,'local');tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};
  }),profile);
  await page.reload();
  await page.goto('/#/');
  const dialog=page.getByRole('button',{name:'Изменить выбор',exact:true});
  await dialog.click();
  const preferences=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
  await preferences.locator('.preferences-step').filter({hasText:'Языки'}).click();
  await expect(preferences.getByRole('heading',{name:'Свой язык программирования',exact:true})).toBeVisible();
  await expect(preferences.getByRole('textbox',{name:'Название',exact:true})).toBeVisible();
  const selected=await preferences.locator('.interest-option[aria-pressed="true"] strong').allTextContents();
  expect(selected).toEqual(['Python','JavaScript','Julia']);
  const julia=preferences.getByRole('button',{name:'Julia',exact:true});
  await julia.click();
  await preferences.getByRole('button',{name:'Сохранить',exact:true}).click();
  await expect(preferences).toHaveCount(0);
  await expect(page.locator('.interest-home-card').filter({hasText:'Julia'})).toHaveCount(0);
  await expect(page.locator('[aria-label="Твои персональные курсы"]')).toHaveCount(0);
  let saved=(await readRecords(page)).profile.local as Profile;
  expect(saved.learningPreferences?.interests.filter(item=>item.kind==='language').map(item=>item.kind==='language'?item.languageId:'')).toEqual(['python','javascript']);
  expect(saved.completed['julia-sample-lesson']).toBe('2026-10-20T00:00:00Z');
  expect(saved.languageLearning?.julia?.goal.description).toBe('Kept synthetic Julia progress');
  expect(saved.dynamicLearning?.programs['julia-guided']).toBeTruthy();
  await page.screenshot({path:info.outputPath('home-after-julia-removal.png'),fullPage:true});
  await page.goto('/#/learn');
  await expect(page.locator('.path-interest-chip').filter({hasText:'Julia'})).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.path-interest-chip').filter({hasText:'Julia'})).toHaveCount(0);

  await page.goto('/#/');
  await editLanguage(page,'Julia',true);
  saved=(await readRecords(page)).profile.local as Profile;
  expect(saved.learningPreferences?.interests.filter(item=>item.kind==='language').map(item=>item.kind==='language'?item.languageId:'')).toEqual(['python','javascript','julia']);
  expect(saved.completed['julia-sample-lesson']).toBe('2026-10-20T00:00:00Z');
  expect(saved.languageLearning?.julia?.goal.description).toBe('Kept synthetic Julia progress');
  await expect(page.locator('.interest-home-card').filter({hasText:'Julia'})).toHaveCount(1);
  await page.getByRole('button',{name:'Изменить выбор',exact:true}).click();
  const reopened=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
  await reopened.locator('.preferences-step').filter({hasText:'Языки'}).click();
  const activeOrder=await reopened.locator('.interest-option[aria-pressed="true"] strong').allTextContents();
  expect(activeOrder.slice(0,3)).toEqual(['Python','JavaScript','Julia']);
});

test('CP-037 custom accent keeps hue, the sidebar has no fixed dark stripe, and Pro border has no white fallback',async({page},info)=>{
  await seedSyntheticProfile(page);
  await page.goto('/#/settings');
  const sidebar=page.locator('.sidebar');
  const backdrop=page.locator('.app-backdrop');
  const pro=page.locator('.sidebar .pro-sidebar-trigger');
  const geometry=await pro.boundingBox();
  for(const theme of ['dark','light','system'] as const){
    await page.locator(`[data-palette-value="theme:${theme}"]`).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme==='system'?(await page.evaluate(()=>matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')):theme);
    expect(await sidebar.evaluate(node=>getComputedStyle(node).backgroundColor)).toMatch(/rgba?\(0,\s*0,\s*0,\s*0\)/);
    expect(await backdrop.evaluate(node=>getComputedStyle(node).backgroundImage)).not.toContain('16%');
    await expect(pro).toHaveCSS('border-width','1px');
  }
  await page.locator('.custom-theme-option').click();
  await page.screenshot({path:info.outputPath('appearance-before-color-change.png'),fullPage:true});
  const wheel=page.getByRole('slider',{name:'Выбор цвета'}),brightness=page.getByRole('slider',{name:'Яркость'});
  const wheelBox=await wheel.boundingBox(),brightnessBox=await brightness.boundingBox();
  expect(wheelBox).toBeTruthy();expect(brightnessBox).toBeTruthy();
  const sampleProFrames=()=>page.evaluate(async()=>{
    const node=document.querySelector<HTMLElement>('.pro-sidebar-trigger')!;
    const frames:{color:string;width:number;height:number;left:number;top:number}[]=[];
    for(let index=0;index<24;index++){
      await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
      const style=getComputedStyle(node),rect=node.getBoundingClientRect();
      frames.push({color:style.borderTopColor,width:rect.width,height:rect.height,left:rect.left,top:rect.top});
    }
    return frames;
  });
  const frames=sampleProFrames();
  await wheel.click({position:{x:wheelBox!.width*.92,y:wheelBox!.height*.24}});
  const firstFrames=await frames;
  expect(firstFrames.every(frame=>!frame.color.includes('255, 255, 255'))).toBe(true);
  expect(new Set(firstFrames.map(frame=>`${frame.width}:${frame.height}:${frame.left}:${frame.top}`)).size).toBe(1);
  const secondFrames=sampleProFrames();
  await brightness.click({position:{x:brightnessBox!.width/2,y:brightnessBox!.height*.32}});
  const brightnessFrames=await secondFrames;
  expect(brightnessFrames.every(frame=>!frame.color.includes('255, 255, 255'))).toBe(true);
  await wheel.click({position:{x:wheelBox!.width*.72,y:wheelBox!.height*.9}});
  const hex=(await page.locator('.accent-wheel-current code').textContent())!.toUpperCase();
  expect(hex).toMatch(/^#[0-9A-F]{6}$/);
  await expect.poll(()=>page.locator('.pro-sidebar-trigger').evaluate(node=>getComputedStyle(node).borderTopColor)).not.toMatch(/255,\s*255,\s*255/);
  const after=await pro.boundingBox();
  expect(after).toMatchObject({x:geometry!.x,y:geometry!.y,width:geometry!.width,height:geometry!.height});
  await page.screenshot({path:info.outputPath('appearance-after-color-change.png'),fullPage:true});
  const profile=(await readRecords(page)).profile.local as Profile;
  expect(profile.settings.appearance?.customAccent?.toUpperCase()).toBe(hex);
  await page.reload();
  expect(((await readRecords(page)).profile.local as Profile).settings.appearance?.customAccent?.toUpperCase()).toBe(hex);
  expect(await page.locator('.pro-sidebar-trigger').evaluate(node=>getComputedStyle(node).borderTopColor)).not.toMatch(/255,\s*255,\s*255/);
});

test('CP-037 recommendation loading always resolves to a result or an actionable error without real AI calls',async({page})=>{
  let submitted:Record<string,unknown>|undefined;
  await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,configured:true,providerKind:'local',session:'synthetic-cp037',busy:false}}));
  await page.route('**/api/tutor',async route=>{
    if(route.request().method()==='POST'){submitted=route.request().postDataJSON();await new Promise(resolve=>setTimeout(resolve,650));return route.fulfill({status:503,json:{error:'synthetic failure'}});}
    return route.fulfill({json:{available:true,configured:true,providerKind:'local',session:'synthetic-cp037',busy:false}});
  });
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;
    profile.aiSetup={mode:'local',modelId:'synthetic'};
    profile.aiConsent={enabled:true,at:'2026-12-01T00:00:00Z'};
    profile.learningPreferences!.interests=[{kind:'language',languageId:'python'}];
    profile.selectedCourseId='web-workshop';
    profile.attempts=[{lessonId:'hello-web',at:'2026-12-01T00:00:00Z',passed:false,failedTests:[]}];
    await saveProfile(profile);
  });
  await page.goto('/#/');
  await page.reload();
  const loading=page.getByText('Подбираем рекомендацию…',{exact:true});
  await expect(loading).toBeVisible();
  await expect(page.getByRole('status').filter({hasText:'Не удалось получить рекомендацию. Попробуй ещё раз'})).toBeVisible();
  await expect(loading).toHaveCount(0);
  expect(submitted).toBeTruthy();
  const advice=JSON.stringify(submitted?.adviceRequest);
  expect(advice).not.toContain('hello-web');
  expect(advice).not.toContain('Веб-практикум');
});
