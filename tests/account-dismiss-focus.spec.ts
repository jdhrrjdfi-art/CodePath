import {expect,test} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';

test('dismissing the profile outside preserves keyboard control at the clicked setting',async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.route('**/api/accounts/config',route=>route.fulfill({json:{configured:true,emailConfigured:true}}));
  await page.route('**/api/accounts/me',route=>route.fulfill({json:{user:null,csrf:null}}));
  await seedSyntheticProfile(page);
  const profile=page.locator('.topbar button.profile-identity');
  const details=page.locator('.privacy-details');
  const summary=details.locator('summary');
  await profile.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await summary.click();
  await expect(details).toHaveAttribute('open','');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(summary).toBeFocused({timeout:2000});
  await page.keyboard.press('Enter');
  await expect(details).not.toHaveAttribute('open','');
  await profile.focus();await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(profile).toBeFocused();
});
