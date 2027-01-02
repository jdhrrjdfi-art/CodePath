import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
test('sidebar suggests a different destination in the playground',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.route('**/api/accounts/**',route=>route.fulfill({json:route.request().url().endsWith('/config')?{configured:false}:{user:null}}));
 await seedSyntheticProfile(page);await page.goto('/#/playground/python');
 await expect(page.locator('.sidebar-note').getByRole('link',{name:'Открыть мой путь'})).toHaveAttribute('href','#/learn');
 await page.locator('.sidebar-note').getByRole('link',{name:'Открыть мой путь'}).click();
 await expect(page).toHaveURL(/#\/learn/);
 await expect(page.locator('.sidebar-note').getByRole('link',{name:'Открыть песочницу'})).toHaveAttribute('href','#/playground');
});
