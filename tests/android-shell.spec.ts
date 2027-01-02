import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test.use({ userAgent:'CodePathAndroidApp/1', viewport:{width:360,height:780}, isMobile:true, hasTouch:true });

test('Android keeps the dock fixed throughout tab changes, with independent scroll positions',async({page})=>{
  await seedSyntheticProfile(page);
  const dock=page.locator('.mobile-nav');
  await expect(dock).toBeVisible();
  const result=await page.evaluate(async()=>{
    const nav=document.querySelector('.mobile-nav')!;
    const main=document.querySelector('main')!;
    const box=nav.getBoundingClientRect();
    const frame=()=>new Promise(requestAnimationFrame);
    main.scrollTop=930;
    await frame();await frame();
    const orig=main.scrollTop;
    let drift=0;
    for(const index of [1,2,3,0,2,1]){
      nav.querySelectorAll('a')[index].click();
      for(let i=0;i<7;i++){
        await frame();
        const rect=nav.getBoundingClientRect();
        drift=Math.max(drift,Math.abs(box.left-rect.left),Math.abs(box.top-rect.top),document.documentElement.scrollWidth-innerWidth,scrollY);
      }
    }
    location.hash='/settings';
    await frame();await frame();await frame();
    return {orig,drift,restored:main.scrollTop};
  });
  expect(result.orig).toBeGreaterThan(0);
  expect(result.drift).toBeLessThan(1);
  expect(result.restored).toBe(result.orig);
  await dock.locator('a').nth(2).tap();
  await page.locator('a[href="#/playground/python"]').tap();
  await expect(page.locator('.editor-toolbar').first()).toBeVisible();
  await expect(page.locator('.editor-settings-access')).toHaveCount(0);
});
test('Android keeps live snow during a palette change and sweeps only the touched area',async({page})=>{
  await seedSyntheticProfile(page);
  const toggle=page.getByRole('switch',{name:'Падающий снег'});
  if (await toggle.getAttribute('aria-checked')!=='true') await toggle.tap();
  const snow=page.locator('.dock-snow');
  await expect(snow).toBeVisible();
  const check=await page.evaluateHandle(()=>{
    const flake=document.querySelector('.app-backdrop .winter-snow i')!;
    const fall=flake.getAnimations()[0];
    const start=Number(fall.currentTime);
    return ()=>({same:fall===flake.getAnimations()[0],progress:Number(fall.currentTime)-start,playing:fall.playState});
  });
  await page.locator('.topbar [data-palette-control]').tap();
  const live=await check.evaluate(async read=>{
    const animations=()=>document.getAnimations().filter(a=>a.id==='mobile-palette-reveal');
    const start=performance.now();
    while(performance.now()-start<1400 && !animations().some(a=>a.id==='mobile-palette-reveal' && Number(a.currentTime)>45))
      await new Promise(requestAnimationFrame);
    const active=animations();
    return {animations:active.map(a=>a.id),
      clip:getComputedStyle(document.querySelector('.home-palette')!).clipPath,
      ...read()};
  });
  expect(live.animations).toEqual(['mobile-palette-reveal']);
  expect(live.clip).toMatch(/^circle\(/);
  await expect(page.locator('html[data-mobile-reveal],.android-palette-layer')).toHaveCount(0);
  expect(live.same).toBe(true);expect(live.playing).toBe('running');expect(live.progress).toBeGreaterThan(0);
  const pixels=()=>snow.evaluate(el=>{
    const c=el as HTMLCanvasElement;
    const a=c.getContext('2d')!.getImageData(c.width*.38,0,c.width*.24,c.height).data;
    return a.filter((v,i)=>i%4===3&&v>0).length;
  });
  const box=(await snow.boundingBox())!;
  await expect.poll(pixels,{timeout:7000}).toBeGreaterThan(160);
  // Stop new impacts while measuring the amount swept off the strip.
  await page.locator('.app-backdrop .winter-snow').evaluate(el=>el.getAnimations({subtree:true}).forEach(a=>a.pause()));
  const before=await pixels();
  expect(before).toBeGreaterThan(0);
  const cdp=await page.context().newCDPSession(page);
  for(let i=0;i<=8;i++)await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',
    touchPoints:[{x:box.x+box.width*(.25+i/16),y:box.y+25}]});
  await expect(page.locator('.dock-snowball')).toHaveCount(0);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});

  await expect.poll(pixels).toBeLessThan(before*.25);
  await expect(page).toHaveURL(/#\/settings/);
  await page.locator('.app-backdrop .winter-snow').evaluate(el=>el.getAnimations({subtree:true}).forEach(a=>a.play()));
  await expect.poll(pixels,{timeout:8000}).toBeGreaterThan(before*.4);
});

