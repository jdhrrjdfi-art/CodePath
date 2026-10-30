import { expect, test } from '@playwright/test';
import { createTutorServer } from '../server/app.mjs';
import { curriculum, material, activityMaterial, learningRequest } from './dynamic-fixtures.mjs';
import { readStoredProfile, configureLanguageHome } from './onboarding-helpers';

test('the real HTTP adapter compiles model arithmetic and independently assesses a deliberately wrong model quiz', async ({ page }) => {
  test.setTimeout(90000);
  const wire = { ...activityMaterial(), question: { prompt: '5 * 3?', options: ['10', '12', '24'], answer: 2, explanation: '5 * 3 = 15.' },
    practice: { kind: 'python-function', parameters: ['width', 'height'], expression: 'height * width', hints: material.practice.hints } };
  const server = createTutorServer({ origin: 'http://127.0.0.1:' + (process.env.CODEPATH_E2E_PORT ?? '5174'), provider: { kind: 'local', respond: async (context: { intent: string }) => context.intent === 'curriculum-plan' ? curriculum : wire } });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
  try {
    await page.route(/\/api\/tutor(?:\/status|\/jobs\/[a-f0-9-]+)?$/, async route => { const response = await route.fetch({ url: base + new URL(route.request().url()).pathname }); await route.fulfill({ response }); });
    await configureLanguageHome(page,'Python',true);
    // Exercise the retained v1 HTTP contract, not fresh v2 creation with a
    // historical two-topic/formula fixture. New ten-lesson creation is separate.
    await page.evaluate(async ({curriculum,learningRequest})=>{
      const {session}=await (await fetch('/api/tutor/status')).json();
      const response=await fetch('/api/tutor',{method:'POST',headers:{'Content-Type':'application/json','X-CodePath-Session':session},body:JSON.stringify({intent:'curriculum-material',consent:true,question:'Создай материал сохранённой темы',languageId:'dynamic',completedLessonIds:[],learningRequest,curriculum,nodeId:'rectangle-area',revisionNote:'',lessonFormat:'activities-v1'})});
      const body=await response.json();if(!response.ok)throw new Error(body.error);
      const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
      const {applyDynamic}=await import('/src/learning/dynamic.ts');
      const {preflightMaterial}=await import('/src/learning/dynamic-runtime.ts');
      const validation=await preflightMaterial(body.content,true,{signal:AbortSignal.timeout(60000)});
      const at='2026-10-30T00:00:00Z';let profile=(await loadProfile())!;
      profile=applyDynamic(profile,{kind:'propose',program:{id:'legacy-assessment',createdAt:at,providerKind:'local',request:learningRequest,proposal:curriculum,materials:{},progress:{}}},at,'propose');
      profile=applyDynamic(profile,{kind:'accept',programId:'legacy-assessment',curriculum},at,'accept');
      profile=applyDynamic(profile,{kind:'personalization',programId:'legacy-assessment',enabled:false},at,'personalization');
      profile=applyDynamic(profile,{kind:'material',programId:'legacy-assessment',nodeId:'rectangle-area',material:{id:'legacy-assessment-material',createdAt:at,providerKind:'local',content:body.content,validation}},at,'material');
      await saveProfile(profile);
    },{curriculum,learningRequest});
    await page.goto('/#/studio/legacy-assessment/rectangle-area');await page.reload();
    await expect(page.getByRole('region',{name:'Задания персональной темы',exact:true})).toBeVisible({timeout:60000});
    await expect(page.getByRole('radio', { name: '24', exact: true })).toHaveCount(0);
    await page.locator('.dynamic-activity-navigation button').nth(5).click();
    const editor = page.getByRole('textbox', { name: 'Редактор python', exact: true });
    await editor.focus(); await editor.press('ControlOrMeta+A');
    await editor.evaluate(element => { const clipboardData = new DataTransfer(); clipboardData.setData('text/plain', 'def solve(width, height):\n    return height * width'); element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })); });
    await page.getByRole('button', { name: 'Проверить', exact: true }).click(); await expect(page.getByText('Восемь тестовых входов пройдены',{exact:true})).toBeVisible();
    const stored = await readStoredProfile(page), content = Object.values(stored.dynamicLearning!.materials)[0].content;
    expect(content.practice.kind).toBe('python-formula-v1'); expect(content.question.options[content.question.answer]).toBe('2');
    expect(stored.completed).toEqual({}); expect(stored.attempts).toEqual([]);
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
