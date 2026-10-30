import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
import {selectDesignOption} from './select-helpers';
for(const width of [1440,390])test('fast motion keeps reading geometry and bounds click effects at '+width,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.route('**/api/**',route=>route.fulfill({json:{available:false,configured:false,session:null,models:[],mode:'none'}}));
 await page.addInitScript(()=>{
  (window as any).__motionEvidence=[];const original=Element.prototype.animate;
  Element.prototype.animate=function(...args){const animation=original.apply(this,args);(window as any).__motionEvidence.push({element:this,animation,frames:args[0]});return animation;};
 });
 await seedSyntheticProfile(page);
 await selectDesignOption(page,'Выразительность анимаций','rich');
 await selectDesignOption(page,'Скорость анимаций','slow');
 await page.locator(width<760?'.mobile-nav a[href="#/"]':'.sidebar .nav-item[href="#/"]').click();
 await expect(page.getByRole('button',{name:'Продолжить обучение',exact:true})).toBeVisible();
 const evidence=await page.evaluate(()=>{
  const records=(window as any).__motionEvidence;
  const pageMotion=records.filter((r:any)=>r.animation.id==='codepath-page'&&r.element.isConnected).at(-1);
  if(!pageMotion)throw new Error('No route animation was observed');
  const duration=Number(pageMotion.animation.effect.getTiming().duration);pageMotion.animation.pause();
  pageMotion.animation.currentTime=duration*.2;const first=pageMotion.element.getBoundingClientRect();
  pageMotion.animation.currentTime=duration*.8;const second=pageMotion.element.getBoundingClientRect();pageMotion.animation.finish();
  return {xDelta:Math.abs(first.x-second.x),widthDelta:Math.abs(first.width-second.width),yDelta:Math.abs(first.y-second.y),duration,
   maxDuration:Math.max(...records.map((r:any)=>Number(r.animation.effect?.getTiming().duration)||0)),
   animatedShadows:records.some((r:any)=>Array.isArray(r.frames)&&r.frames.some((frame:any)=>frame.boxShadow||frame.filter)),
   overflow:document.documentElement.scrollWidth>innerWidth};
 });
 expect(evidence.xDelta).toBeLessThan(.1);expect(evidence.widthDelta).toBeLessThan(.1);expect(evidence.yDelta).toBeLessThanOrEqual(5);
 expect(evidence.duration).toBeLessThanOrEqual(352);expect(evidence.maxDuration).toBeLessThanOrEqual(416);
 expect(evidence.animatedShadows).toBe(false);expect(evidence.overflow).toBe(false);
 await expect(page.locator('.app-backdrop-canvas')).toBeAttached();
});
