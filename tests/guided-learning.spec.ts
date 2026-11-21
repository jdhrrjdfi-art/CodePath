import {openLearningOptions} from './learning-options-helpers';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createTutorServer } from '../server/app.mjs';
import { tenLessonCurriculum as curriculum, material } from './dynamic-fixtures.mjs';
import { readRecords, seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile, mockAiSetup } from './onboarding-helpers';

function conceptualLesson(index: number) {
  return { ...structuredClone(material), title: 'Контролируемая тема ' + index, practice: { kind: 'unavailable', reason: 'Концептуальная тема геометрии без запуска программ' },
    sections: material.sections.map(section => ({ ...section, example: null, body: section.body + ' Тема ' + index })),
    activitySet: { version: 1, items: Array.from({ length: 5 }, (_, position) => ({ id: 'question-' + position, kind: position % 2 ? 'multiple-choice' : position === 2 ? 'find-error' : 'single-choice',
      title: 'Проверка ' + (position + 1), prompt: 'Контролируемое условие темы ' + index + ', вопрос ' + (position + 1),
      options: ['Вариант A', 'Вариант B', 'Вариант C'], answers: position % 2 ? [0, 1] : [0], explanation: 'Объяснение контрольной фикстуры, не ответ настоящей модели.', starter: null })) } };
}
async function backend(context: BrowserContext, respond: (input: any, signal: AbortSignal) => Promise<unknown>) {
  const origin = test.info().project.use.baseURL as string;
  const server = createTutorServer({ origin, provider: { kind: 'cloud', respond }, hourlyLimit: 100, dailyLimit: 100 });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
  await context.route(/\/api\/tutor(?:\/status|\/jobs\/[a-f0-9-]+)?$/, async route => {
    try { const response = await route.fetch({ url: base + new URL(route.request().url()).pathname }); await route.fulfill({ response }); }
    catch { await route.abort().catch(() => {}); }
  });
  return async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); };
}
async function begin(page: Page) {
  await page.goto('/#/studio');
  await page.getByRole('combobox', { name: 'Что изучать', exact: true }).selectOption('topic');
  await page.getByRole('textbox', { name: 'Тема или специализация', exact: true }).fill('Геометрия');
  await page.getByRole('textbox', { name: 'Зачем тебе это? Необязательно', exact: true }).fill('Хочу понимать расчёты для своих проектов');
  await openLearningOptions(page);
  await expect(page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Продолжить обучение', exact: true }).click();
}
async function answerTopic(page: Page, wrongFirst = false) {
  const activities = page.getByRole('region', { name: 'Задания персональной темы', exact: true });
  for (let position = 0; position < 5; position++) {
    if (wrongFirst && position === 0) {
      await activities.getByRole('radio', { name: 'Вариант C', exact: true }).check();
      await activities.getByRole('button', { name: 'Проверить ответ', exact: true }).click();
    }
    const role = position % 2 ? 'checkbox' : 'radio';
    await activities.getByRole(role, { name: 'Вариант A', exact: true }).check();
    if (position % 2) await activities.getByRole('checkbox', { name: 'Вариант B', exact: true }).check();
    await activities.getByRole('button', { name: 'Проверить ответ', exact: true }).click();
    if (position < 4) await activities.getByRole('button', { name: 'Следующее задание', exact: true }).click();
  }
}

test('one start prepares a course, resumes the same job, inserts model-selected reinforcement inline and preserves old results', async ({ page, context }) => {
  test.setTimeout(120000);
  const contexts: any[] = [];
  let release!: (value: unknown) => void;
  let lessons = 0;
  const close = await backend(context, async input => {
    contexts.push(input);
    if (input.intent === 'curriculum-plan') return curriculum;
    if (input.intent === 'curriculum-material') {
      lessons++;
      if (lessons === 1) return await new Promise(resolve => { release = resolve; });
      return conceptualLesson(lessons);
    }
    return input.node.id === 'rectangle-area' ? { kind: 'reinforce', nextNodeId: input.node.id, reinforcement: { title: 'Закрепление возвращаемого значения', outcome: 'Разобрать другое условие без готового ответа.' }, reason: 'В сводке есть одна ошибка в теоретическом вопросе; предлагаю другой пример.' } : { kind: 'continue', nextNodeId: 'compound-area', reinforcement: null, reason: 'Закрепление выполнено. Следующая тема доступна.' };
  });
  try {
    await seedSyntheticProfile(page); const before = await readRecords(page);
    await begin(page);
    await expect.poll(() => contexts.length).toBe(2);
    const topic = page.url();
    expect(topic).toContain('/rectangle-area');
    await page.goto('/#/progress'); await page.reload();
    const other = await context.newPage(); await other.goto('about:blank'); await other.bringToFront();
    release(conceptualLesson(1));
    await expect.poll(async () => Object.keys((await readStoredProfile(page)).dynamicLearning?.materials ?? {})).toHaveLength(1);
    await page.bringToFront(); await page.goto(topic);
    await expect(page.getByRole('region', { name: 'Задания персональной темы', exact: true })).toBeVisible();
    expect(contexts).toHaveLength(2);
    await expect(page.getByText('Только теория и самопроверка', { exact: true })).toBeVisible();
    await expect(page.locator('.monaco-editor')).toHaveCount(0);
    await answerTopic(page, true);
    await expect.poll(() => contexts.length).toBe(4);
    await expect.poll(async () => Object.keys((await readStoredProfile(page)).dynamicLearning?.materials ?? {})).toHaveLength(2);
    const state = (await readStoredProfile(page)).dynamicLearning!;
    const program = Object.values(state.programs)[0];
    expect(program.accepted!.curriculum.nodes).toHaveLength(curriculum.nodes.length+1);
    expect(program.guide!.decisions[0].decision.kind).toBe('reinforce');
    expect(contexts[2].studyFacts.topics[0].quizMistakes).toBe(1);
    expect(contexts[3].node.id).toMatch(/^review-/);
    expect(contexts[3].recentMaterials[0].prompts).toHaveLength(5);
    await page.getByRole('link', { name: 'Продолжить обучение', exact: true }).click();
    await page.reload(); await page.waitForTimeout(1300); expect(contexts).toHaveLength(4);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath('guided-mobile.png'), fullPage: true });
    const reviewUrl=page.url();
    await page.goto('/#/studio/'+program.id);
    await page.getByText('Настройки обучения',{exact:true}).click();
    await page.getByRole('checkbox', { name: 'Автоматически готовить следующие уроки и закрепление', exact: true }).uncheck();
    await page.goto(reviewUrl);
    await answerTopic(page); await page.waitForTimeout(1300); expect(contexts).toHaveLength(4);
    await page.goto('/#/studio/'+program.id);
    await page.getByText('Настройки обучения',{exact:true}).click();
    await page.getByRole('checkbox', { name: 'Автоматически готовить следующие уроки и закрепление', exact: true }).check();
    await expect.poll(() => contexts.length).toBe(6);
    await expect.poll(async () => Object.keys((await readStoredProfile(page)).dynamicLearning?.materials ?? {})).toHaveLength(3);
    await expect(page.getByRole('link', { name: 'Продолжить обучение', exact: true })).toBeVisible();
    const after = await readRecords(page);
    expect(after.profile.local.completed).toEqual(before.profile.local.completed);
    expect(after.profile.local.attempts).toEqual(before.profile.local.attempts);
    expect(after.drafts['source:python:playground']).toEqual(before.drafts['source:python:playground']);
  } finally { await close(); }
});

