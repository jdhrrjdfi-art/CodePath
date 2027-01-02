import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { createTutorServer } from '../server/app.mjs';
import { listenForHttpTests } from '../server/test-http.mjs';
import { loadLocalPythonCheck } from '../server/local-lesson-check.mjs';
import { EmbeddedProvider } from '../server/embedded-provider.mjs';
import { curriculum, lessons } from '../src/content/prepared/python-foundations.mjs';

// A fixture provider tests the actual HTTP job server, UI, IndexedDB, and Pyodide.
// Set CODEPATH_E2E_REAL_QWEN=vulkan|cuda|cpu for a real model; never the default.
const real = process.env.CODEPATH_E2E_REAL_QWEN;
const profile = (page: Page) => page.evaluate(async () => (await import('/src/storage/database.ts')).loadProfile());
type JobPoll = {
  status:number; state:string|null; validationStage:string|null; validationReason:string|null;
  nodeId:string|null; intent:string|null;
};
const safeField = (value:unknown) => typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/.test(value)?value:null;
const terminalFailures = new Set(['failed','cancelled']);
const browserFailures = new Set(['failed','disconnected','cancelled']);
const registry = (page: Page) => page.evaluate(async () => {
  const draft = await (await import('/src/storage/database.ts')).loadSourceDraft('generation', 'jobs-v1');
  return draft ? JSON.parse(draft.source).jobs.map(({id,input,phase}:any)=>({id,intent:input.intent,phase})) : [];
});
const button = (page: Page, name: string) => page.getByRole('button', {name, exact:true});
const actionRank:Record<string,number> = {'single-choice':0,'multiple-choice':1,'find-error':2,'repair-code':3,'remove-line':3,'write-code':4};
const isCode = (kind: string) => ['repair-code','remove-line','write-code'].includes(kind);
const jobTimeout = real ? 240000 : 40000;

test.skip(!process.env.CODEPATH_E2E_PORT || ['5173','5174','8787'].includes(process.env.CODEPATH_E2E_PORT), 'Pass a dedicated CODEPATH_E2E_PORT to run this integrated Python smoke.');
test.use({locale:'ru-RU',reducedMotion:'reduce',serviceWorkers:'block',trace:'off',screenshot:'off',video:'off'});

const pythonSkills = new Set(['script','output','variable','general','input','arithmetic','loop']);
function traceLocalRoutes(provider:EmbeddedProvider) {
  const seen=new Set<string>();
  const respond=provider.respond.bind(provider);
  provider.respond=async (ctx:any,signal:AbortSignal)=>{
    const trace=(stage:string,classifierResult:string|null=null)=>{
      const nodeId=safeField(ctx.node?.id), key=nodeId+':'+stage;
      if(seen.has(key))return;seen.add(key);
      const title=typeof ctx.node?.title==='string'?ctx.node.title.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,150):null;
      console.log('Local Python route: '+JSON.stringify({nodeId,title,stage,
        pythonSkill:pythonSkills.has(ctx.pythonSkill)?ctx.pythonSkill:null,classifierResult,
        transport:safeField(ctx.lessonTransport),pythonVariableDraft:ctx.pythonVariableDraft===true,
        groundedLiteralOutput:ctx.groundedLiteralOutput===true}));
    };
    if(ctx.intent!=='curriculum-material'||!ctx.node||ctx.runtimeLanguage!=='python')return respond(ctx,signal);
    if(ctx.classifyPython===true) {
      try {
        const result=await respond(ctx,signal);
        const route=result as {skill?:string;outputOnly?:boolean}|null;
        const outcome=route?.skill&&pythonSkills.has(route.skill)?route.skill:
          typeof route?.outputOnly==='boolean'?(route.outputOnly?'legacy-output':'legacy-other'):'invalid';
        trace('classifier',outcome);
        return result;
      } catch(problem) {trace('classifier','unavailable');throw problem;}
    }
    trace(ctx.pythonVariableDraft===true?'variable-draft':ctx.groundedOutline===true?'grounded-outline':
      ctx.groundedLiteralOutput===true?'grounded-literal-output':ctx.compactRepair?'compact-repair':'material-draft');
    return respond(ctx,signal);
  };
}