test('Android deposits only real contacts on an initially empty dock',async({page})=>{
  await seedSyntheticProfile(page);
  await page.addStyleTag({content:'.app-backdrop .winter-snow i{animation-play-state:paused!important;animation-delay:0s!important}'});
  const toggle=page.getByRole('switch',{name:'Падающий снег'});
  if (await toggle.getAttribute('aria-checked')==='true') await toggle.tap();
  await toggle.tap();
  const canvas=page.locator('.dock-snow');
  await expect(canvas).toBeVisible();
  expect(await canvas.evaluate(el=>{
    const nav=document.querySelector('.mobile-nav')!;
    const gap=()=>el.getBoundingClientRect().top+28-nav.getBoundingClientRect().top;
    const first=gap();
    document.documentElement.style.setProperty('--dock-bottom','32px');
    const shifted=nav.getBoundingClientRect().bottom;
    const second=gap();
    document.documentElement.style.removeProperty('--dock-bottom');
    return [first,second,innerHeight-shifted];
  })).toEqual([0,0,32]);
  const coverage=()=>canvas.evaluate(el=>{
    const c=el as HTMLCanvasElement;
    const pixels=c.getContext('2d')!.getImageData(0,0,c.width,c.height).data;
    const xs=new Set<number>();
    for(let i=3;i<pixels.length;i+=4) if(pixels[i]) xs.add(Math.floor((i/4)%c.width));
    return Array.from(xs);
  });
  expect(await coverage()).toHaveLength(0);
  // The first flake at 7% hits the shoulder. It must pass below the dock.
  const flakes=page.locator('.app-backdrop .winter-snow i');
  await flakes.first().evaluate(el=>el.dispatchEvent(new AnimationEvent('animationiteration',{bubbles:true,animationName:'winter-snowfall'})));
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  expect(await coverage()).toHaveLength(0);
  const contact=await flakes.nth(1).evaluate(el=>{
    const dock=document.querySelector('.dock-snow')!.getBoundingClientRect();
    const f=el.getAnimations()[0];
    f.currentTime=Number(f.effect!.getTiming().duration)-2;
    const box=el.getBoundingClientRect();
    f.play();
    return (box.x+box.width/2-dock.x)/dock.width;
  });
  await expect.poll(async()=>(await coverage()).length).toBeGreaterThan(0);
  await flakes.nth(1).evaluate(el=>el.getAnimations()[0].pause());
  const w=await canvas.evaluate(el=>(el as HTMLCanvasElement).width);
  expect((await coverage()).every(x=>Math.abs(x/w-contact)<.09)).toBe(true);
  const strip=(await canvas.boundingBox())!;
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
    {x:strip.x+strip.width*contact,y:strip.y+35}]});
  // No move: a press on the top edge of the dock must scatter a single deposit.
  await expect.poll(async()=>(await coverage()).length).toBe(0);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
  await expect(page).toHaveURL(/#\/settings/);
});

