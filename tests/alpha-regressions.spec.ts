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
    const card=page.locator('.interest-home-card').first();
    const action=card.getByRole('button',{name:'Продолжить обучение',exact:true});
    await expect(action).toHaveCount(1);
    const history=card.locator('.interest-home-links summary');
    await expect.poll(async()=>{
      const a=await action.boundingBox(),b=await history.boundingBox();
      return a&&b?b.y-a.y-a.height:0;
    }).toBeGreaterThanOrEqual(10);
    const box=await action.boundingBox(),container=await card.boundingBox();
    expect(box!.x-container!.x).toBeGreaterThanOrEqual(16);
    expect(container!.x+container!.width-box!.x-box!.width).toBeGreaterThanOrEqual(16);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:'test-results/alpha-regression-iphone.png'});
  }finally{await context.close();}
});
