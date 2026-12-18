import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
import {learningRequest,tenLessonCurriculum} from './dynamic-fixtures.mjs';

test('automatic admission stops retrying a failed connection and offers manual recovery',async({page})=>{
  await seedSyntheticProfile(page);
  const route=await page.evaluate(async({request,plan})=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!,id=crypto.randomUUID(),at=new Date().toISOString();
    const node=plan.nodes[0].id;
    profile.aiSetup={mode:'api',modelId:'qwen3-4b-q4km'};
    profile.dynamicLearning={version:1,materials:{},programs:{[id]:{
      id,createdAt:at,providerKind:'cloud',request,proposal:plan,accepted:{at,curriculum:plan},
      materials:{},progress:{},guide:{version:1,enabled:true,currentNodeId:node,requested:[],decisions:[]}
    }}};
    await saveProfile(profile);return '#/studio/'+id+'/'+node;
  },{request:learningRequest,plan:tenLessonCurriculum});
  let checks=0,posts=0,available=false;
  await page.route('**/api/tutor/status*',r=>{
    checks++;
    return r.fulfill({json:{available,session:available?'synthetic-session':null,providerKind:'cloud'}});
  });
  await page.route('**/api/tutor/jobs/*',r=>{
    if(r.request().method()==='POST')posts++;
    return r.fulfill({status:202,json:{id:r.request().url().split('/').at(-1),state:'generating'}});
  });
  await page.goto('/'+route);
  await expect(page.getByRole('heading',{name:'Подключи ИИ, чтобы начать занятие',exact:true})).toBeVisible();
  // The connection gate and automatic driver may each check once.
  // The driver's second check happens after three seconds.
  await page.waitForTimeout(4000);
  const count=checks;
  await page.waitForTimeout(3500);
  expect(checks).toBe(count);expect(posts).toBe(0);
  available=true;
  await page.getByRole('button',{name:'Проверить снова',exact:true}).click();
  await page.getByRole('region',{name:'ИИ ведёт программу',exact:true}).getByRole('button',{name:'Повторить подготовку',exact:true}).click();
  await expect.poll(()=>posts).toBe(1);
  await page.waitForTimeout(1000);
  expect(posts).toBe(1);
});
