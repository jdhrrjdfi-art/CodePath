import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export async function mockAiSetup(page:Page){
  await page.route('**/api/tutor/setup', route=>route.fulfill({json:{session:'synthetic-setup',mode:'none',modelId:'qwen3-4b-q4km',engine:null,download:null,models:[{id:'qwen3-4b-q4km',title:'Synthetic local model',bytes:1,installed:true,source:'https://example.com',license:'test'}]}}));
  await page.route('**/api/tutor/setup/select', route=>route.fulfill({json:{mode:route.request().postDataJSON().mode}}));
}
export async function configureLanguageHome(page: Page, language: 'JavaScript' | 'Python', localAi = false) {
  await mockAiSetup(page);
  await page.goto('/');
  await page.getByRole('button',{name:'Группа: Веб-разработка',exact:true}).click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('checkbox', { name: language, exact: true }).check();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('radio',{name:localAi?/На этом устройстве/:/Пока без ИИ/}).click();
  await page.getByRole('button',{name:localAi?'Использовать модель':'Продолжить без ИИ',exact:true}).click();
  await page.getByRole('button', { name: 'Завершить настройку', exact: true }).click();
  await expect(page.locator('.setup-screen')).toHaveCount(0);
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
