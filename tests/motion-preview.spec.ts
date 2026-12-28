import {expect,test} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';

for(const width of [320,390,1280]) test('motion scenes keep their bounds and replay at '+width,async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.route('**/api/accounts/**',route=>route.fulfill({json:route.request().url().endsWith('/config')?{configured:false}:{user:null}}));
  await seedSyntheticProfile(page,{theme:'dark',interfaceLanguage:width===320?'en':'ru'});
  const stage=page.locator('.motion-preview');
  const options=page.locator('.sample-options button');
  await stage.scrollIntoViewIfNeeded();
  const sizes=[];
  for(const [index,name] of ['sample-type','sample-fill','sample-wipe'].entries()){
    await options.nth(index).click();
    await expect(options.nth(index)).toHaveAttribute('aria-pressed','true');
    await expect(stage).toHaveAttribute('data-scene',String(index));
    await page.locator('.sample-replay').click();
    await expect.poll(()=>stage.evaluate((el,animation)=>el.getAnimations({subtree:true})
      .some(a=>a instanceof CSSAnimation && a.animationName===animation),name)).toBe(true);
    sizes.push(await stage.evaluate(el=>{
      for(const a of el.getAnimations({subtree:true}))a.finish();
      return [el.offsetWidth,el.offsetHeight,el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight];
    }));
    expect(sizes.at(-1)?.slice(2)).toEqual([0,0]);
    expect(sizes.at(-1)).toEqual(sizes[0]);
  }
  await expect(page.locator('.sample-landscape svg')).toHaveCount(2);
  await page.emulateMedia({reducedMotion:'reduce'});
  await options.first().click();
  await page.locator('.sample-replay').click();
  await expect(stage.locator('samp')).toHaveText('42');
  expect(await stage.evaluate(el=>el.getAnimations({subtree:true}).length)).toBe(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
});