test('Android keeps the held bar responsive and returns to its resting position on cancel',async({page})=>{
  await seedSyntheticProfile(page);
  const bar=page.locator('.mobile-nav');
  const rect=(await bar.boundingBox())!;
  const cdp=await page.context().newCDPSession(page);
  const touch=(type:string,x:number)=>cdp.send('Input.dispatchTouchEvent',{
    type, touchPoints:x?[{x:rect.x+rect.width*x,y:rect.y+rect.height/2}]:[]
  });
  await touch('touchStart',.13);
  await expect(bar).toHaveAttribute('data-lifted','0');
  const lens=bar.locator('.mobile-nav-indicator');
  await expect.poll(async()=> (await lens.boundingBox())!.height).toBeGreaterThan((rect.height-14)*1.08);
  expect(await bar.boundingBox()).toEqual(rect);
  await expect(bar.locator('a[data-preview]')).toHaveCount(1);
  await touch('touchMove',.63);
  await expect(bar).toHaveAttribute('data-lifted','2');
  await touch('touchCancel',0);
  await expect(bar).not.toHaveAttribute('data-lifted',/.+/);
  await expect.poll(async()=>Math.abs((await bar.boundingBox())!.y-rect.y)).toBeLessThan(.2);
  await expect(page).toHaveURL(/#\/settings/);
});

test('rapid Android theme taps resolve to the last choice without stale overlays',async({page})=>{
  await seedSyntheticProfile(page,{theme:'light'});
  const toggle=page.locator('.topbar [data-palette-control]');
  const box=(await toggle.boundingBox())!;
  const tap=()=>page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
  for(const count of [2,3]){
    await tap();
    await expect(page.locator('html[data-mobile-reveal]')).toHaveCount(1);
    for(let i=1;i<count;i++)await tap();
    await expect(page.locator('html[data-mobile-reveal],.android-palette-layer,.palette-surface')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-theme',count===2?'light':'dark');
    expect(await page.evaluate(()=>document.getAnimations().filter(a=>
      (a.effect as KeyframeEffect)?.pseudoElement?.includes('view-transition')).length)).toBe(0);
  }
});

test('held lens springs inside both ends even when dragged beyond the viewport',async({page})=>{
  await seedSyntheticProfile(page);
  const nav=page.locator('.mobile-nav');
  const lens=nav.locator('.mobile-nav-indicator');
  const rect=(await nav.boundingBox())!;
  const initial=(await lens.boundingBox())!;
  const cdp=await page.context().newCDPSession(page);
  const contact=(type:string,x:number)=>cdp.send('Input.dispatchTouchEvent',{
    type,touchPoints:type==='touchCancel'?[]:[{x,y:rect.y+rect.height/2}]
  });
  await contact('touchStart',rect.x+rect.width*.875);
  await expect(nav).toHaveAttribute('data-lifted','3');
  await expect.poll(async()=>(await lens.boundingBox())!.width).toBeGreaterThan(initial.width*1.16);
  await nav.evaluate(node=>{
    const errors:number[]=[];
    const tick=()=>{
      const r=node.getBoundingClientRect(),i=node.querySelector('.mobile-nav-indicator')!.getBoundingClientRect();
      errors.push(Math.max(r.x-i.x,i.right-r.right,r.y-i.y,i.bottom-r.bottom));
      if(node.hasAttribute('data-press')||node.getAnimations({subtree:true}).some(a=>a.id==='codepath-dock-travel')) requestAnimationFrame(tick);
    };
    Object.assign(window,{errors});tick();
  });
  for(const x of [359,310,125,1,4,208,340,359])await contact('touchMove',x);
  await contact('touchCancel',0);
  await expect(nav).not.toHaveAttribute('data-press','true');
  await lens.evaluate(el=>Promise.allSettled(el.getAnimations().map(a=>a.finished)));
  const errors=await page.evaluate(()=>Reflect.get(window,'errors') as number[]);
  expect(errors.length).toBeGreaterThan(3);
  expect(Math.max(...errors)).toBeLessThan(.51);
  expect(await nav.boundingBox()).toEqual(rect);
});

test('Android bounds the wave after a slow frame and reverses at the current radius',async({page})=>{
  await seedSyntheticProfile(page,{theme:'light'});
  const sample=await page.evaluate(async()=>{
    const button=document.querySelector<HTMLButtonElement>('.topbar [data-palette-control]')!;
    const mutations: string[]=[];
    const observer=new MutationObserver(()=>mutations.push(document.documentElement.dataset.theme!));
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    const start=performance.now();
    button.click();
    const next=()=>new Promise(requestAnimationFrame);
    let animation:Animation|undefined;
    while(performance.now()-start<2000){
      animation=document.getAnimations().find(a=>a.id==='mobile-palette-reveal');
      if(animation&&Number(animation.currentTime)>150)break;
      await next();
    }
    if(!animation)throw Error('missing wave');
    const initial=Number(animation.currentTime);
    const stall=performance.now()+180;
    while(performance.now()<stall){ /* simulate a missed frame on a busy WebView */ }
    await next();
    const before=Number(animation.currentTime);
    if (before <= initial || before-initial > 66) throw Error('Skipped wave after a slow frame');
    button.click();
    const same=document.getAnimations().includes(animation);
    await next();await next();
    observer.disconnect();
    return {mutations,duration:Number(animation.effect!.getTiming().duration),before,after:Number(animation.currentTime),same,rate:animation.playbackRate};
  });
  expect(sample.mutations).toEqual([]);
  expect(sample.duration).toBeGreaterThanOrEqual(590);
  expect(sample.same).toBe(true);
  expect(sample.rate).toBe(-1);
  expect(sample.after).toBeLessThan(sample.before);
  await expect(page.locator('html')).not.toHaveAttribute('data-mobile-reveal',/.*/);
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
});

test('settings suggestion tracks swipes, springs back on cancel and only changes its own slot',async({page})=>{
  await seedSyntheticProfile(page);
  await page.goto('/#/');
  const cards=page.locator('.home-advice-card[data-kind=setting]:not([inert])');
  await expect(cards).toHaveCount(2);
  const cdp=await page.context().newCDPSession(page);
  for(const direction of [0,1,-1]){
    const row=cards.first();
    await row.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    const before=await cards.locator('h3').allTextContents();
    const r=(await row.boundingBox())!;
    const send=(type:string,delta?:number)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:delta===undefined?[]:[{x:r.x+r.width*.42+delta,y:r.y+r.height*.5}]});
    await send('touchStart',0);
    await send('touchMove',(direction||1)*40);
    await send('touchMove',(direction||1)*100);
    await expect.poll(()=>row.evaluate(n=>Math.abs(parseFloat(getComputedStyle(n).translate)))).toBeGreaterThan(95);
    await send(direction?'touchEnd':'touchCancel');
    await expect(page.locator('.home-advice-card[inert]')).toHaveCount(0);
    if(direction)await expect(row.locator('h3')).not.toHaveText(before[0]);
    else await expect(row.locator('h3')).toHaveText(before[0]);
    await expect(cards.last().locator('h3')).toHaveText(before[1]);
    await expect(page).not.toHaveURL(/settings/);
    await row.evaluate(n=>Promise.allSettled(n.getAnimations().map(a=>a.finished)));
  }
});