test('guided learning never starts before explicit consent and starting the course', async ({ page, context }) => {
  let calls = 0;
  const close = await backend(context, async () => { calls++; return curriculum; });
  try {
    await seedSyntheticProfile(page); await page.goto('/#/studio');
    await page.getByRole('combobox', { name: 'Что изучать', exact: true }).selectOption('language:cpp');
    await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).uncheck();
    await expect(page.getByRole('button', { name: 'Продолжить обучение', exact: true })).toBeDisabled();
    await page.waitForTimeout(1300); expect(calls).toBe(0);
    await page.reload(); await page.waitForTimeout(1300); expect(calls).toBe(0);
  } finally { await close(); }
});

test('explicit cancellation and quota failure do not silently restart guided model requests after reload', async ({ page, context }) => {
  test.setTimeout(60000);
  let calls = 0, aborted = 0;
  const close = await backend(context, async (input, signal) => {
    calls++;
    if (input.intent === 'curriculum-plan') return curriculum;
    if (calls === 2) return new Promise((_resolve, reject) => signal.addEventListener('abort', () => { aborted++; reject(new Error('cancelled')); }, { once: true }));
    throw Object.assign(new Error('quota'), { code: 'PROVIDER_QUOTA' });
  });
  try {
    await seedSyntheticProfile(page); await begin(page);
    await expect.poll(() => calls).toBe(2);
    await page.getByRole('button', { name: 'Остановить', exact: true }).click();
    await expect.poll(() => aborted).toBe(1);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Продолжить обучение', exact: true })).toBeVisible();
    await page.waitForTimeout(1300); expect(calls).toBe(2);
    await page.getByRole('button', { name: 'Продолжить обучение', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Не удалось подготовить занятие');
    await page.getByText('Подробности ошибки',{exact:true}).click();
    await expect(page.getByText(/Квота провайдера сейчас недоступна/)).toBeVisible();
    expect(calls).toBe(3);
    await page.reload(); await page.waitForTimeout(1300); expect(calls).toBe(3);
  } finally { await close(); }
});

test('chosen AI mode owns automatic learning; only the no-AI setting disables it',async({page,context})=>{
 const contexts:any[]=[];
 await mockAiSetup(page);
 const close=await backend(context,async input=>{contexts.push(input);return input.intent==='curriculum-plan'?curriculum:conceptualLesson(1);});
 try{
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const p=await loadProfile();p.aiSetup={mode:'local',modelId:'qwen3-4b-q4km'};p.aiConsent={enabled:false,at:'legacy-paused'};await saveProfile(p);});
  await page.goto('/#/studio');await page.reload();
  await expect.poll(()=>readStoredProfile(page).then(p=>p.aiConsent?.enabled)).toBe(true);
  await page.getByRole('combobox',{name:'Что изучать',exact:true}).selectOption('topic');
  await page.getByRole('textbox',{name:'Тема или специализация',exact:true}).fill('Геометрия');
  await expect(page.getByRole('checkbox',{name:/ИИ ведёт обучение:|Разрешаю ИИ-обработку/})).toHaveCount(0);
  await page.getByRole('button',{name:'Продолжить обучение',exact:true}).click();
  await expect.poll(()=>contexts.length).toBe(2);
  await expect.poll(async()=>{const p=await readStoredProfile(page),program=Object.values(p.dynamicLearning?.programs??{})[0];return Object.keys(program?.materials??{}).length;}).toBe(1);
  const state=(await readStoredProfile(page)).dynamicLearning!,program=Object.values(state.programs)[0];
  expect(program.guide?.enabled).toBe(true);expect(program.personalization?.enabled).toBe(true);
  await expect(page.getByRole('checkbox',{name:'Автоматически готовить следующие уроки и закрепление',exact:true})).toHaveCount(0);
  const lessonUrl=page.url();
  await page.goto('/#/studio/'+program.id);await page.getByText('Настройки обучения',{exact:true}).click();
  await expect(page.getByRole('checkbox',{name:/Автоматически готовить|Учитывать мои результаты/})).toHaveCount(0);
  await page.getByRole('button',{name:'Предложить изменения с ИИ',exact:true}).click();
  await openLearningOptions(page);
  await expect(page.getByRole('checkbox',{name:'Передать сводку попыток этой программы, без кода',exact:true})).toHaveCount(0);
  await page.goto('/#/settings?section=ai');await page.getByRole('radio',{name:/Пока без ИИ/}).click();
  await page.getByRole('button',{name:'Продолжить без ИИ',exact:true}).click();
  await expect.poll(()=>readStoredProfile(page).then(p=>p.aiSetup?.mode)).toBe('none');
  await page.goto(lessonUrl);await page.reload();await page.waitForTimeout(1300);
  expect(contexts.length).toBe(2);expect((await readStoredProfile(page)).aiSetup?.mode).toBe('none');
  expect((await readStoredProfile(page)).dynamicLearning!.programs[program.id].materials).toEqual(program.materials);
 }finally{await close();}
});