async function getProgram(page:Page) {
  const state=(await profile(page))?.dynamicLearning;
  const program=Object.values(state?.programs??{}).find(p=>p.request.subject.key==='python'&&p.providerKind==='local');
  return {state,program};
}
async function waitEvidence<T>(page:Page, label:string, read:()=>Promise<T|undefined>, polls:ReadonlyMap<string,JobPoll>):Promise<T> {
  const until=Date.now()+jobTimeout;
  while(Date.now()<until) {
    const failed=(await registry(page)).find((j:any)=>browserFailures.has(j.phase));
    if(failed)throw new Error(label+': '+JSON.stringify({registry:failed,http:polls.get(failed.id)??null}));
    const value=await read();if(value!==undefined)return value;
    await new Promise(resolve=>setTimeout(resolve,350));
  }
  const pending=await registry(page);
  throw new Error(label+' timed out: '+JSON.stringify(pending.map((job:any)=>({registry:job,http:polls.get(job.id)??null}))));
}

async function begin(page:Page) {
  await page.goto('/');
  await button(page,'Начать настройку').click();
  await button(page,'Группа: ИИ и данные').click();
  await button(page,'Продолжить').click();
  await button(page,'Python').click();
  await button(page,'Продолжить').click();
  // The available built-in server hides Connect for a fresh guest.
  await button(page,'Завершить настройку').click();
  await expect(page.locator('.setup-screen')).toHaveCount(0);
  console.log('Stage: onboarding complete');
  await page.goto('/#/studio');
  await page.getByRole('combobox',{name:'Что изучать',exact:true}).selectOption('language:python');
  await page.getByRole('textbox',{name:'Зачем тебе это? Необязательно',exact:true}).fill(process.env.CODEPATH_E2E_PYTHON_GOAL ??
    'Освоить Python с нуля: запустить первую программу и вывести строки через print. Затем разобраться с переменными, вводом и простым циклом.');
  await button(page,'Продолжить обучение').click();
}
async function visitPractice(page:Page) {
  await expect(page.getByRole('article',{name:'Теория персональной темы',exact:true})).toBeVisible();
  const next=page.getByRole('link',{name:'Перейти к заданиям',exact:true});
  for(let i=0;i<10&&!await next.isVisible();i++)await button(page,'Продолжить').click();
  await next.click();
  await expect(page).toHaveURL(/\/practice$/);
}