test('held buttons follow vertical Android touches without activating after a drag',async({page})=>{
  await seedSyntheticProfile(page);
  await page.goto('/#/');
  const cdp=await page.context().newCDPSession(page);
  for (const selector of ['.topbar-settings','.home-advice-card .button']){
    const button=page.locator(selector).first();
    await button.scrollIntoViewIfNeeded();
    const b=(await button.boundingBox())!;
    const send=(type:string,dy?:number)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:dy===undefined?[]:[{x:b.x+b.width/2,y:b.y+b.height/2+dy}]});
    await send('touchStart',0);
    await page.waitForTimeout(260);
    await send('touchMove',18);
    await send('touchMove',64);
    await expect.poll(()=>button.evaluate(el=>Math.abs(parseFloat(getComputedStyle(el).translate.split(' ')[1])||0))).toBeGreaterThan(7);
    await send('touchEnd');
    await expect(button).not.toHaveAttribute('data-glass-held','');
    await expect(page).toHaveURL(/#\/$/);
  }
});

test('reset stays inside a compact dialog and can be cancelled',async({page})=>{
  await seedSyntheticProfile(page);
  await page.goto('/#/settings');
  await page.locator('.reset-data > button').click();
  const sheet=page.locator('dialog.reset-sheet');
  await expect(sheet).toBeVisible();
  const rect=(await sheet.boundingBox())!;
  expect(rect.width).toBeLessThan(350);
  expect(rect.height).toBeLessThan(740);
  await page.setViewportSize({width:360,height:385});
  await sheet.locator('input').focus();
  await expect.poll(()=>sheet.evaluate(s=>s.getBoundingClientRect().bottom)).toBeLessThan(385);
  await sheet.getByRole('button',{name:'Отмена',exact:true}).click();
  await expect(sheet).toBeHidden();
});

test('mobile wave paints a single disc without rectangular gaps on both themes',async({page})=>{
  await seedSyntheticProfile(page,{theme:'light'});
  await page.goto('/#/');
  const button=page.locator('.topbar [data-palette-control]');
  await expect(button).toBeVisible();
  for(const theme of ['light','dark']){
    const mask=await page.evaluate(()=>{
      const proto=Animation.prototype;
      const descriptor=Object.getOwnPropertyDescriptor(proto,'currentTime')!;
      Object.defineProperty(proto,'currentTime',{...descriptor,set(this:Animation,value:number){
        descriptor.set!.call(this,this.id==='mobile-palette-reveal'?Math.min(160,value):value);
      }});
      (window as any).resumeWave=()=>Object.defineProperty(proto,'currentTime',descriptor);
      const control=document.querySelector<HTMLElement>('.topbar [data-palette-control]')!;
      control.click();
      return document.documentElement.dataset.theme;
    });
    expect(mask).toBe(theme);
    await page.waitForFunction(()=>document.getAnimations().some(a=>a.id==='mobile-palette-reveal'&&Number(a.currentTime)===160));
    const screenshot=await page.screenshot();
    const mismatch=await page.evaluate(async ({data,theme})=>{
      const clip=getComputedStyle(document.querySelector('.mobile-palette')!).clipPath;
      const [radius,x,y]=clip.match(/[0-9.]+/g)!.map(Number);
      const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
      const canvas=document.createElement('canvas');canvas.width=innerWidth;canvas.height=innerHeight;
      const ctx=canvas.getContext('2d')!;ctx.drawImage(img,0,0,innerWidth,innerHeight);
      const pixels=ctx.getImageData(0,0,innerWidth,innerHeight).data;
      let wrong=0,count=0;
      for(let j=16;j<innerHeight-24;j+=32)for(let i=16;i<innerWidth-16;i+=32){
        const distance=Math.hypot(i-x,j-y)-radius;
        if(Math.abs(distance)<24)continue;
        let light=0;
        for(let dy=-8;dy<8;dy++)for(let dx=-8;dx<8;dx++){
          if(pixels[4*((j+dy)*innerWidth+i+dx)+1]>135)light++;
        }
        if((light>128)!==((distance>0)===(theme==='light')))wrong++;
        count++;
      }
      (window as any).resumeWave();
      return wrong/count;
    },{data:screenshot.toString('base64'),theme});
    expect(mismatch).toBeLessThan(.08);
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme==='light'?'dark':'light');
  }
});

