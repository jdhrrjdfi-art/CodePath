import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
test.use({video:'on'});
test('live wave overlap, cleanup, theme persistence and responsive navigation',async({page},info)=>{
 await seedSyntheticProfile(page,{theme:'dark'});
 await page.goto('/#/settings');
 await page.locator('.theme-options').scrollIntoViewIfNeeded();
 const boxes=await Promise.all(['Светлая','Тёмная'].map(name=>page.locator('.theme-option').filter({hasText:name}).boundingBox()));
 for(const box of [boxes[0]!,boxes[1]!,boxes[0]!]){
   await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
   await page.waitForTimeout(70);
 }
 const circles=page.locator('.palette-mask-defs').first().locator('mask circle');
 await expect(circles).toHaveCount(3,{timeout:500});
 await page.screenshot({path:info.outputPath('waves.png')});
 await expect(page.locator('.palette-surface')).toHaveCount(0);
 await page.reload();
 await expect(page.locator('html')).toHaveAttribute('data-theme','light');
 await page.locator('.motion-style-option[data-style=spring]').click();
 await page.locator('.motion-preview').scrollIntoViewIfNeeded();
 await page.waitForTimeout(5500);
 await page.screenshot({path:info.outputPath('scene.png')});
 await page.goto('/#/progress');
 await expect(page.locator('main[data-page=progress]')).toBeVisible();
 await expect(page.locator('.app-tools')).toHaveCount(0);
});
test.describe('Android shell',()=>{
 test.use({userAgent:'Mozilla/5.0 Android CodePathAndroidRemote/1',viewport:{width:390,height:844}});
 test('app only horizon and tools',async({page},info)=>{
   await seedSyntheticProfile(page,{interfaceLanguage:'en'});
   await page.goto('/?preview=startup#/');
   const arc=page.locator('.startup-arc');
   await expect(arc).toHaveCSS('animation-name','mobile-horizon');
   await page.waitForTimeout(3400);
   await page.screenshot({path:info.outputPath('arc.png')});
   await expect(arc).toHaveCount(0);
   await expect(page.locator('.app-tools a')).toHaveCount(4);
   await page.screenshot({path:info.outputPath('tools.png')});
   await page.locator('.topbar button[data-palette-control]').click();
   await expect(page.locator('.palette-surface')).toHaveCount(0);
   await page.screenshot({path:info.outputPath('tools-dark.png')});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
   await page.locator('.app-tools a').last().click();
   await expect(page.locator('.settings-page')).toBeVisible();
 });
});
