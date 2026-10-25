import {test,expect} from '@playwright/test';
import {seedSyntheticProfile,readRecords} from './controls-helpers';

test('iPhone input accepts completions explicitly, deletes without spam and keeps the header visible',async({browser})=>{
  const context=await browser.newContext({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  try{
    const page=await context.newPage();await page.route('**/api/**',route=>route.fulfill({json:{available:false,configured:false,session:null}}));
    await seedSyntheticProfile(page);await page.goto('/#/playground/python');
    const input=page.locator('textarea.mobile-code-input');await expect(input).toBeVisible();
    await expect(page.locator('.monaco-editor')).toHaveCount(0);
    await input.fill('');await input.pressSequentially('pri');
    await page.locator('.mobile-code-completion strong').filter({hasText:/^print$/}).first().click();
    await expect(input).toHaveValue('print()');
    await input.press('End');for(let i=0;i<9;i++)await input.press('Backspace');
    await expect(input).toHaveValue('');await expect(page.locator('.mobile-code-completions')).toHaveCount(0);
    await expect.poll(async()=>(await readRecords(page)).drafts['source:python:playground']).toMatchObject({source:''});
    await page.reload();await expect(input).toHaveValue('');
    await input.pressSequentially('pri');await input.press('ArrowLeft');
    await expect(page.locator('.mobile-code-completions')).toHaveCount(0);
    await expect(input).toHaveValue('pri');
    await page.goto('/#/');await page.evaluate(()=>window.scrollTo(0,900));
    await expect.poll(async()=>Math.round((await page.locator('.topbar').boundingBox())!.y)).toBe(0);
    const actions=page.locator('.interest-home-actions a');
    await expect.poll(async()=>{
      const a=await actions.nth(0).boundingBox(),b=await actions.nth(1).boundingBox();
      if(!a||!b)return 0;
      return Math.abs(a.y-b.y)<5?b.x-a.x-a.width:b.y-a.y-a.height;
    }).toBeGreaterThanOrEqual(10);
    expect(await page.locator('.interest-program-action').evaluate(element=>parseFloat(getComputedStyle(element).marginBottom))).toBeGreaterThanOrEqual(20);
    await page.screenshot({path:'test-results/alpha-regression-iphone.png'});
  }finally{await context.close();}
});
