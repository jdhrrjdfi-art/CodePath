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
  const live=await page.evaluate(async()=>{
    const flake=document.querySelector('.app-backdrop .winter-snow i')!;
    const fall=flake.getAnimations()[0];
    const start=Number(fall.currentTime);
    let snapshots=0;
    const original=document.startViewTransition.bind(document);
    document.startViewTransition=(...args)=>{snapshots++;return original(...args);};
    document.querySelector<HTMLButtonElement>('.topbar [data-palette-control]')!.click();
    await new Promise(resolve=>setTimeout(resolve,130));
    return {snapshots,same:fall===flake.getAnimations()[0],progress:Number(fall.currentTime)-start,playing:fall.playState};
  });
  expect(live.snapshots).toBe(0);
  expect(live.same).toBe(true);expect(live.playing).toBe('running');expect(live.progress).toBeGreaterThan(0);
  const pixels=()=>snow.evaluate(el=>{
    const c=el as HTMLCanvasElement;
    const a=c.getContext('2d')!.getImageData(c.width*.38,0,c.width*.24,c.height).data;
    return a.filter((v,i)=>i%4===3&&v>0).length;
  });
  const box=(await snow.boundingBox())!;
  const before=await pixels();
  expect(before).toBeGreaterThan(0);
  const cdp=await page.context().newCDPSession(page);
  for(let i=0;i<=8;i++)await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',
    touchPoints:[{x:box.x+box.width*(.25+i/16),y:box.y+box.height-3}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect.poll(pixels).toBeLessThan(before*.25);
  await expect(page).toHaveURL(/#\/settings/);
});
