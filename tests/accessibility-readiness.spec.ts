import {expect,test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {seedSyntheticProfile} from './controls-helpers';

for(const width of [390,1440])test(`settings labels and headings remain accessible at ${width}`,async({page})=>{
 await page.setViewportSize({width,height:width===390?844:1000});
 await page.route('**/api/accounts/**',route=>route.fulfill({json:route.request().url().endsWith('/config')?{configured:false}:{user:null}}));
 await seedSyntheticProfile(page);
 await page.goto('/#/settings');
 for(const theme of ['dark','light']){
  await page.locator('.theme-option').filter({hasText:theme==='dark'?'Тёмная':'Светлая'}).click();
  await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-palette-transition'),null,{timeout:5000});
  await expect(page.locator('.palette-ui-group')).toHaveCount(0);
  const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','best-practice']).analyze();
  const contrastDetails=result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,checks:n.any.map(check=>check.data)}))}));
  expect(contrastDetails).toEqual([]);
  await expect(page.getByRole('heading',{level:1,name:'Ваше пространство',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name: /^Живой поток /})).toHaveAccessibleName(/Плавные ленты/);
  await expect(page.locator('.theme-option').filter({hasText:'Светлая'})).toHaveAccessibleName(/Светлая/);
  if(width===390){
   await page.locator('.language-switch button[lang="ru"]').focus();await page.keyboard.press('Tab');
   await expect(page.locator('.language-switch button[lang="en"]')).toBeFocused();
   await expect(page.locator('.language-switch button[lang="en"]')).toHaveCSS('outline-style','solid');
  }
  if(theme==='dark'){
   await page.screenshot({path:`test-results/dark-glass-${width}.png`,fullPage:false});
   const bright=await page.addStyleTag({content:'.topbar{background:#fff!important}'});
   const contrast=await new AxeBuilder({page}).include('.language-switch').withRules(['color-contrast']).analyze();
   expect(contrast.violations).toEqual([]);await bright.evaluate(element=>element.remove());
  }
 }
});

test('compressed local fonts load Cyrillic text and keep the selected family after reload',async({page})=>{
 const files:string[]=[];page.on('request',request=>{if(/\/fonts\/.*\.(woff2|ttf)(?:$|\?)/.test(request.url()))files.push(request.url());});
 await page.route('**/api/accounts/**',route=>route.fulfill({json:route.request().url().endsWith('/config')?{configured:false}:{user:null}}));
 await seedSyntheticProfile(page);
 const widths:number[]=[];
 for(const name of ['Manrope','Golos Text','Comfortaa']){
  await page.locator('.interface-font-card').filter({hasText:name}).click();
  await expect(page.locator('body')).toHaveCSS('font-family',new RegExp('CodePath '+name));
  widths.push(await page.evaluate(async name=>{
   await document.fonts.load('24px "CodePath '+name+'"','Привет, программирование!');
   const context=document.createElement('canvas').getContext('2d')!;context.font='24px "CodePath '+name+'"';return context.measureText('Привет, программирование!').width;
  },name));
 }
 expect(new Set(widths.map(x=>x.toFixed(2))).size).toBe(3);
 expect(files.filter(x=>x.endsWith('.ttf'))).toEqual([]);
 for(const name of ['Manrope','GolosText','Comfortaa'])expect(files.some(x=>x.endsWith(name+'-Variable.woff2'))).toBe(true);
 await page.reload();await expect(page.locator('body')).toHaveCSS('font-family',/CodePath Comfortaa/);
});

test('data notice remains readable and keyboard accessible on mobile',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/privacy/');
 await expect(page.getByRole('heading',{level:1,name:'Данные и приватность'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','best-practice']).analyze();
 expect(result.violations.map(v=>v.id)).toEqual([]);
 await page.keyboard.press('Tab');await expect(page.getByRole('link',{name:'CodePath',exact:true})).toBeFocused();
 for(const href of ['/legal/MIT.txt','/fonts/manrope-OFL.txt','/fonts/golostext-OFL.txt','/fonts/comfortaa-OFL.txt','/fonts/JetBrainsMono-OFL.txt'])expect((await page.request.get(href)).status()).toBe(200);
});
