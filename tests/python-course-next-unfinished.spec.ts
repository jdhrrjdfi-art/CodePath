import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test('catalogue advances Python past a completed skill and still allows explicit review', async ({page,baseURL}) => {
  const origin=new URL(baseURL!).origin;
  await page.route('**/*', route => {
    const url=new URL(route.request().url());
    if(url.origin!==origin) return route.abort();
    if(url.pathname==='/api/tutor/status') return route.fulfill({json:{available:true,configured:true,state:'configured',providerKind:'local',session:'synthetic'}});
    if(url.pathname.startsWith('/api/')) return route.fulfill({json:{configured:false}});
    return route.continue();
  });
  await seedSyntheticProfile(page,{interfaceLanguage:'en'});
  // Intro completed, skill still points to print; neither unlocked branch has an attempt.
  await page.goto('/index.html#/learn?catalog=1');
  const card=page.locator('.path-course-card').filter({has:page.getByRole('heading',{name:'Python',exact:true})});
  const first=card.locator('a[href="#/learn/python-first-program"]');
  await expect(first).toBeVisible();
  await card.locator('.path-course-actions button').click();
  await expect(page).toHaveURL(/#\/learn\/python-variables$/, {timeout:3000});
  await page.goBack();
  await first.click();
  await expect(page).toHaveURL(/#\/learn\/python-first-program$/);
});