async function writePython(page:Page, source:string) {
  const editor=page.getByRole('textbox',{name:/Редактор python/i});
  await page.locator('.dynamic-editor .monaco-editor .view-lines').click(); await editor.press('ControlOrMeta+A');
  await editor.evaluate((el,text)=>{
    const data=new DataTransfer();data.setData('text/plain',text);
    el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
  },source);
}
async function completePractice(page:Page, programId:string, nodeId:string, content:any) {
  const activities=page.getByRole('region',{name:'Задания персональной темы',exact:true});
  const items=[...content.activitySet.items].sort((a,b)=>actionRank[a.kind]-actionRank[b.kind]);
  const checks=content.practice.verification?.checks??[];
  expect(items).toHaveLength(5);
  expect(items.filter(item=>isCode(item.kind))).toHaveLength(2);
  for(const [index,activity] of items.entries()) {
    await expect(activities).toBeVisible();
    if(isCode(activity.kind)) {
      if(!real&&process.env.CODEPATH_E2E_PRACTICE_SCREENSHOT==='1'&&nodeId===curriculum.nodes[0].id&&index===3) {
        await expect(activities.getByRole('textbox',{name:/Редактор python/i})).toBeVisible();
        const screenshot=test.info().outputPath('codepath-python-practice-fixture.png');
        await page.screenshot({path:screenshot,fullPage:true,animations:'disabled'});
        console.log('Fixture screenshot: '+screenshot);
      }
      const check=checks.find((candidate:any)=>candidate.activityId===activity.id);
      expect(check,'executable task has an independent reference and a known failing example').toBeTruthy();
      expect(check.incorrect).not.toEqual(check.reference);
      for(const [source,passed] of [[check.incorrect,false],[check.reference,true]] as const) {
        await writePython(page,source);
        const normalize=(code:string|undefined)=>code?.replace(/\r\n/g,'\n');
        const label=nodeId+':'+activity.id+':'+(passed?'positive':'negative');
        const materialId=(await getProgram(page)).program?.materials[nodeId];
        expect(materialId).toBeTruthy();
        const reviewed=content.practice.kind==='model-review-v1';
        const draftKey=reviewed?{language:'dynamic',id:'review:'+programId+':'+nodeId+':'+materialId+':'+activity.id}
          :{language:'python',id:'dynamic:'+programId+':'+nodeId+':'+materialId+':activity-v1:'+activity.id};
        let draft:string|undefined;
        try {
          await expect.poll(async()=>{
            draft=await page.evaluate(async key=>(await (await import('/src/storage/database.ts')).loadSourceDraft(key.language,key.id))?.source,draftKey);
            return normalize(draft??activity.starter)===normalize(source);
          },{timeout:7000,message:'Editor saved exact case '+label}).toBe(true);
          await activities.getByRole('button',{name:/^Проверить(?: запуском)?$/}).click();
          await expect.poll(async()=>{
            const progress=(await profile(page))?.dynamicLearning?.programs[programId]?.progress[nodeId];
            const last=progress?.activities?.entries[activity.id]?.attempts.at(-1);
            return normalize(last?.code)===normalize(source)?last?.check:undefined;
          },{timeout:35000,message:'Saved execution assessment '+label}).toMatchObject({passed,assessment:'execution'});
        } catch(problem) {
          const current=(await profile(page))?.dynamicLearning?.programs[programId]?.progress[nodeId]?.activities;
          const last=current?.entries[activity.id]?.attempts.at(-1);
          const ui=await page.getByRole('alert').allTextContents();
          const status=await activities.getByRole('status').allTextContents();
          console.error('Practice diagnostic '+JSON.stringify({label,current:current?.currentId,draftLength:draft?.length,expectedLength:source.length,
            lastLength:last?.code?.length,assessment:last?.check?.assessment,passed:last?.passed,
            storageWarning:ui.some(value=>/хранилищ|сохран|вкладк|профил/i.test(value)),
            runtimeWarning:ui.some(value=>/python|запуск|исполн/i.test(value)),
            stillRunning:status.some(value=>/выполняет|провер/i.test(value))}));
          throw problem;
        }
      }
    } else {
      const role=activity.kind==='multiple-choice'?'checkbox':'radio';
      const inputs=activities.getByRole(role);
      for(const answer of activity.answers)await inputs.nth(answer).check();
      await activities.getByRole('button',{name:/^Проверить(?: ответ)?$/}).click();
    }
    await expect(activities.getByText('Выполнено '+(index+1)+' из 5',{exact:true})).toBeVisible();
    if(index<4)await button(page,'Следующее задание').click();
  }
  await expect.poll(async()=>(await profile(page))?.dynamicLearning?.programs[programId]?.progress[nodeId]?.activities?.completedAt).toBeTruthy();
  const progress=(await profile(page))?.dynamicLearning?.programs[programId]?.progress[nodeId];
  expect(progress?.activities?.completedAt).toBeTruthy();
  expect(Object.values(progress?.activities?.entries??{}).filter(e=>e.attempts.some(a=>a.passed))).toHaveLength(5);
}