test('No AI cancels pending generation before changing the server connection',async({page,context})=>{
 let aborted=0,selects=0,deletionSeen=false,releaseDelete!:()=>void;
 const deletionGate=new Promise<void>(resolve=>{releaseDelete=resolve;});
 await mockAiSetup(page);
 const close=await backend(context,(_input,signal)=>new Promise((_resolve,reject)=>{signal.addEventListener('abort',()=>{aborted++;reject(new Error('Stopped by learner'));},{once:true});}));
 await context.route('**/api/tutor/jobs/*',async route=>{
  if(route.request().method()==='DELETE'){deletionSeen=true;await deletionGate;}
  await route.fallback();
 });
 await page.route('**/api/tutor/setup/select',async route=>{
  selects++;expect(aborted).toBe(1);
  await route.fulfill({json:{mode:'none',session:'synthetic-disabled'}});
 });
 try{
  const before=await seedSyntheticProfile(page);
  await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const p=await loadProfile();p.aiSetup={mode:'local',modelId:'qwen3-4b-q4km'};await saveProfile(p);});
  await page.goto('/#/studio?language=python');await page.reload();
  await page.getByRole('combobox',{name:'Что изучать',exact:true}).selectOption('language:python');
  await page.getByRole('button',{name:'Продолжить обучение',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Модель создаёт материал'})).toBeVisible();
  await page.goto('/#/settings?section=ai');await page.getByRole('radio',{name:/Пока без ИИ/}).click();
  await page.getByRole('button',{name:'Продолжить без ИИ',exact:true}).click();
  await expect.poll(()=>deletionSeen).toBe(true);expect(selects).toBe(0);
  await expect.poll(()=>readStoredProfile(page).then(p=>p.aiSetup?.mode)).toBe('none');
  releaseDelete();await expect.poll(()=>selects).toBe(1);await expect.poll(()=>aborted).toBe(1);
  await expect(page.getByRole('button',{name:'ИИ отключён',exact:true})).toBeVisible();
  expect((await readStoredProfile(page)).completed).toEqual(before.completed);
 }finally{releaseDelete();await close();}
});
