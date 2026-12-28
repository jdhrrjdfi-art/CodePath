import { test, expect } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test.use({ viewport:{width:360,height:780}, hasTouch:true, isMobile:true });

test('glass controls persist and the switch tracks a drag and cancels cleanly', async ({page},info)=>{
  await seedSyntheticProfile(page,{theme:'dark'});
  const toggle = page.getByRole('switch',{name:'Линза вкладок'});
  const nav = page.locator('.mobile-nav');
  const lens = nav.locator('.mobile-nav-indicator');
  const root = page.locator('html');
  await toggle.scrollIntoViewIfNeeded();
  const glass = page.locator('.glass-settings');
  await glass.locator('summary').click();
  await page.waitForTimeout(550);
  await glass.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await page.screenshot({path:info.outputPath('glass.png')});
  const quality=async (name:string)=>{
    await glass.getByRole('combobox',{name:'Качество эффектов'}).click();
    await page.getByRole('option',{name,exact:true}).click();
  };
  await quality('Высокое');
  await expect(lens).toHaveCSS('backdrop-filter',/cp-glass-tab/);
  const knob = toggle.locator('span');
  await toggle.evaluate(el=>el.scrollIntoView({behavior:'instant',block:'center'}));
  const r=(await toggle.boundingBox())!;
  await page.mouse.move(r.x+r.width-8,r.y+14);
  await page.mouse.down();
  await expect(toggle).toHaveAttribute('data-held','');
  await page.mouse.move(r.x+8,r.y+14,{steps:6});
  await expect(knob).toHaveCSS('scale',/1.42/);
  await page.mouse.up();
  await expect(toggle).not.toBeChecked();
  await expect(lens).toHaveCSS('backdrop-filter','none');
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).toBeChecked();
  await toggle.evaluate(el=>el.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true})));
  await expect(toggle).toBeChecked();
  const bend = glass.getByRole('slider',{name:'Преломление'});
  await bend.fill('45');
  await expect(root).toHaveAttribute('data-bend',String(45/70));
  await quality('Низкое');
  await expect(lens).not.toHaveCSS('backdrop-filter',/cp-glass-tab/);
  await page.reload();
  await expect(root).toHaveAttribute('data-glass','low');
  await glass.locator('summary').tap();
  await expect(bend).toHaveValue('45');
  await quality('Высокое');
  await glass.getByRole('button',{name:'Сбросить Преломление'}).tap();
  await expect(bend).toHaveValue('70');
  await glass.getByRole('switch',{name:'Liquid Glass',exact:true}).tap();
  await expect(root).toHaveAttribute('data-glass','off');
  await expect(lens).toHaveCSS('backdrop-filter','none');
  await page.setViewportSize({width:320,height:710});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

test('each motion style gives the tab lens a different pose and lands on the selected link', async ({page},info)=>{
  await seedSyntheticProfile(page,{theme:'dark'});
  const nav=page.locator('.mobile-nav');
  const lens=nav.locator('.mobile-nav-indicator');
  const poses=[];
  for(const style of ['smooth','spring','airy']){
    await page.locator('.motion-style-option[data-style="'+style+'"]').tap();
    await page.locator('.motion-settings').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    if(style==='spring')await page.screenshot({path:info.outputPath('motion.png')});
    await nav.getByRole('link').first().tap();
    await expect(nav).toHaveAttribute('data-active-index','0');
    await page.waitForTimeout(520);
    await nav.getByRole('link').last().tap();
    const sample = await lens.evaluate(async el=>{
      const a=el.getAnimations().find(a=>a.id==='codepath-dock-travel')!;
      const t=Number(a.effect!.getTiming().duration);
      a.pause();a.currentTime=t*.36;
      const transform = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      a.play();await a.finished;
      return [transform.a.toFixed(3),transform.d.toFixed(3),t];
    });
    poses.push(sample);
    const box=(await lens.boundingBox())!, target=(await nav.getByRole('link').last().boundingBox())!;
    expect(Math.abs(box.x+box.width/2-target.x-target.width/2)).toBeLessThan(2);
    await page.goto('/index.html#/settings');
  }
  expect(new Set(poses.map(([x,y])=>x+','+y)).size).toBe(3);
  console.log('Dock samples',poses);
});
