import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
test.use({video:'on'});
test('onboarding settings close without a back button', async ({page}) => {
 await page.goto('/#/settings?from=onboarding');
 const header=page.locator('.setup-settings-header');
 await expect(header.getByRole('link',{name:'Закрыть'})).toBeVisible();
 await expect(header.getByRole('link',{name:'Назад'})).toHaveCount(0);
 await header.getByRole('link',{name:'Закрыть'}).click();
 await expect(page).toHaveURL(/#\/onboarding$/);
});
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
 test('mobile code intro and useful home content',async({page},info)=>{
   await seedSyntheticProfile(page,{interfaceLanguage:'en'});
   await page.goto('/?preview=startup#/');
   const scene=page.locator('.startup-code');
   await expect(scene).toHaveAttribute('data-ready','true');
   await expect(scene).toHaveAttribute('data-stage','field');
   await page.screenshot({path:info.outputPath('mobile-code.png')});
   await expect(page.locator('.startup-motto')).toHaveText('It all starts with one line');
  await page.waitForFunction(() => {
    const motto = document.querySelector('.startup-motto');
    return motto && Number(getComputedStyle(motto).opacity) > .95;
  });
   await expect(scene).toHaveCount(0);
   await expect(page.locator('.app-tools')).toHaveCount(0);
   await expect(page.locator('.home-advice-card')).toHaveCount(3);
   await expect(page.locator('.interest-home-grid .interest-home-card')).toHaveCount(1);
   await expect(page.locator('.mobile-nav a')).toHaveCount(4);
   await page.screenshot({path:info.outputPath('tools.png')});
   await page.locator('.topbar button[data-palette-control]').click();
   await expect(page.locator('.palette-surface')).toHaveCount(0);
   await page.screenshot({path:info.outputPath('tools-dark.png')});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
   await page.locator('.topbar-settings').click();
   await expect(page.locator('.settings-page')).toBeVisible();
 });
});

for (const theme of ['dark', 'light'] as const) {
  test('advice highlight on pointer and keyboard ' + theme, async ({page}, info) => {
    await seedSyntheticProfile(page, {theme, interfaceLanguage: theme === 'dark' ? 'ru' : 'en'});
    await page.goto('/#/');
    const cards = page.locator('.home-advice-card');
    await expect(cards).toHaveCount(3);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const icons = await cards.locator('.advice-symbol svg').evaluateAll(nodes => nodes.map(node => node.innerHTML));
    expect(new Set(icons).size).toBe(3);
    const paintMatches = (index: number, reference: number) => cards.evaluateAll((els, [a, b]) => {
      const left = getComputedStyle(els[a]);
      const right = getComputedStyle(els[b]);
      return left.backgroundImage === right.backgroundImage && left.borderTopColor === right.borderTopColor;
    }, [index, reference]);
    await page.mouse.move(1, 1);
    await expect(cards.first()).toHaveAttribute('data-kind', 'course');
    for (const index of [1, 2]) {
      expect(await paintMatches(index, 0)).toBe(false);
      await cards.nth(index).hover();
      await expect.poll(() => paintMatches(index, 0)).toBe(true);
      await page.locator('.home-advice-grid').screenshot({path: info.outputPath(theme + index + '.png')});
      await page.mouse.move(1, 1);
      await expect.poll(() => paintMatches(index, 3 - index)).toBe(true);
      expect(await paintMatches(index, 0)).toBe(false);
    }
    await cards.nth(1).locator('.advice-dismiss').focus();
    await page.keyboard.press('Tab');
    await expect(cards.nth(1).locator('a')).toBeFocused();
    await expect.poll(() => paintMatches(1, 0)).toBe(true);
  });
}

for (const width of [360, 1280]) {
  test('guest onboarding through all steps ' + width, async ({page}, info) => {
    await page.setViewportSize({width, height: 860});
    await page.route('**/api/tutor/status*', route => route.fulfill({json:{available:true}}));
    await page.route('**/api/accounts/config', route => route.fulfill({json:{configured:true,emailConfigured:true,githubConfigured:true,discordConfigured:true}}));
    await page.route('**/api/accounts/me', route => route.fulfill({json:{user:null}}));
    await page.goto('/');
    const button=(name:string|RegExp)=>page.getByRole('button',{name,exact:typeof name==='string'});
    const inspect=async (step:string)=>{
      await expect(page.locator('.setup-main')).toHaveAttribute('data-step',step);
      await expect.poll(()=>page.evaluate(()=>document.documentElement.dataset.onboardingDirection)).toBeUndefined();
      await expect(button(/^(Назад|Back)$/)).toHaveCount(0);
      await expect(page.locator('.setup-surface')).toHaveCSS('background-image','none');
      await expect(page.locator('.setup-surface')).toHaveCSS('box-shadow','none');
      await expect(page.locator('.setup-settings-link')).toHaveText('');
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
      await page.screenshot({path:info.outputPath(step+'.png'),fullPage:true});
    };
    await button('Начать настройку').click();
    await inspect('groups');
    await button(/Группа: Веб-разработка/).click();
    await button('Продолжить').click();
    await expect.poll(() => page.evaluate(() => document.getAnimations({subtree:true}).some(animation =>
      (animation.effect as KeyframeEffect | null)?.pseudoElement === '::view-transition-new(onboarding-heading)'
    )), {timeout:700}).toBe(true);
    await inspect('interests');
    await button('JavaScript').click();
    await button('Продолжить').click();
    await inspect('ai');
    await expect(button('Завершить настройку')).toBeEnabled();
    await expect(button('Подключить')).toHaveCount(0);
    await button('Завершить настройку').click();
    await expect(page.locator('.interest-home')).toBeVisible();
    await expect(page.locator('.app-tools')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.interest-home')).toBeVisible();
  });
}
