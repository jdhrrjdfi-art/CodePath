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
 await expect(page.locator('.interest-home-card').getByRole('button',{name:'Продолжить обучение',exact:true})).toBeVisible();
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

test('mobile navigation stays compact, readable and clear of the page',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.route('**/api/**',route=>route.fulfill({json:{available:false,configured:false,session:null,models:[],mode:'none'}}));
 await seedSyntheticProfile(page);
 await page.locator('.mobile-nav a[href="#/"]').click();
 await expect(page.locator('.interest-home-card')).toBeVisible();
 const nav=page.locator('.mobile-nav'),labels=await nav.locator('span').allTextContents();
 expect(labels).toEqual(['Главная','Путь','Код','Прогресс']);
 const layout=await page.evaluate(()=>({
  navBackground:getComputedStyle(document.querySelector('.mobile-nav')!).backgroundColor,
  navBackdrop:getComputedStyle(document.querySelector('.mobile-nav')!).backdropFilter,
  navHeight:document.querySelector('.mobile-nav')!.getBoundingClientRect().height,
  navBorder:getComputedStyle(document.querySelector('.mobile-nav')!).borderTopWidth,
  navRadius:getComputedStyle(document.querySelector('.mobile-nav')!).borderRadius,
  activeCount:document.querySelectorAll('.mobile-nav a[aria-current="page"]').length,
  bottomPadding:parseFloat(getComputedStyle(document.querySelector('.page-main')!).paddingBottom),
  labelsFit:[...document.querySelectorAll('.mobile-nav a span')].every(label=>label.scrollWidth<=label.clientWidth),
  topbarHeight:document.querySelector('.topbar')!.getBoundingClientRect().height,
  mobileCrumb:getComputedStyle(document.querySelector('.breadcrumb > span:last-child')!).display,
 }));
 expect(layout.navBackground).not.toBe('rgba(0, 0, 0, 0)');
 expect(layout.navBackdrop).toBe('none');
 expect(layout.navHeight).toBe(72);
 expect(layout.navBorder).toBe('1px');
 expect(layout.navRadius).toBe('999px');
 expect(layout.activeCount).toBe(1);
 expect(layout.bottomPadding).toBeGreaterThanOrEqual(92);
 expect(layout.bottomPadding).toBeLessThanOrEqual(108);
 expect(layout.labelsFit).toBe(true);
 expect(layout.topbarHeight).toBe(56);
 expect(layout.mobileCrumb).toBe('none');
 await page.setViewportSize({width:915,height:412});
 const landscape=await page.evaluate(()=>({
  navDisplay:getComputedStyle(document.querySelector('.mobile-nav')!).display,
  navHeight:document.querySelector('.mobile-nav')!.getBoundingClientRect().height,
  labelsFit:[...document.querySelectorAll('.mobile-nav a span')].every(label=>label.scrollWidth<=label.clientWidth),
  topbarHeight:document.querySelector('.topbar')!.getBoundingClientRect().height,
  sidebarDisplay:getComputedStyle(document.querySelector('.sidebar')!).display,
  overflow:document.documentElement.scrollWidth>innerWidth,
 }));
 expect(landscape.navDisplay).toBe('grid');
 expect(landscape.navHeight).toBe(72);
 expect(landscape.labelsFit).toBe(true);
 expect(landscape.topbarHeight).toBe(56);
 expect(landscape.sidebarDisplay).toBe('none');
 expect(landscape.overflow).toBe(false);
 await page.setViewportSize({width:320,height:720});
 const narrow=await page.evaluate(()=>({
  navHeight:document.querySelector('.mobile-nav')!.getBoundingClientRect().height,
  labelsFit:[...document.querySelectorAll('.mobile-nav a span')].every(label=>label.scrollWidth<=label.clientWidth),
  overflow:document.documentElement.scrollWidth>innerWidth,
 }));
 expect(narrow.navHeight).toBe(72);
 expect(narrow.labelsFit).toBe(true);
 expect(narrow.overflow).toBe(false);
});

test('Android WebView uses a unified Telegram-style bottom navigation pill',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.route('**/api/**',route=>route.fulfill({json:{available:false,configured:false,session:null,models:[],mode:'none'}}));
 await seedSyntheticProfile(page);
 await page.evaluate(()=>{document.documentElement.dataset.platform='android-preview';});
 await page.locator('.mobile-nav a[href="#/"]').click();
 await expect(page.locator('.app-shell')).toBeVisible();
 const layout=await page.evaluate(()=>{
  const nav=document.querySelector('.mobile-nav')!,links=[...nav.querySelectorAll('a')];
  return {topbar:document.querySelector('.topbar')!.getBoundingClientRect().height,
   topPadding:parseFloat(getComputedStyle(document.querySelector('.page-main')!).paddingTop),
   navHeight:nav.getBoundingClientRect().height,navBackground:getComputedStyle(nav).backgroundColor,
   buttons:links.map(link=>({height:link.getBoundingClientRect().height,background:getComputedStyle(link).backgroundColor,
    label:link.querySelector('span')!.textContent,fit:link.querySelector('span')!.scrollWidth<=link.querySelector('span')!.clientWidth}))};
 });
 expect(layout.topbar).toBe(48); expect(layout.topPadding).toBe(16);
 expect(layout.navHeight).toBe(72); expect(layout.navBackground).not.toBe('rgba(0, 0, 0, 0)');
 expect(layout.buttons.map(item=>item.label)).toEqual(['Главная','Путь','Код','Прогресс']);
 expect(layout.buttons.every(item=>item.height===58&&item.fit)).toBe(true);
 expect(layout.buttons.filter(item=>item.background!=='rgba(0, 0, 0, 0)')).toHaveLength(1);
});
