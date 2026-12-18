import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { learningRequest, tenLessonCurriculum, material } from './dynamic-fixtures.mjs';

test.use({locale:'en-US', reducedMotion:'reduce', serviceWorkers:'block'});

for (const other of [false, true]) test('My Path resumes the displayed saved course without silently generating or opening a different course: '+other, async ({page}, info) => {
  const origin = new URL(info.project.use.baseURL!).origin;
  const submissions: string[] = [];
  await page.route('**/*', route => {
    const req=route.request(), url=new URL(req.url());
    if(url.origin!==origin) return route.abort('blockedbyclient');
    if(url.pathname.startsWith('/api/')) {
      if(req.method()==='POST' && url.pathname.startsWith('/api/tutor')) submissions.push(url.pathname);
      if(url.pathname==='/api/tutor/status') return route.fulfill({json:{available:true,configured:true,state:'configured',providerKind:'local',session:'synthetic'}});
      if(url.pathname.startsWith('/api/accounts/')) return route.fulfill({json:{configured:false,user:null,csrf:null}});
      return route.fulfill({status:404,json:{error:'synthetic fixture, no model'}});
    }
    return route.continue();
  });
  await seedSyntheticProfile(page,{interfaceLanguage:'en'});
  await page.evaluate(async({request,plan,other,content})=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const p=(await loadProfile())!, at='2026-12-17T12:00:00.000Z';
    p.aiSetup={mode:'local',modelId:'qwen3-4b-q4km'};
    const ru={id:'saved-ru',providerKind:'local' as const,createdAt:at,request:{...request,locale:'ru' as const},proposal:plan,accepted:{at,curriculum:plan},materials:{'rectangle-area':'material-ru'},progress:{'rectangle-area':{quizPassedAt:at,hintLevel:0,attempts:[]}}};
    const en={...ru,id:'other-en',request:{...request,locale:'en' as const},accepted:{at:'2026-12-16T12:00:00.000Z',curriculum:plan},materials:{},progress:{}};
    p.dynamicLearning={version:1,materials:{'material-ru':{id:'material-ru',createdAt:at,providerKind:'local',content,validation:{version:1,at,referencePassed:true,negativeRejected:true}}},programs:{[ru.id]:ru,...(other?{[en.id]:en}:{})}};
    await saveProfile(p);
  },{request:learningRequest,plan:tenLessonCurriculum,other,content:material});
  await page.goto('/#/learn');
  await page.reload();
  const card=page.locator('.path-personal-program');
  await expect(card.getByRole('progressbar')).toHaveAttribute('aria-valuenow','1');
  await card.getByText('Continue learning',{exact:true}).click();
  await expect.poll(()=>({hash:new URL(page.url()).hash,submissions}),{timeout:5000}).toEqual({hash:'#/studio/saved-ru/compound-area',submissions:[]});
  await expect(page.getByRole('heading',{name:'Lesson language',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Read original',exact:true})).toHaveAttribute('href','#/studio/saved-ru/compound-area?original=1');
});
