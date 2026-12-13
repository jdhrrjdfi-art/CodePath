import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';

test('light and dark settings remain readable at phone and desktop widths',async({page})=>{
  await seedSyntheticProfile(page);
  await page.goto('/#/settings');
  for(const theme of ['Светлая','Тёмная']){
    await page.locator('.theme-option').filter({hasText:theme}).click();
    await page.waitForTimeout(1500);
    for(const width of [360,390,1280,1920]){
      await page.setViewportSize({width,height:844});
      const state=await page.evaluate(()=>({theme:document.documentElement.dataset.theme,bg:getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),overflow:document.documentElement.scrollWidth-innerWidth,whiteFields:[...document.querySelectorAll<HTMLInputElement>('input[type=text],input[type=email],input[type=search],textarea,select')].filter(e=>e.getBoundingClientRect().width&&getComputedStyle(e).backgroundColor==='rgb(255, 255, 255)').length}));
      expect(state.overflow,`${theme} at ${width}`).toBeLessThanOrEqual(1);
      expect(state.whiteFields,`${theme} fields at ${width}`).toBe(0);
      if(theme==='Светлая')expect(state.bg).toBe('rgb(229, 232, 240)');
    }
  }
});