test('mobile handoff never fades back through the old colours',async({page})=>{
  await seedSyntheticProfile(page,{theme:'light'});
  const fades=await page.evaluate(async()=>{
    const button=document.querySelector<HTMLButtonElement>('.topbar [data-palette-control]')!;
    const frames:string[]=[];
    for (const theme of ['dark','light']) {
      button.click();
      while(document.documentElement.dataset.theme!==theme) await new Promise(requestAnimationFrame);
      for(let i=0;i<4;i++){
        await new Promise(requestAnimationFrame);
        for(const a of document.getAnimations()) if(a instanceof CSSTransition && /color|fill|stroke/.test(a.transitionProperty))
          frames.push(a.transitionProperty);
      }
    }
    return [...new Set(frames)];
  });
  expect(fades).toEqual([]);
});

test('Android English includes the navigation, settings and account sheet',async({page})=>{
  await page.addInitScript(()=>{
    const bridge={onmessage:null as null|((e:MessageEvent<string>)=>void),postMessage(raw:string){
      const {id,path}=JSON.parse(raw);
      const body=path==='config'?{configured:true,emailConfigured:true,githubConfigured:true,discordConfigured:true}:{user:null,csrf:null};
      queueMicrotask(()=>bridge.onmessage?.(new MessageEvent('message',{data:JSON.stringify({id,status:200,body})})));
    }};
    Object.assign(window,{CodePathAccounts:bridge,CodePathSignIn:{postMessage(){}}});
  });
  await seedSyntheticProfile(page,{interfaceLanguage:'en'});
  const russian=async()=>page.evaluate(()=>Array.from(document.querySelectorAll('main,.mobile-nav,.topbar,dialog[open]'))
    .flatMap(el=>[(el as HTMLElement).innerText,...Array.from(el.querySelectorAll('[aria-label],[title],[placeholder]'),n=>
      [n.getAttribute('aria-label'),n.getAttribute('title'),n.getAttribute('placeholder')].join(' '))])
    .flatMap(text=>text.split('\n')).filter(line=>/[а-яё]/i.test(line)));
  await expect(page.locator('html')).toHaveAttribute('lang','en');
  await page.getByRole('banner').getByRole('button',{name:'Guest',exact:true}).click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  expect.soft(await russian()).toEqual([]);
  await page.locator('.sheet-close-icon').click();
  for(const route of ['progress','path','','settings']){
    await page.goto('/#/'+route);
    await expect(page.locator('main')).toBeVisible();
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    expect.soft(await russian(),route).toEqual([]);
  }
});

test('touch cancel restores the speed plate without changing the preference',async({page})=>{
  await seedSyntheticProfile(page);
  const group=page.locator('.glass-speed');
  await group.scrollIntoViewIfNeeded();
  const selected=group.locator('[aria-pressed=true]');
  const text=await selected.innerText();
  const box=(await selected.boundingBox())!;
  const x=box.x+box.width/2, y=box.y+box.height/2;
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+50,y}]});
  await expect(group).toHaveAttribute('data-sliding','');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
  await expect(group).not.toHaveAttribute('data-held','');
  await expect(selected).toHaveText(text);
  await expect.poll(async()=>Math.abs((await group.locator('.segment-indicator').boundingBox())!.x-box.x)).toBeLessThan(1);
});
