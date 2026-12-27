import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';
import { tenLessonCurriculum } from './dynamic-fixtures.mjs';

for (const withdrawConsent of [false,true]) test(withdrawConsent
  ? 'reloading a conflicted generation after consent withdrawal does not publish'
  : 'a changed profile can recover the existing generated plan without starting a second generation', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const plans: string[] = [], reads: string[] = [], cancels: string[] = [];
  let ready = false;
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/second-tab') return route.fulfill({contentType:'text/html', body:'<title>Second tab</title>'});
    if (url.pathname === '/api/tutor/status') return route.fulfill({json:{available:true,configured:true,providerKind:'cloud',session:'synthetic-session'}});
    if (url.pathname.startsWith('/api/tutor/jobs/')) {
      const id = url.pathname.split('/').at(-1)!;
      if (req.method() === 'POST' && req.postDataJSON().intent === 'curriculum-plan') plans.push(id);
      if (req.method() === 'GET' && plans.includes(id)) reads.push(id);
      if (req.method() === 'DELETE') {
        cancels.push(id);
        return route.fulfill({json:{id,state:'cancelled'}});
      }
      return route.fulfill({json: ready && plans.includes(id)
        ? {id, state:'generated', result:{source:'external-model',providerKind:'cloud',content:tenLessonCurriculum}}
        : {id,state:'generating'}});
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({json:{configured:false,user:null,csrf:null}});
    return route.continue();
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/');
  const card = page.locator('.interest-home-card').filter({hasText:'Python'});
  await card.getByRole('button',{name:'Продолжить обучение',exact:true}).click();
  await expect.poll(()=>reads.length).toBeGreaterThan(0);
  const id = plans[0];
  const other = await context.newPage();
  await other.goto('/second-tab');
  await other.evaluate(async () => {
    const {loadProfile,saveProfile} = await import('/src/storage/database.ts');
    const profile = (await loadProfile())!;
    await saveProfile({...profile,settings:{...profile.settings,fontSize:22}});
  });
  ready = true;
  await expect.poll(async () => page.evaluate(async id => {
    const {readGenerationRegistry} = await import('/src/ai/generation-jobs.ts');
    const job = (await readGenerationRegistry()).jobs.find(item => item.id === id);
    return {phase:job?.phase,error:job?.error};
  },id),{timeout:8000}).toMatchObject({phase:'disconnected',error:expect.stringContaining('Профиль изменился в другой вкладке')});
  const progress = card.getByRole('region',{name:'Состояние генерации',exact:true});
  await expect(progress.getByRole('alert')).toContainText('Профиль изменился в другой вкладке',{timeout:8500});
  expect((await readStoredProfile(other)).dynamicLearning?.programs?.[id]).toBeUndefined();
  if (withdrawConsent) {
    await other.evaluate(async () => {
      const {loadProfile,saveProfile} = await import('/src/storage/database.ts');
      const profile = (await loadProfile())!;
      await saveProfile({...profile,aiConsent:{enabled:false,at:new Date().toISOString()}});
    });
    await page.reload();
    await expect.poll(() => cancels).toContain(id);
    const persisted = await readStoredProfile(page);
    expect(persisted.aiConsent?.enabled).toBe(false);
    expect(persisted.settings.fontSize).toBe(22);
    expect(persisted.dynamicLearning?.programs?.[id]).toBeUndefined();
    expect(plans).toEqual([id]);
    return;
  }
  const readsBefore = reads.length;
  await progress.getByRole('button',{name:'Обновить приложение',exact:true}).click();
  await expect.poll(async ()=>(await readStoredProfile(page)).dynamicLearning?.programs?.[id]?.proposal.title).toBe(tenLessonCurriculum.title);
  expect(reads.slice(readsBefore)).toContain(id);
  expect(plans).toEqual([id]);
  expect((await readStoredProfile(page)).settings.fontSize).toBe(22);
});
