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
      if(theme==='Светлая')expect(state.bg).toBe('rgb(223, 227, 237)');
    }
  }
});

test('motion preset changes the live preview movement and survives reload',async({page})=>{
  await seedSyntheticProfile(page);
  await page.goto('/#/settings');
  const preview=page.locator('.motion-preview');
  await page.locator('.motion-style-option[data-style="spring"]').click();
  await expect(preview.locator('.motion-preview-card').first()).toHaveCSS('animation-name','preview-spring, preview-page');
  const initial=await preview.getAttribute('data-scene');
  await page.getByRole('button',{name:'Предпросмотр анимаций',exact:true}).click();
  await expect(preview).not.toHaveAttribute('data-scene',initial!);
  await page.locator('.motion-style-option[data-style="airy"]').click();
  await expect(preview.locator('.motion-preview-card').first()).toHaveCSS('animation-name','preview-airy, preview-page');
  await page.reload();
  await expect(page.locator('.motion-style-option[data-style="airy"]')).toHaveAttribute('aria-pressed','true');
});
