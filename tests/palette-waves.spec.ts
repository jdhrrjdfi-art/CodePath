import {expect,test,type Page} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';

async function scene(page:Page){
 await page.addInitScript(()=>{const start=document.startViewTransition?.bind(document);(window as any).nativeCaptures=0;if(start)document.startViewTransition=(...args:Parameters<typeof start>)=>{(window as any).nativeCaptures++;return start(...args);};});
 await page.addInitScript(()=>{const attach=Element.prototype.attachShadow;(window as any).paletteRoots=[];Element.prototype.attachShadow=function(options){const root=attach.call(this,options);if(this.classList.contains('palette-surface'))(window as any).paletteRoots.push({host:this,root});return root;};});
 await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'application/javascript',body:'window.google={accounts:{id:{initialize(){},renderButton(el){const b=document.createElement("button");b.textContent="Google";el.append(b)},disableAutoSelect(){}}}}'}));
 await page.route('**/api/accounts/**',route=>route.fulfill({json:route.request().url().endsWith('/config')?{configured:true,clientId:'123456789-test.apps.googleusercontent.com',emailConfigured:true,githubConfigured:true,discordConfigured:true}:route.request().url().endsWith('/challenge')?{nonce:'synthetic-nonce',csrf:'synthetic-csrf'}:{user:null}}));
 await seedSyntheticProfile(page);
 await page.evaluate(()=>new Promise<void>((resolve,reject)=>{const request=indexedDB.open('codepath-ai');request.onsuccess=()=>{const db=request.result,tx=db.transaction('profile','readwrite'),store=tx.objectStore('profile'),read=store.get('local');read.onsuccess=()=>{const profile=read.result;profile.settings.theme='dark';profile.settings.appearance={version:1,snow:true,background:'aurora',accent:'sky',motion:true,motionLevel:'rich',typography:{font:'golos'}};store.put(profile,'local');};tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};request.onerror=()=>reject(request.error);}));
 await page.reload();await expect(page.locator('.app-shell')).toBeVisible();await page.locator('.theme-options').scrollIntoViewIfNeeded();await page.waitForTimeout(100);
}
const surfaces=(page:Page)=>page.locator('.palette-surface:not(.palette-background)');
const mask=(page:Page,theme:string)=>page.locator(`.palette-surface:not(.palette-background)[data-palette^="${theme}:"]`);
const radii=(page:Page,theme:string)=>page.locator(`.palette-mask-defs[data-palette^="${theme}:"] mask circle`).evaluateAll(elements=>elements.map(e=>Number(e.getAttribute("r"))));

