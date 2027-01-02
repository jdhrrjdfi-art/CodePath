import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test.use({locale:'ru-RU', reducedMotion:'reduce', serviceWorkers:'block'});

test('continue from course details resumes the most recently attempted unfinished lesson after reload', async ({page,baseURL}) => {
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({json: url.pathname.endsWith('/config') ? {configured:false} : {}});
    return route.continue();
  });
  await seedSyntheticProfile(page);
  await page.evaluate(async () => {
    const {loadProfile,saveProfile} = await import('/src/storage/database.ts');
    const profile = (await loadProfile())!;
    await saveProfile({...profile,
      learningPreferences:{...profile.learningPreferences,interests:[{kind:'course',courseId:'web-workshop'}]},
      attempts:[...profile.attempts,{courseId:'web-workshop',lessonId:'safe-notes',at:'2026-10-22T13:00:00Z',passed:false,failedTests:[]}]
    });
  });
  await page.goto('/index.html#/learn/courses/web-workshop');
  await page.reload();
  await page.locator('.course-details').getByRole('button',{name:'Продолжить',exact:true}).click();
  await expect(page).toHaveURL(/#\/learn\/safe-notes$/, {timeout:3000});
});
