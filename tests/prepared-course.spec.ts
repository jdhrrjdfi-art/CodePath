import { expect, test, type Page } from '@playwright/test';
import { executionLanguages } from '../src/content/execution-contract.mjs';
import { lessons } from '../src/content/prepared/python-foundations.mjs';
import { readRecords, seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

const programId = 'prepared-python-foundations-v1';
const courseUrl = '/#/prepared/python-foundations-v1';
const first = lessons[0];
type PreparedLesson = typeof lessons[number];
const actionRank:Record<string,number> = {'single-choice':0,'multiple-choice':1,'find-error':2,'repair-code':3,'remove-line':3,'write-code':4};
const isCode = (kind:string) => ['repair-code','remove-line','write-code'].includes(kind);

test.use({locale:'ru-RU',reducedMotion:'reduce',serviceWorkers:'block'});

async function setup(page:Page, tutorReady = true) {
  const origin = new URL(test.info().project.use.baseURL!).origin;
  let catalogReads = 0, serverExecutions = 0;
  const inference: {intent:string;revisionNote:string;body:string}[]=[];
  await page.context().route('**/*', async route => {
    const request=route.request(),url=new URL(request.url());
    if(url.origin!==origin)return route.abort('blockedbyclient');
    if(url.pathname.startsWith('/api/accounts/'))return route.fulfill({json:url.pathname.endsWith('/config')?{configured:false}:{user:null,csrf:null}});
    if(url.pathname==='/api/tutor/status')return route.fulfill({json:{
      available:tutorReady,configured:true,state:tutorReady?'configured':'server-unavailable',
      session:tutorReady?'prepared-fixture-tutor':null,providerKind:'local',
    }});
    if(url.pathname==='/api/tutor/executions'&&request.method()==='GET') {
      catalogReads++;
      // No server runtime. PythonSession must actually run the installed browser Pyodide.
      return route.fulfill({json:{session:'prepared-fixture-catalog',languages:executionLanguages.map(language=>({...language,available:false}))}});
    }
    if(url.pathname.startsWith('/api/tutor/executions')) {
      if(request.method()==='POST')serverExecutions++;
      return route.fulfill({status:503,json:{error:'Server execution is disabled in this fixture'}});
    }
    if(/^\/api\/tutor(?:\/|$)/.test(url.pathname)) {
      if(request.method()==='POST') {
        const payload=request.postDataJSON();
        inference.push({intent:payload.intent,revisionNote:payload.revisionNote??'',body:request.postData()??''});
      }
      // Authored lessons should never reach inference. When explicitly switching to AI,
      // observe its submitted intent but don't ask a model to generate anything.
      if(/^\/api\/tutor\/jobs\/[a-f0-9-]+$/.test(url.pathname))return route.fulfill({json:{
        id:url.pathname.split('/').at(-1),state:'failed',error:'Synthetic request ends here',
        createdAt:Date.now(),expiresAt:Date.now()+60000,
      }});
      return route.fulfill({status:404,json:{error:'Unconfigured local test endpoint'}});
    }
    return route.continue();
  });
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const saved=(await loadProfile())!;
    // A fresh synthetic course with consent on; no remote credentials and no legacy first-lesson credit.
    const completed={...saved.completed};
    delete completed['python-first-program'];
    await saveProfile({...saved,completed,aiSetup:{mode:'local',modelId:'qwen3-4b-q4km'}});
  });
  await page.reload();
  return {inference,catalogReads:()=>catalogReads,serverExecutions:()=>serverExecutions,setTutorReady(value:boolean){tutorReady=value;}};
}

async function openPractice(page:Page) {
  const theory=page.getByRole('article',{name:'Теория персональной темы',exact:true});
  await expect(theory).toBeVisible();
  const practice=theory.getByRole('link',{name:'Перейти к заданиям',exact:true});
  for(let i=0;i<10&&!await practice.isVisible();i++)await theory.getByRole('button',{name:'Продолжить',exact:true}).click();
  await practice.click();
  await expect(page).toHaveURL(/\/practice$/);
  await expect(page.getByRole('region',{name:'Задания персональной темы',exact:true})).toBeVisible();
}

async function writePython(page:Page,source:string) {
  const editor=page.getByRole('textbox',{name:'Редактор python',exact:true});
  await editor.focus();await editor.press('ControlOrMeta+A');
  await editor.evaluate((element,text)=>{
    const clipboard=new DataTransfer();clipboard.setData('text/plain',text);
    element.dispatchEvent(new ClipboardEvent('paste',{clipboardData:clipboard,bubbles:true,cancelable:true}));
  },source);
  await expect.poll(async()=>Object.values((await readRecords(page)).drafts).some((draft:any)=>draft.source?.replace(/\r\n/g,'\n')===source.replace(/\r\n/g,'\n'))).toBe(true);
}

