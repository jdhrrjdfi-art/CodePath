import {test,expect,type Page} from '@playwright/test';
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

async function isolateNavigation(page:Page){
  const localOrigin=new URL(test.info().project.use.baseURL!).origin;
  await page.context().route('**/*',route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin!==localOrigin)return route.abort('blockedbyclient');
    if(!url.pathname.startsWith('/api/'))return route.continue();
    if(request.method()!=='GET')return route.fulfill({status:405,json:{error:'This navigation fixture never writes to an API'}});
    if(url.pathname.startsWith('/api/accounts/'))return route.fulfill({json:{configured:false,user:null,csrf:null}});
    return route.fulfill({json:{available:false,configured:false,session:null,models:[],mode:'none'}});
  });
}

async function measureOverflow(page:Page){
  return page.evaluate(()=>{
   const root=document.documentElement,width=root.clientWidth;
   const boxes=Array.from(document.querySelectorAll('body *')).flatMap(element=>{
    const rect=element.getBoundingClientRect();
    if(rect.width===0||rect.height===0)return [];
    const css=getComputedStyle(element);
    if(css.visibility==='hidden'||css.display==='none')return [];
    const row={tag:element.tagName,classes:Array.from(element.classList).slice(0,5),
     left:Math.round(rect.left*10)/10,right:Math.round(rect.right*10)/10,
     scroll:element.scrollWidth,client:element.clientWidth,overflow:css.overflowX,position:css.position};
    return rect.right>width+0.5||element.clientWidth>0&&element.scrollWidth>element.clientWidth+1?[row]:[];
   }).sort((a,b)=>b.right-a.right||b.scroll-b.client-a.scroll+a.client).slice(0,15);
   return {innerWidth,clientWidth:width,scrollWidth:root.scrollWidth,bodyWidth:document.body.scrollWidth,
    visualWidth:visualViewport?.width,scale:visualViewport?.scale,boxes};
  });
}

