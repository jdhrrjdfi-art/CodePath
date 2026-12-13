import {expect, test} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
import {readStoredProfile} from './onboarding-helpers';
import {learningRequest, tenLessonCurriculum, material} from './dynamic-fixtures.mjs';

test('all twenty languages remain visible when editing a custom language', async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.getByRole('button',{name:'Начать настройку'}).click();
  await page.getByRole('button',{name:/Веб-разработка/}).click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  const options=page.locator('button[data-interest^="language:"]:visible');
  await expect(options).toHaveCount(20);
  await page.getByRole('button',{name:'JavaScript',exact:true}).click();
  await page.getByRole('button',{name:'Любой язык',exact:true}).click();
  await expect(options).toHaveCount(20);
  await page.getByPlaceholder('Например, Zig').fill('Gleam');
  await page.getByRole('button',{name:'Добавить',exact:true}).click();
  await expect(options).toHaveCount(20);
  await expect(page.getByRole('button',{name:'JavaScript',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('button',{name:'Gleam',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Gleam',exact:true}).click();
  await expect(page.getByRole('button',{name:'Gleam',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'JavaScript',exact:true})).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('JavaScript leaves web practice in the catalogue until explicit enrollment',async({page})=>{
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;
    profile.learningPreferences!.interests=[{kind:'language',languageId:'javascript'}];
    profile.selectedCourseId='web-workshop';
    await saveProfile(profile);
  });
  await page.goto('/#/learn');
  await page.reload();
  const personal=page.locator('.path-personal-program');
  await expect(personal).toHaveCount(1);
  await expect(personal.locator('h2')).toHaveText('JavaScript');
  await expect(page.locator('.my-path-page')).not.toContainText('Веб-практикум');
  await expect(page.getByRole('link',{name:'Каталог курсов',exact:true})).toHaveCount(0);
  await page.goto('/#/learn?catalog=1');
  const web=page.locator('.path-course-card').filter({hasText:'Веб-практикум'});
  await expect(web.getByRole('button',{name:'Изучать',exact:true})).toBeVisible();
  await web.getByRole('link',{name:'Все уроки'}).click();
  expect((await readStoredProfile(page)).learningPreferences?.interests).toHaveLength(1);
  await page.getByRole('button',{name:'Изучать',exact:true}).click();
  await expect.poll(async()=>(await readStoredProfile(page)).learningPreferences?.interests).toContainEqual({kind:'course',courseId:'web-workshop'});
  await page.goto('/#/learn');
  await page.reload();
  await expect(web).toHaveClass(/is-active/);
  await expect(personal).toHaveCount(1);
  await expect(web).toContainText('1/6');
});

test('legacy quiz completion counts and resumes the next available personal step after reload', async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await seedSyntheticProfile(page);
  await page.evaluate(async({request,plan,content})=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;
    const id=crypto.randomUUID(),at=new Date().toISOString();
    profile.aiSetup={mode:'api',modelId:'qwen3-4b-q4km'};
    const materialId=crypto.randomUUID();
    profile.dynamicLearning={version:1,materials:{[materialId]:{
      id:materialId,createdAt:at,providerKind:'cloud',content,validation:{version:1,at,referencePassed:true,negativeRejected:true}
    }},programs:{[id]:{
      id,createdAt:at,providerKind:'cloud',request,proposal:plan,accepted:{at,curriculum:plan},
      materials:{'rectangle-area':materialId},progress:{'rectangle-area':{quizPassedAt:at,hintLevel:0,attempts:[]}}
    }}};
    await saveProfile(profile);
  },{request:learningRequest,plan:tenLessonCurriculum,content:material});
  await page.goto('/#/learn');
  await page.reload();
  const card=page.locator('.path-personal-program');
  await expect(card.getByRole('progressbar')).toHaveAttribute('aria-valuenow','1');
  await expect(card.locator('.path-now h3')).toHaveText('Составные фигуры');
  await card.locator('summary').click();
  await expect(card.locator('[aria-current=step]')).toHaveAttribute('href',/compound-area$/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('all explicitly chosen courses remain in My Path without the unchosen catalogue',async({page})=>{
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const p=(await loadProfile())!;
    p.learningPreferences!.interests=[{kind:'course',courseId:'python-basics'},{kind:'course',courseId:'web-workshop'}];
    p.selectedCourseId='web-workshop';
    await saveProfile(p);
  });
  await page.goto('/#/learn');
  await expect(page.locator('.path-course-card')).toHaveCount(2);
  await expect(page.locator('.path-course-card').filter({hasText:'Веб-практикум'})).toHaveCount(1);
  await expect(page.getByRole('link',{name:'Каталог курсов',exact:true})).toHaveCount(0);
  expect((await readStoredProfile(page)).learningPreferences!.interests).toHaveLength(2);
});

test('choosing a catalogue course within a selected direction records explicit enrolment',async({page})=>{
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const {getCourse}=await import('/src/content/catalog.ts');
    const p=(await loadProfile())!;
    p.learningPreferences!.interests=[{kind:'direction',directionId:getCourse('web-workshop')!.directionId}];
    p.selectedCourseId='web-workshop';
    await saveProfile(p);
  });
  await page.goto('/#/learn?catalog=1');
  const web=page.locator('.path-course-card').filter({hasText:'Веб-практикум'});
  await web.getByRole('button',{name:'Изучать',exact:true}).click();
  await expect.poll(async()=>(await readStoredProfile(page)).learningPreferences!.interests).toContainEqual({kind:'course',courseId:'web-workshop'});
  await expect(page.locator('.path-course-card').filter({hasText:'Веб-практикум'})).toHaveClass(/is-active/);
  await expect(page.locator('.my-path-page').getByRole('heading',{name:'Веб-практикум',exact:true})).toHaveCount(1);
  await page.goto('/#/');
  const cards=page.locator('.home-advice-card');
  await expect(cards).toHaveCount(3);
  const first=await cards.first().locator('h3').innerText();
  await cards.first().locator('.advice-dismiss').click();
  await expect.poll(()=>cards.locator('h3').allTextContents()).not.toContain(first);
  await page.evaluate(async({curriculum,request})=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const p=(await loadProfile())!,at=new Date().toISOString();
    p.dynamicLearning={version:1,materials:{},programs:{'shared-direction':{
      id:'shared-direction',createdAt:at,providerKind:'cloud',
      request:{...request,subject:{kind:'topic',key:'course:web-workshop',title:'Веб-практикум'}},
      proposal:curriculum,accepted:{at,curriculum},materials:{},progress:{}
    }}};
    await saveProfile(p);
  },{curriculum:tenLessonCurriculum,request:learningRequest});
  await page.goto('/#/learn');
  await page.reload();
  await expect(page.locator('.path-personal-program')).toHaveCount(1);
  await expect(page.locator('.my-path-page').getByRole('heading',{name:'Веб-практикум',exact:true})).toHaveCount(1);
  expect((await readStoredProfile(page)).completed['hello-web']).toBeTruthy();
  expect((await readStoredProfile(page)).dynamicLearning!.programs['shared-direction']).toBeTruthy();
});