async function completePractice(page:Page,sample:PreparedLesson,includeNegative=false) {
  const activities=page.getByRole('region',{name:'Задания персональной темы',exact:true});
  const items=[...sample.lesson.practice.activitySet.items].sort((a,b)=>actionRank[a.kind]-actionRank[b.kind]);
  expect(items.map(item=>item.kind)).toEqual(['single-choice','multiple-choice','find-error','repair-code','write-code']);
  const saved=async()=> (await readStoredProfile(page)).dynamicLearning?.programs[programId]?.progress[sample.nodeId]?.activities;
  for(const [index,activity] of items.entries()) {
    await expect(activities.getByRole('heading',{level:2,name:activity.title,exact:true})).toBeVisible();
    if(isCode(activity.kind)) {
      const check=sample.lesson.practice.verification.checks.find(item=>item.activityId===activity.id)!;
      expect(check).toBeDefined();
      const attempts:[string,boolean][] = includeNegative ? [[check.incorrect,false],[check.reference,true]] : [[check.reference,true]];
      for(const [source,passed] of attempts) {
        await writePython(page,source);
        await activities.getByRole('button',{name:'Проверить',exact:true}).click();
        await expect.poll(async()=>{
          const attempt=(await saved())?.entries[activity.id]?.attempts.at(-1);
          return attempt?.code?.replace(/\r\n/g,'\n')===source.replace(/\r\n/g,'\n')?attempt.check:undefined;
        },{timeout:35000}).toMatchObject({assessment:'execution',activityId:activity.id,passed});
      }
    } else {
      const choices=activities.getByRole(activity.kind==='multiple-choice'?'checkbox':'radio');
      for(const answer of activity.answers)await choices.nth(answer).check();
      await activities.getByRole('button',{name:'Проверить',exact:true}).click();
      await expect(activities.locator('.test-success')).toBeVisible();
    }
    await expect(activities.getByText('Выполнено '+(index+1)+' из 5',{exact:true})).toBeVisible();
    if(index<4)await activities.getByRole('button',{name:'Следующее задание',exact:true}).click();
  }
  await expect.poll(async()=>(await saved())?.completedAt).toBeTruthy();
  const progress=(await saved())!;
  expect(Object.values(progress.entries).filter(item=>item.attempts.some(attempt=>attempt.passed))).toHaveLength(5);
  return progress;
}

