import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export async function mockAiSetup(page:Page, initialServerReady=true){
  let serverReady=initialServerReady;
  // Browser setup tests exercise the real onboarding UI with a deterministic,
  // synthetic server availability response. This does not represent live AI.
  await page.route(/\/api\/tutor\/status(?:\?.*)?$/, route=>route.fulfill({json:{
    available:serverReady,configured:true,providerKind:'local',engine:'cloudflare',model:'auto',
    state:serverReady?'configured':'server-unavailable',
    session:serverReady?'synthetic-tutor':null,serverNow:Date.now(),
  }}));
  await page.route('**/api/tutor/setup', route=>route.fulfill({json:{session:'synthetic-setup',mode:'none',modelId:'qwen3-4b-q4km',engine:null,download:null,models:[{id:'qwen3-4b-q4km',title:'Synthetic local model',bytes:1,installed:true,source:'https://example.com',license:'test'}]}}));
  await page.route('**/api/tutor/setup/select', route=>route.fulfill({json:{mode:route.request().postDataJSON().mode}}));
  return {setServerReady(value:boolean){serverReady=value;}};
}

export async function finishAvailableGuestSetup(page:Page) {
  await expect(page.getByRole('radio',{name:/На сервере/})).toHaveAttribute('aria-checked','true');
  const finish=page.getByRole('button',{name:'Завершить настройку',exact:true});
  await expect(finish).toBeEnabled();
  // A ready built-in server no longer requires a second Connect action.
  await expect(page.getByRole('button',{name:'Подключить',exact:true})).toHaveCount(0);
  await finish.click();
  await expect(page.locator('.setup-screen')).toHaveCount(0);
}

export async function retryUnavailableGuestSetup(page:Page, tutor:Awaited<ReturnType<typeof mockAiSetup>>) {
  await expect(page.getByRole('button',{name:'Завершить настройку',exact:true})).toBeDisabled();
  await expect(page.getByRole('status').filter({hasText:'Не удалось связаться с ИИ'})).toBeVisible();
  tutor.setServerReady(true);
  await page.getByRole('button',{name:'Проверить снова',exact:true}).click();
  await finishAvailableGuestSetup(page);
}
export async function configureLanguageHome(page: Page, language: 'JavaScript' | 'Python', localAi = false) {
  await mockAiSetup(page);
  await page.goto('/');
  const start=page.getByRole('button',{name:'Начать настройку',exact:true});
  await expect(start).toBeVisible();
  await start.click();
  const group=language==='Python'?'Группа: ИИ и данные':'Группа: Веб-разработка';
  await page.getByRole('button',{name:group,exact:true}).click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('button', { name: language, exact: true }).click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  // In web E2E there is no downloadable local model. Use the local fake status
  // route above to test the server connection flow without claiming live AI.
  void localAi;
  await finishAvailableGuestSetup(page);
}
export async function configureWebCourse(page: Page) {
  // The workshop is now supplemental. These prepared-course scenarios exercise
  // the still-supported legacy course profile; fresh onboarding has separate tests.
  await page.goto('/#/settings');
  await expect(page.getByRole('heading',{name:'Ваше пространство',exact:true})).toBeVisible();
  await page.evaluate(async()=>{
    const {createProfile,saveProfile}=await import('/src/storage/database.ts');
    await saveProfile({...createProfile(),selectedCourseId:'web-workshop',learningPreferences:{version:1,interests:[{kind:'course',courseId:'web-workshop'}],dailyGoal:null,onboarding:{status:'completed',at:'2026-10-25T00:00:00Z'}}});
  });
  await page.reload();
  await expect.poll(() => readStoredProfile(page).then((profile) => profile.selectedCourseId)).toBe('web-workshop');
  await page.goto('/#/learn/courses/web-workshop');
  await expect(page.getByRole('button', { name: 'Сделать первый шаг', exact: true })).toBeVisible();
}

export async function readStoredProfile(page: Page) {
  return page.evaluate(async () => new Promise<import('../src/domain/types').Profile>((resolve, reject) => {
    const request = indexedDB.open('codepath-ai');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('profile').objectStore('profile').get('local');
      read.onsuccess = () => { resolve(read.result); db.close(); };
      read.onerror = () => { reject(read.error); db.close(); };
    };
  }));
}