test.describe('isolated responsive navigation',()=>{
 test.use({serviceWorkers:'block'});


test('mobile navigation stays compact, readable and clear of the page',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await isolateNavigation(page);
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
   mobileCrumbVisible:Array.from(document.querySelectorAll('.topbar .breadcrumb')).some(crumb=>crumb.getClientRects().length>0),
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
  expect(layout.mobileCrumbVisible).toBe(false);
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
  const landscapeGeometry=await measureOverflow(page);
  if(landscapeGeometry.scrollWidth>landscapeGeometry.clientWidth)
   console.log('Landscape Home navigation geometry: '+JSON.stringify(landscapeGeometry));
  await expect.poll(async()=>{
   const bounds=await measureOverflow(page);
   return bounds.scrollWidth-bounds.clientWidth;
  },{timeout:2500}).toBe(0);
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

test.describe('synthetic Android web shell',()=>{
 test.use({
  userAgent:'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 CodePathAndroidApp/1',
  viewport:{width:390,height:844},
  deviceScaleFactor:1,
  isMobile:true,
  hasTouch:true,
 });

test('Android WebView uses a unified Telegram-style bottom navigation pill',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await isolateNavigation(page);
 await seedSyntheticProfile(page);
 await expect(page.locator('html')).toHaveAttribute('data-platform','android-preview');
  expect(page.viewportSize()?.width).toBe(390);
  const settingsViewport=await page.evaluate(()=>{
   const width=document.documentElement.clientWidth;
   const overflowing=Array.from(document.querySelectorAll('main *')).flatMap(element=>{
    const rect=element.getBoundingClientRect();
    return rect.width>0&&rect.height>0&&rect.right>width+0.5?[{
     tag:element.tagName,classes:Array.from(element.classList).slice(0,4),right:Math.round(rect.right*10)/10,
    }]:[];
   }).sort((a,b)=>b.right-a.right).slice(0,5);
   return {innerWidth,clientWidth:width,scrollWidth:document.documentElement.scrollWidth,
    visualWidth:visualViewport?.width,overflowing};
  });
  if(settingsViewport.scrollWidth>settingsViewport.clientWidth){
   console.log('Synthetic Android Settings geometry: '+JSON.stringify(await measureOverflow(page)));
  }
  for(const width of [360,390]) {
   await page.setViewportSize({width,height:844});
   await expect.poll(async()=>{
    const bounds=await measureOverflow(page);
    return {viewport:bounds.clientWidth,document:bounds.scrollWidth};
   },{timeout:2500}).toEqual({viewport:width,document:width});
  }
  await page.locator('.mobile-nav a[href="#/"]').click();
  await expect(page.locator('.app-shell')).toBeVisible();
  const indicator=page.locator('.mobile-nav > .mobile-nav-indicator');
  await expect(indicator).toHaveCount(1);
  await expect.poll(()=>indicator.evaluate(element=>{
   const css=getComputedStyle(element);
   return element.getBoundingClientRect().width>0&&+css.opacity>0&&css.backgroundImage!=='none';
  }),{timeout:2500}).toBe(true);
  await expect.poll(()=>page.locator('.mobile-nav a').evaluateAll(links=>links.map(link=>{
   const label=link.querySelector('span')!;
   return {height:Math.round(link.getBoundingClientRect().height*10)/10,fit:label.scrollWidth<=label.clientWidth};
  })),{timeout:2500}).toEqual(Array.from({length:4},()=>({height:58,fit:true})));
  const layout=await page.evaluate(()=>{
  const nav=document.querySelector('.mobile-nav')!,links=[...nav.querySelectorAll('a')];
   const indicators=[...nav.querySelectorAll('.mobile-nav-indicator')];
   const indicator=indicators[0],active=links.filter(link=>link.getAttribute('aria-current')==='page');
   const pip=indicator?.getBoundingClientRect(),activeBox=active[0]?.getBoundingClientRect();
   return {topbar:document.querySelector('.topbar')!.getBoundingClientRect().height,
    active:active.map(link=>link.getAttribute('href')),indicatorCount:indicators.length,
    indicatorVisible:Boolean(indicator&&pip&&pip.width>0&&+getComputedStyle(indicator).opacity>0&&getComputedStyle(indicator).backgroundImage!=='none'),
    indicatorAligned:Boolean(pip&&activeBox&&Math.abs(pip.left-activeBox.left)<6),
    documentOverflow:document.documentElement.scrollWidth>document.documentElement.clientWidth,
   topPadding:parseFloat(getComputedStyle(document.querySelector('.page-main')!).paddingTop),
   navHeight:nav.getBoundingClientRect().height,navBackground:getComputedStyle(nav).backgroundColor,
   buttons:links.map(link=>({height:link.getBoundingClientRect().height,background:getComputedStyle(link).backgroundColor,
    label:link.querySelector('span')!.textContent,fit:link.querySelector('span')!.scrollWidth<=link.querySelector('span')!.clientWidth}))};
 });
  expect(layout.topbar).toBe(50); expect(layout.topPadding).toBe(16);
 expect(layout.navHeight).toBe(72); expect(layout.navBackground).not.toBe('rgba(0, 0, 0, 0)');
 expect(layout.buttons.map(item=>item.label)).toEqual(['Главная','Путь','Код','Прогресс']);
  expect(layout.buttons.every(item=>item.fit)).toBe(true);
  for(const button of layout.buttons)expect(button.height).toBeCloseTo(58,1);
  expect(layout.active).toEqual(['#/']);
  expect(layout.indicatorCount).toBe(1);
  expect(layout.indicatorVisible).toBe(true);
  expect(layout.indicatorAligned).toBe(true);
  expect(layout.buttons.every(item=>item.background==='rgba(0, 0, 0, 0)')).toBe(true);
  await expect.poll(async()=>{
   const bounds=await measureOverflow(page);
   return bounds.scrollWidth-bounds.clientWidth;
  },{timeout:2500}).toBe(0);
});
});
});