test('prepared theory opens its exercises and returns to the same lesson',async({page})=>{
  const fixture=await setup(page);
  await page.goto(courseUrl+'/greetings');
  await expect(page.getByRole('heading',{name:'Текст и строки',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Перейти к заданиям',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Продолжить',exact:true}).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.study-chapter-heading')).toBeFocused();
  await expect(page.locator('.study-chapter-count')).toHaveText('Глава 2 / 2');
  await page.getByRole('link',{name:'Перейти к заданиям',exact:true}).click();
  await expect(page).toHaveURL(/#\/prepared\/python-foundations-v1\/greetings\/practice$/);
  await expect(page.getByRole('region',{name:'Задания персональной темы'}).getByRole('radio').first()).toBeVisible();
  await page.getByRole('link',{name:'Вернуться к теории',exact:true}).click();
  await expect(page).toHaveURL(/#\/prepared\/python-foundations-v1\/greetings$/);
  await expect(page.locator('.dynamic-theory-page')).toBeVisible();
  expect(fixture.inference).toEqual([]);
});

test('prepared first lesson checks all five tasks in browser Python, survives reload and opens the next lesson',async({page})=>{
  test.setTimeout(150000);
  const fixture=await setup(page);
  const before=await readStoredProfile(page);
  await page.goto(courseUrl);
  await expect(page.locator('.prepared-course-overview li')).toHaveCount(10);
  await expect(page.getByRole('link',{name:'Числа и вычисления',exact:true})).toHaveCount(0);
  await page.getByRole('link',{name:'Текст и строки',exact:true}).click();
  await expect(page).toHaveURL(/\/greetings$/);
  await expect(page.locator('.learning-source-label')).toHaveText('Готовый курс');
  await expect(page.getByText('Десять занятий, пять форм упражнений, без генерации ИИ',{exact:true})).toBeVisible();
  await openPractice(page);
  await expect(page.getByText(/Вопрос и ключ предложены ИИ|ключом модели/)).toHaveCount(0);
  const progress=await completePractice(page,first,true);
  await page.reload();
  await expect(page).toHaveURL(/\/greetings\/practice$/);
  await expect(page.getByText('Выполнено 5 из 5',{exact:true})).toBeVisible();
  const after=await readStoredProfile(page);
  expect(after.dynamicLearning?.programs[programId]?.progress.greetings.activities).toEqual(progress);
  expect(after.completed).toEqual(before.completed);
  expect(after.attempts).toEqual(before.attempts);
  await page.getByRole('link',{name:'Следующее занятие',exact:true}).click();
  await expect(page).toHaveURL(/\/arithmetic$/);
  await expect(page.getByRole('heading',{name:'Числа и вычисления',exact:true})).toBeVisible();
  expect(fixture.catalogReads()).toBeGreaterThan(0);
  expect(fixture.serverExecutions()).toBe(0);
  expect(fixture.inference).toEqual([]);
});

test('prepared routes require an available tutor and recover through their retry button without generating a lesson',async({page})=>{
  const fixture=await setup(page,false);
  await page.goto(courseUrl+'/greetings/practice');
  await expect(page.getByRole('heading',{name:'Подключи ИИ, чтобы начать занятие',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Настройки ИИ',exact:true})).toHaveAttribute('href','#/settings?section=ai');
  await expect(page.getByRole('region',{name:'Задания персональной темы'})).toHaveCount(0);
  expect((await readStoredProfile(page)).dynamicLearning?.programs[programId]).toBeUndefined();
  fixture.setTutorReady(true);
  await page.getByRole('button',{name:'Проверить снова',exact:true}).click();
  await expect(page.getByRole('region',{name:'Задания персональной темы'})).toBeVisible();
  expect(fixture.inference).toEqual([]);
});

test('prepared overview retains ten lessons across reload, language and theme changes',async({page})=>{
  const fixture=await setup(page);
  await page.goto(courseUrl);
  await expect(page.locator('.prepared-course-overview li')).toHaveCount(10);
  for(const theme of ['dark','light'] as const){
    await page.evaluate(async theme=>{
      const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
      const profile=(await loadProfile())!;
      await saveProfile({...profile,settings:{...profile.settings,theme,interfaceLanguage:'en'}});
    },theme);
    await page.reload();
    await expect(page.getByRole('heading',{name:'Python from your first programs',exact:true})).toBeVisible();
    await expect(page.locator('.prepared-course-overview li')).toHaveCount(10);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  await page.getByRole('link',{name:'Text and lines',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Text and lines',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  await page.getByRole('link',{name:'Go to exercises',exact:true}).click();
  await expect(page.getByRole('region',{name:'Personalized topic exercises',exact:true}).getByRole('radio').first()).toBeVisible();
  expect(fixture.inference).toEqual([]);
});

test('choosing AI from Home requests a new program instead of reusing the open authored course',async({page})=>{
  const fixture=await setup(page);
  await page.goto(courseUrl);
  await expect(page.locator('.prepared-course-overview li')).toHaveCount(10);
  const before=(await readStoredProfile(page)).dynamicLearning?.programs[programId];
  await page.goto('/');await page.reload();
  await page.locator('.interest-home-card').getByRole('button',{name:'Продолжить обучение',exact:true}).click();
  await expect.poll(()=>fixture.inference.map(job=>job.intent)).toEqual(['curriculum-plan']);
  await expect(page).not.toHaveURL(/#\/prepared\//);
  expect(fixture.inference[0].body).not.toContain('synthetic fixture code');
  expect(fixture.inference[0].revisionNote).not.toContain('print(');
  expect((await readStoredProfile(page)).dynamicLearning?.programs[programId]?.materials).toEqual(before?.materials);
});

test('all fifty prepared exercises complete via browser Python and reopen as a finished course',async({page})=>{
  test.setTimeout(600000);
  const fixture=await setup(page);
  await page.goto(courseUrl);
  await expect(page.locator('.prepared-course-overview li')).toHaveCount(10);
  await page.getByRole('link',{name:first.lesson.title,exact:true}).click();
  for(const [index,sample] of lessons.entries()){
    await expect(page.getByRole('heading',{name:sample.lesson.title,exact:true})).toBeVisible();
    await openPractice(page);
    await completePractice(page,sample);
    if(index+1<lessons.length)await page.getByRole('link',{name:'Следующее занятие',exact:true}).click();
  }
  await page.getByRole('link',{name:'Вернуться к программе',exact:true}).click();
  await page.reload();
  await expect(page).toHaveURL(/#\/prepared\/python-foundations-v1$/);
  await expect(page.locator('.prepared-course-overview li').filter({hasText:'✓'})).toHaveCount(10);
  const saved=(await readStoredProfile(page)).dynamicLearning?.programs[programId];
  expect(Object.values(saved?.progress??{}).filter(lesson=>lesson.activities?.completedAt)).toHaveLength(10);
  expect(fixture.serverExecutions()).toBe(0);
  expect(fixture.inference).toEqual([]);
});

test('prepared theory keeps its chapter on reload and browser Back from practice',async({page})=>{
  const fixture=await setup(page);
  await page.goto(courseUrl+'/greetings');
  const counter=page.locator('.study-chapter-count');
  await expect(counter).toHaveText('Глава 1 / 2');
  await page.evaluate(()=>history.replaceState({...history.state,existingFlag:true},''));
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await expect(counter).toHaveText('Глава 2 / 2');
  await page.reload();
  await expect(counter).toHaveText('Глава 2 / 2',{timeout:4000});
  await page.getByRole('link',{name:'Перейти к заданиям',exact:true}).click();
  await expect(page.getByRole('region',{name:'Задания персональной темы'})).toBeVisible();
  await page.goBack();
  await expect(counter).toHaveText('Глава 2 / 2');
  expect(await page.evaluate(()=>history.state?.existingFlag)).toBe(true);
  await page.getByRole('link',{name:'К программе',exact:true}).click();
  await page.getByRole('link',{name:'Текст и строки',exact:true}).click();
  await expect(counter).toHaveText('Глава 1 / 2');
  expect(fixture.inference).toEqual([]);
});