for(const width of [1280,2560])test(`rapid theme choices keep one front and preserve actual interface pixels at ${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:width===2560?1440:900});await page.clock.install();await scene(page);
 const light=page.locator('.theme-option').filter({hasText:'Светлая'}),dark=page.locator('.theme-option').filter({hasText:'Тёмная'}),box=(await light.boundingBox())!;
 const darkBox=(await dark.boundingBox())!;await page.clock.pauseAt(await page.evaluate(()=>Date.now()+100));
 const tap=async(b:typeof box)=>page.mouse.click(b.x+b.width/2,b.y+b.height/2);
 const p={x:Math.round(Math.min(box.x+box.width/2+300,width-40)),y:Math.round(box.y+box.height/2)},clip={x:p.x,y:p.y,width:1,height:1};
 await page.evaluate(point=>{
  const probe=document.createElement('div');probe.id='palette-ui-probe';probe.style.cssText=`position:fixed;left:${point.x}px;top:${point.y}px;width:8px;height:8px;z-index:100;background:var(--text)`;document.querySelector('.app-shell')!.append(probe);
  const reference=document.createElement('div');reference.id='palette-reference';reference.style.cssText='position:fixed;left:1px;top:1px;width:1px;height:1px;z-index:2147483400';document.body.append(reference);
 },p);
 await page.evaluate(()=>{(window as any).originalWallpaper=document.querySelector('.app-backdrop-canvas');(window as any).originalSnow=document.querySelector('.winter-snow');});
 await tap(box);await page.clock.runFor(400);await expect(surfaces(page)).toHaveCount(2);
 const paletteTokens=await page.evaluate(()=>(window as any).paletteRoots.filter((entry:any)=>entry.host.isConnected&&!entry.host.classList.contains('palette-background')).map(({root,host}:any)=>{const option=root.querySelector('.theme-option');return {theme:host.dataset.theme,panel:getComputedStyle(host).getPropertyValue('--panel').trim(),text:getComputedStyle(option).color,tokenText:getComputedStyle(host).getPropertyValue('--text').trim()};}));
 expect(paletteTokens.length).toBeGreaterThanOrEqual(2);
 for(const tokens of paletteTokens){expect(tokens.panel).not.toBe('');expect(tokens.text).toBe(tokens.tokenText);}
 const geometry=await page.evaluate(()=>(window as any).paletteRoots.filter((entry:any)=>entry.host.isConnected&&!entry.host.classList.contains('palette-background')).flatMap(({root,host}:any)=>['.theme-options','.sidebar','.topbar'].map(selector=>{const original=document.querySelector(selector)!,clone=root.querySelector(selector),source=original.getBoundingClientRect(),copy=clone?.getBoundingClientRect();return {selector,palette:host.dataset.palette,source:source.toJSON(),copy:copy?.toJSON(),sourceFont:getComputedStyle(original).font,copyFont:clone&&getComputedStyle(clone).font,scroll:[window.scrollY,root.querySelector('.palette-body').scrollTop],difference:copy?Math.max(...['x','y','width','height'].map(key=>Math.abs((source as any)[key]-(copy as any)[key]))):Infinity};})));
 if(Math.max(...geometry.map((entry:any)=>entry.difference))>=1)console.log(JSON.stringify(geometry));
 expect(Math.max(...geometry.map((entry:any)=>entry.difference))).toBeLessThan(1);
 const distance=Math.hypot(p.x-(box.x+box.width/2),p.y-(box.y+box.height/2));
 await expect.poll(()=>radii(page,'light').then(values=>values[0])).toBeGreaterThan(distance+25);
 await page.evaluate(()=>{document.getElementById('palette-reference')!.style.background=getComputedStyle(document.getElementById('palette-ui-probe')!).backgroundColor;});
 const expected=await page.screenshot({clip:{x:1,y:1,width:1,height:1},path:info.outputPath('expected-light-pixel.png')});
 const actual=await page.screenshot({clip,path:info.outputPath('actual-light-pixel.png')});
 if(!actual.equals(expected)){await page.screenshot({path:info.outputPath('pixel-failure.png')});console.log(await page.evaluate(()=>(window as any).paletteRoots.filter((entry:any)=>entry.host.isConnected&&!entry.host.classList.contains('palette-background')).map(({host,root}:any)=>{const p=root.querySelector('#palette-ui-probe'),b=p?.getBoundingClientRect();return {palette:host.dataset.palette,mask:getComputedStyle(host).mask,probe:p&&getComputedStyle(p).backgroundColor,box:b?.toJSON(),text:getComputedStyle(host).getPropertyValue('--text')};})));}
 expect(actual.equals(expected)).toBe(true);
 const first=(await radii(page,'light'))[0];
 await tap(darkBox);await page.clock.runFor(32);await expect(page.locator('html')).toHaveAttribute('data-theme','dark',{timeout:150});
 await expect.poll(()=>radii(page,'light').then(values=>values.length)).toBe(1);
 // A queued dark choice must not mix into the still-expanding light front.
 expect((await page.screenshot({clip})).equals(expected)).toBe(true);
 expect((await radii(page,'light'))[0]).toBeGreaterThan(first);
 await tap(box);await page.clock.runFor(16);await expect.poll(()=>radii(page,'light').then(values=>values.length)).toBe(1);
 expect(await page.evaluate(()=>(window as any).paletteRoots.filter((entry:any)=>entry.host.isConnected&&!entry.host.classList.contains('palette-background')).every(({root}:any)=>root.querySelectorAll('.theme-option[aria-pressed="true"]').length===1&&root.querySelectorAll('.theme-option[aria-pressed="false"] > span:last-child > svg').length===2))).toBe(true);
 await page.screenshot({path:info.outputPath('coalesced-front.png')});
 expect(await page.evaluate(()=>(window as any).nativeCaptures)).toBe(0);
 // The latest queued choice wins after a single clean reveal. Preserve the
 // slow motion preference without stacking circles or capturing the canvas.
 await tap(darkBox);await page.clock.runFor(350);
 expect(await page.locator('.palette-mask-defs mask g').evaluateAll(groups=>groups.every(group=>group.querySelectorAll('circle').length<=1))).toBe(true);
 await page.clock.runFor(2300);await expect(surfaces(page)).toHaveCount(0);
 await page.evaluate(()=>{document.getElementById('palette-reference')!.style.background=getComputedStyle(document.getElementById('palette-ui-probe')!).backgroundColor;});
 const expectedDark=await page.screenshot({clip:{x:1,y:1,width:1,height:1}});
 expect((await page.screenshot({clip})).equals(expectedDark)).toBe(true);
 expect(await page.evaluate(()=>document.querySelector('.app-backdrop-canvas')===(window as any).originalWallpaper&&document.querySelector('.winter-snow')===(window as any).originalSnow)).toBe(true);
 await expect(page.locator('.app-shell')).not.toHaveCSS('opacity','0');
});

test('24 alternating themes reuse two palettes, keep live pixels/snow and release all layers',async({page},info)=>{
 await page.setViewportSize({width:2560,height:1440});await scene(page);
 await page.evaluate(()=>{
  (window as any).wallpaper=document.querySelector('.app-backdrop-canvas');(window as any).snow=document.querySelector('.winter-snow');(window as any).snowAnimation=(window as any).snow.querySelector('i').getAnimations()[0];(window as any).snowAt=(window as any).snowAnimation.currentTime;
  const marker=document.createElement('div');marker.id='palette-live-wallpaper';marker.style.cssText='position:fixed;right:0;top:0;width:8px;height:8px;background:rgb(0,0,255);z-index:20';document.querySelector('.app-backdrop')!.append(marker);
  (window as any).gaps=[];let last=performance.now();(window as any).sampling=true;function tick(now:number){if(!(window as any).sampling)return;(window as any).gaps.push(now-last);last=now;requestAnimationFrame(tick);}requestAnimationFrame(tick);
 });
 const clip={x:2557,y:2,width:1,height:1},blue=await page.screenshot({clip});
 const boxes=await Promise.all(['Светлая','Тёмная'].map(name=>page.locator('.theme-option').filter({hasText:name}).boundingBox()));
 for(let index=0;index<24;index++){
  const box=boxes[index%2]!;await page.mouse.click(box.x+box.width/2,box.y+box.height/2);await expect(page.locator('html')).toHaveAttribute('data-theme',index%2?'dark':'light',{timeout:150});
  expect(await surfaces(page).count()).toBeLessThanOrEqual(2);expect(await page.locator('.palette-background').count()).toBeLessThanOrEqual(2);
  expect(await page.locator('.palette-mask-defs mask g').evaluateAll(groups=>groups.every(group=>group.querySelectorAll('circle').length<=1))).toBe(true);
  if(index===3){await page.evaluate(()=>document.getElementById('palette-live-wallpaper')!.style.background='rgb(255,0,0)');expect((await page.screenshot({clip})).equals(blue)).toBe(false);await page.evaluate(()=>document.getElementById('palette-live-wallpaper')!.style.background='rgb(0,0,255)');expect((await page.screenshot({clip})).equals(blue)).toBe(true);}
 }
 await page.screenshot({path:info.outputPath('24-theme-fronts.png')});
 expect(await page.evaluate(()=>(window as any).nativeCaptures)).toBe(0);
 expect(await page.evaluate(()=>document.querySelector('.app-backdrop-canvas')===(window as any).wallpaper&&document.querySelector('.winter-snow')===(window as any).snow&&(window as any).snowAnimation.currentTime>(window as any).snowAt)).toBe(true);
 await expect(surfaces(page)).toHaveCount(0);await expect(page.locator('.palette-ui-group,.palette-background-group')).toHaveCount(0);
 console.log(await page.evaluate(()=>{(window as any).sampling=false;const gaps=(window as any).gaps.sort((a:number,b:number)=>a-b);return {themeFloodP95:Math.round(gaps[Math.floor(gaps.length*.95)]),frames:gaps.length};}));
});

test('waves do not require native capture; reduced motion and unrelated controls clean them',async({page})=>{
 await page.addInitScript(()=>Object.defineProperty(document,'startViewTransition',{value:undefined,configurable:true}));await scene(page);
 await page.locator('.theme-option').filter({hasText:'Светлая'}).click();await expect(surfaces(page)).toHaveCount(2);
 await page.emulateMedia({reducedMotion:'reduce'});await page.locator('.theme-option').filter({hasText:'Тёмная'}).click();await expect(surfaces(page)).toHaveCount(0);await expect(page.locator('.app-shell')).not.toHaveCSS('opacity','0');
 await page.emulateMedia({reducedMotion:'no-preference'});await page.locator('.theme-option').filter({hasText:'Светлая'}).click();await expect(surfaces(page)).toHaveCount(2);await page.locator('.topbar a[href="#/settings"]').click();await expect(surfaces(page)).toHaveCount(0);
});

test('palette animation continues while the page scrolls with the mouse wheel',async({page})=>{
 await scene(page);
 await page.locator('.theme-option').filter({hasText:'Светлая'}).click();await expect(surfaces(page)).toHaveCount(2);
 await page.mouse.wheel(0,240);await expect(surfaces(page)).toHaveCount(2);
 await page.waitForTimeout(2100);await expect(surfaces(page)).toHaveCount(0);await expect(page.locator('.app-shell')).not.toHaveCSS('opacity','0');
});

test('background frame pacing stays responsive during page scrolling',async({page})=>{
 await scene(page);
 await page.evaluate(()=>{
  const canvas=document.querySelector<HTMLCanvasElement>('.app-backdrop-canvas')!,context=canvas.getContext('2d')!;
  const timestamps:number[]=[];const clear=context.clearRect.bind(context);
  context.clearRect=(...args:Parameters<typeof context.clearRect>)=>{timestamps.push(performance.now());clear(...args);};
  (window as any).__backgroundFrameTimes=timestamps;
 });
 await page.waitForTimeout(250);
 for(let index=0;index<8;index++){await page.mouse.wheel(0,160);await page.waitForTimeout(70);}
 await page.waitForTimeout(250);
 const result=await page.evaluate(()=>{
  const stamps=(window as any).__backgroundFrameTimes as number[];
  const gaps=stamps.slice(1).map((stamp,index)=>stamp-stamps[index]).sort((a,b)=>a-b);
  return {frames:stamps.length,p95:gaps[Math.floor(gaps.length*.95)]??Infinity,max:gaps.at(-1)??Infinity};
 });
 console.log('background scroll pacing',JSON.stringify(result));
 expect(result.frames).toBeGreaterThan(20);
 expect(result.p95).toBeLessThan(80);
 expect(result.max).toBeLessThan(180);
});

test('rapid custom color wheel drags keep both controls visible and persist the selected HEX',async({page})=>{
 await scene(page);await page.locator('.custom-theme-option').click();
 const wheel=page.getByRole('slider',{name:'Выбор цвета'}),brightness=page.getByRole('slider',{name:'Яркость'});await wheel.scrollIntoViewIfNeeded();const box=(await wheel.boundingBox())!;
 const colors=new Set<string>();
 for(const [x,y] of [[.82,.24],[.72,.72],[.24,.48],[.9,.5]] as const){
  await page.mouse.move(box.x+box.width*x,box.y+box.height*y);await page.mouse.down();
  for(const [dx,dy] of [[-5,3],[4,-6],[6,2],[-3,4]] as const){await page.mouse.move(box.x+box.width*x+dx,box.y+box.height*y+dy);await expect(wheel).toBeVisible();await expect(page.locator('.color-wheel-marker')).toBeVisible();}
  await page.mouse.up();const hex=(await page.locator('.accent-wheel-current code').innerText()).trim();expect(hex).toMatch(/^#[0-9A-F]{6}$/);colors.add(hex);await expect(brightness).toBeVisible();
 }
 expect(colors.size).toBeGreaterThan(2);const selected=(await page.locator('.accent-wheel-current code').innerText()).trim();
 await page.reload();await expect(page.locator('.app-shell')).toBeVisible();await page.locator('.custom-theme-option').click();await expect(page.locator('.accent-wheel-current code')).toHaveText(selected);
});

test('accent waves reuse palettes and provider controls fit inside the account popover',async({page})=>{
 await scene(page);await page.locator('.topbar .profile-identity').click();const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();const controls=dialog.locator('.account-provider-icons > :is(.account-provider-icon,.google-provider-icon)');await expect(controls).toHaveCount(4);
 const boxes=await controls.evaluateAll(elements=>elements.map(e=>e.getBoundingClientRect().toJSON())),panel=(await dialog.boundingBox())!;
 for(const box of boxes){expect(box.width).toBeCloseTo(box.height,0);expect(box.x).toBeGreaterThanOrEqual(panel.x);expect(box.right).toBeLessThanOrEqual(panel.x+panel.width);}
 await page.keyboard.press('Escape');await page.locator('.custom-theme-option').click();const wheel=page.getByRole('slider',{name:'Выбор цвета'});await wheel.scrollIntoViewIfNeeded();const box=(await wheel.boundingBox())!;const colors=new Set<string>();
 for(let index=0;index<12;index++){const points=[[.82,.24],[.72,.72],[.24,.48]] as const,[x,y]=points[index%points.length];await page.mouse.move(box.x+box.width*x,box.y+box.height*y);await page.mouse.down();await page.mouse.move(box.x+box.width*x+4,box.y+box.height*y-2,{steps:3});await page.mouse.up();colors.add((await page.locator('.accent-wheel-current code').innerText()).trim());expect(await surfaces(page).count()).toBeLessThanOrEqual(2);}
 expect(colors.size).toBeGreaterThan(2);
});

test('mobile custom colour keeps the HEX and the brightness range above the dock', async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await scene(page);
  const trigger=page.locator('.custom-theme-option');
  await trigger.evaluate(element=>element.scrollIntoView({block:'center',behavior:'instant'}));
  await trigger.click();
  const picker=page.locator('.accent-wheel-current');
  await expect(picker).toBeVisible();
  await expect.poll(async()=>picker.evaluate(element=>element.getBoundingClientRect().bottom
    < document.querySelector('.mobile-nav')!.getBoundingClientRect().top)).toBe(true);
  await expect.poll(async()=>page.locator('.color-wheel').evaluate(element=>element.offsetHeight
    === (document.querySelector('.color-brightness') as HTMLElement).offsetHeight)).toBe(true);
  await page.waitForFunction(()=>document.querySelector('.custom-theme-palette-disclosure')?.getAnimations().length===0);
  const box=await picker.boundingBox(),dock=await page.locator('.mobile-nav').boundingBox();
  expect(box!.y+box!.height).toBeLessThan(dock!.y);
});
