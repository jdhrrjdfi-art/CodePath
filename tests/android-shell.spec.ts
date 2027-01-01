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
    const animations=()=>document.getAnimations().filter((a):a is CSSAnimation=>a instanceof CSSAnimation);
    const start=performance.now();
    while(performance.now()-start<1400 && !animations().some(a=>a.animationName==='mobile-palette-reveal' && Number(a.currentTime)>45))
      await new Promise(requestAnimationFrame);
    const active=animations().filter(a=>a.animationName==='mobile-palette-reveal');
    return {animations:active.map(a=>(a.effect as KeyframeEffect).pseudoElement),
      clip:getComputedStyle(document.documentElement,'::view-transition-new(root)').clipPath,
      ...read()};
  });
  expect(live.animations).toEqual(['::view-transition-new(root)']);
  expect(live.clip).toMatch(/^circle\([1-9]/);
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

test('native reveal waits for capture and queues the last tap without stacking overlays',async({page})=>{
  await seedSyntheticProfile(page,{theme:'light'});
  await page.evaluate(()=>{
    const events:string[]=[];
    const bridge={onmessage:null as null | ((e:MessageEvent)=>void),postMessage(raw:string){
      const {action,id}=JSON.parse(raw);
      events.push(action);
      const send=(phase:string)=>bridge.onmessage?.(new MessageEvent('message',{data:id+':'+phase}));
      if(action==='capture') setTimeout(()=>send('captured'),80);
      if(action==='play'){send('playing');setTimeout(()=>send('done'),170)}
    }};
    Object.assign(window,{CodePathTheme:bridge,events});
    const button=document.querySelector<HTMLButtonElement>('.topbar [data-palette-control]')!;
    button.click();button.click();
  });
  const root=page.locator('html');
  await expect.poll(()=>page.evaluate(()=>Reflect.get(window,'events'))).toEqual(['capture','play','capture','play']);
  await expect(root).not.toHaveAttribute('data-mobile-reveal',/.*/);
  await expect(root).toHaveAttribute('data-theme','light');
  expect(await page.evaluate(()=>Reflect.get(window,'CodePathTheme').onmessage)).toBeNull();
  await page.evaluate(()=>{
    const button=document.querySelector<HTMLButtonElement>('.topbar [data-palette-control]')!;
    button.click();button.click();button.click();
  });
  await expect(root).toHaveAttribute('data-theme','dark');
  await expect(root).not.toHaveAttribute('data-mobile-reveal',/.*/);
  expect(await page.evaluate(()=>Reflect.get(window,'events'))).toEqual(['capture','play','capture','play','capture','play']);
});