test('Python studio: saved generation survives reload; complete two real executable lessons',async({page,context,baseURL})=>{
  test.setTimeout(real?780000:180000);
  page.setDefaultTimeout(20000);
  const origin=new URL(baseURL!).origin;
  const port=new URL(origin).port;
  if(!process.env.CODEPATH_E2E_PORT||['5173','5174','8787'].includes(port))throw new Error('Explicit isolated CODEPATH_E2E_PORT required (not 5173, 5174, 8787).');
  const submissions:{id:string;intent:string;nodeId:string|null}[]=[];
  const observations:{id:string;afterReload:boolean}[]=[];
  const lastPoll=new Map<string,JobPoll>();
  const reportedPolls=new Set<string>();
  const waitFor=<T,>(label:string,read:()=>Promise<T|undefined>)=>waitEvidence(page,label,read,lastPoll);
  let afterReload=false, deletes=0;
  let release!:()=>void;
  const held=new Promise<void>(resolve=>{release=resolve;});
  const suffix=real===undefined?undefined:({vulkan:'-vulkan',cuda:'-cuda',cpu:''} as Record<string,string>)[real];
  if(real!==undefined&&suffix===undefined)throw new Error('CODEPATH_E2E_REAL_QWEN must be vulkan, cuda or cpu.');
  const provider=real?new EmbeddedProvider({resourceRoot:path.resolve(process.cwd(),'../CodePathAI-native-resources/windows-qwen3-4b-q4km'+suffix)}):{
    // Match the built-in pool status expected by setup. Generation stays on the loopback fixture.
    kind:'local',engine:'cloudflare',
    async status(){return {available:true,model:'auto',state:'configured'};},
    async respond(ctx:any,signal:AbortSignal) {
      if(ctx.intent==='curriculum-plan')return curriculum;
      if(ctx.intent==='curriculum-material'){
        if(ctx.node.id===curriculum.nodes[0].id)await Promise.race([held,new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))]);
        const fixture=lessons.find(lesson=>lesson.nodeId===ctx.node.id);
        if(!fixture)throw new Error('Missing fixture for '+ctx.node.id);
        return {lesson:{...fixture.lesson,sections:fixture.lesson.sections.map((s,index)=>index===1?{...s,body:s.body+' Это занятие закрепляет тему «'+fixture.lesson.title+'».'}:s)}};
      }
      if(ctx.intent==='curriculum-next'){
        const done=new Set(ctx.guidance.completedNodeIds);
        const next=ctx.curriculum.nodes.find((n:any)=>!done.has(n.id)&&n.prerequisites.every((id:string)=>done.has(id)));
        return {kind:'continue',nextNodeId:next.id,reinforcement:null,reason:'Контрольный следующий шаг после прохождения всех заданий.'};
      }
      return {text:'Контрольный ответ тестового наставника.'};
    },
  };
  const tutor=createTutorServer({origin,provider,jobOptions:{loadLocalPythonCheck},hourlyLimit:100,dailyLimit:100,generationTimeoutMs:220000});
  try {
    if(provider instanceof EmbeddedProvider){
      traceLocalRoutes(provider);
      await provider.prepare();
      const status=await provider.status();expect(status.available,'real Qwen available').toBe(true);
      console.log('Local model:',status.model,status.computeBackend);
      // Exercise only this test's owned local model, not the user's running API.
      if(process.env.CODEPATH_E2E_MODEL_WAKE==='1'){
        expect(provider.sleep(),'idle isolated provider can stop').toBe(true);
        await provider.whenStopped();
        expect(await provider.status()).toMatchObject({available:true,state:'model-idle'});
        console.log('Stage: isolated model stopped; first admitted browser job must wake it');
      }
    }
    await listenForHttpTests(tutor);
    const backend='http://127.0.0.1:'+(tutor.address() as {port:number}).port;
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort('blockedbyclient');
      if(url.pathname.startsWith('/api/accounts/'))return route.fulfill({json:url.pathname.endsWith('/config')?{configured:false}:{user:null,csrf:null}});
      if(!/^\/api\/tutor(?:\/|$)/.test(url.pathname))return route.continue();
      const id=url.pathname.match(/^\/api\/tutor\/jobs\/([^/]+)$/)?.[1];
      const method=route.request().method();
      if(id&&method==='DELETE')deletes++;
      if(id&&method==='GET')observations.push({id,afterReload});
      try {
        const response=await route.fetch({url:backend+url.pathname+url.search,maxRedirects:0});
        if(id&&method==='POST'&&response.ok()){
          const {intent,nodeId}=route.request().postDataJSON();
          submissions.push({id,intent,nodeId});
        }
        if(id&&method==='GET') {
          const body=await response.json().catch(()=>null);
          const meta=submissions.find(job=>job.id===id);
          const poll:JobPoll={status:response.status(),state:safeField(body?.state),
            validationStage:safeField(body?.validationStage),validationReason:safeField(body?.validationReason),
            nodeId:safeField(meta?.nodeId),intent:safeField(meta?.intent)};
          lastPoll.set(id,poll);
          if(!response.ok()||(poll.state&&terminalFailures.has(poll.state))) {
            const summary=JSON.stringify({id,...poll});
            if(!reportedPolls.has(summary)){reportedPolls.add(summary);console.error('Non-publishing tutor job GET: '+summary);}
          }
        }
        await route.fulfill({response});
      } catch { await route.abort().catch(()=>{}); }
    });
    console.log('Stage: onboarding and selecting Python');
    await begin(page);
    console.log('Stage: plan submitted');
    const first=await waitFor('first lesson submitted',async()=>submissions.find(job=>job.intent==='curriculum-material'));
    const p1=await waitFor('first guided program saved',async()=> (await getProgram(page)).program);
    expect(first.nodeId).toBeTruthy();
    console.log('Stage: first lesson submitted, navigating and reloading');
    await page.goto('/#/progress');
    await page.reload();
    afterReload=true;
    await expect.poll(()=>observations.some(row=>row.id===first.id&&row.afterReload),{timeout:15000}).toBe(true);
    release();
    console.log('Stage: reconnected to original first lesson job');
    const savedLesson=async (nodeId:string)=>{
      const {program,state}=await getProgram(page);
      const id=program?.materials[nodeId];return id?state?.materials[id]:undefined;
    };
    const firstContent=await waitFor('saved first lesson',()=>savedLesson(first.nodeId!));
    console.log('Stage: lesson 1 saved',firstContent.content.title);
    expect(firstContent.validation).toMatchObject({referencePassed:true,negativeRejected:true,activitySetVersion:1});
    expect(submissions.filter(job=>job.intent==='curriculum-material'&&job.nodeId===first.nodeId).map(job=>job.id)).toEqual([first.id]);
    await page.goto('/#/studio/'+p1.id+'/'+first.nodeId);
    await visitPractice(page);
    console.log('Stage: completing first practice');
    await completePractice(page,p1.id,first.nodeId!,firstContent.content);
    console.log('Stage: lesson 1 5/5; waiting for automatic second lesson');
    const next=await waitFor('automatic next lesson',async()=>{
      const {program}=await getProgram(page);const nodeId=program?.guide?.currentNodeId;
      if(!nodeId||nodeId===first.nodeId)return;
      const lesson=await savedLesson(nodeId);return lesson?{nodeId,lesson}:undefined;
    });
    console.log('Stage: lesson 2 saved',next.lesson.content.title);
    expect(next.lesson.id).not.toBe(firstContent.id);
    expect(next.lesson.validation).toMatchObject({referencePassed:true,negativeRejected:true,activitySetVersion:1});
    await page.getByRole('link',{name:'Вернуться к программе',exact:true}).click();
    await page.getByRole('link',{name:'Продолжить обучение',exact:true}).click();
    expect(new URL(page.url()).hash).toBe('#/studio/'+p1.id+'/'+next.nodeId);
    await visitPractice(page);
    console.log('Stage: completing second practice');
    await completePractice(page,p1.id,next.nodeId,next.lesson.content);
    await page.reload();
    const {program}=await getProgram(page);
    expect(program?.progress[first.nodeId!]?.activities?.completedAt).toBeTruthy();
    expect(program?.progress[next.nodeId]?.activities?.completedAt).toBeTruthy();
    expect(deletes).toBe(0);
    console.log(JSON.stringify({mode:real?'live-qwen-'+real:'fixture-model-only',first:{node:first.nodeId,title:firstContent.content.title},second:{node:next.nodeId,title:next.lesson.content.title},turns:submissions,completedExercises:10,manualCancellations:deletes}));
  } finally {
    release();
    await page.close().catch(()=>{});
    tutor.closeAllConnections();
    if(tutor.listening)await new Promise<void>(resolve=>tutor.close(()=>resolve()));
    if(provider instanceof EmbeddedProvider){provider.dispose();await provider.whenStopped();}
  }
});
