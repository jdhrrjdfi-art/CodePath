import { test, expect } from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';

test('custom language fits one row and keeps its complete name', async ({page})=>{
  await page.setViewportSize({width:360,height:800});
  await page.goto('/');
  await page.getByRole('button',{name:'Начать настройку'}).click();
  await page.getByRole('button',{name:/Веб-разработка/}).click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await page.getByRole('button',{name:'Любой язык',exact:true}).click();
  const fields=page.locator('.custom-interest-fields');
  const name='ObjectPascal'.repeat(12);
  await fields.getByRole('textbox').fill('Gleam');
  await fields.screenshot({path:'test-results/cp074-custom-input-360.png',animations:'disabled'});
  await fields.getByRole('textbox').fill(name);
  for(const width of [360,390]){
    await page.setViewportSize({width,height:800});
    const [input,add]=await fields.locator('input,button').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().toJSON()));
    expect(input.height).toEqual(add.height);
    expect(input.top).toEqual(add.top);
    expect(input.right).toBeLessThan(add.left);
    expect(add.right).toBeLessThanOrEqual(width);
  }
  await fields.getByRole('button',{name:'Добавить'}).click();
  const choice=page.getByRole('button',{name,exact:true});
  await expect(choice).toHaveAttribute('aria-pressed','true');
  await page.reload();
  await expect(choice).toBeVisible();
  for(const width of [360,390]){
    await page.setViewportSize({width,height:800});
    await expect(page.locator('button[data-interest^="language:"]:visible')).toHaveCount(20);
    expect(await choice.locator('span').evaluate(node=>node.scrollWidth<=node.clientWidth+1&&node.scrollHeight<=node.clientHeight+1)).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await choice.screenshot({path:'test-results/cp074-custom-selected-390.png',animations:'disabled'});
  await choice.click();
  await expect(choice).toHaveCount(0);
});

test('progress omits empty panels and restores only recorded metrics',async({page})=>{
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;
    profile.completed={};
    profile.attempts=[];
    await saveProfile(profile);
  });
  await page.goto('/#/progress');
  await page.reload();
  const stats=page.locator('.statistics-page');
  await expect(stats.locator('.statistics-intro')).toBeVisible();
  await expect(stats.locator('.statistics-card,.statistics-section,.statistics-chart,.statistics-line')).toHaveCount(0);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;
    profile.attempts=[1,2,3].map((i)=>({lessonId:'python-first-program',at:new Date(Date.now()-i*86400000).toISOString(),passed:i!==2,failedTests:[]}));
    await saveProfile(profile);
  });
  await page.reload();
  await expect(stats.locator('.statistics-line')).toBeVisible();
  await expect(stats.locator('.statistics-bar')).toHaveCount(3);
  await expect(stats.locator('.statistics-card strong')).toHaveText(['3','1','67%']);
  for(const width of [360,390,1280]){
    await page.setViewportSize({width,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await stats.locator('.statistics-topic-track,.bar-track,.accuracy-track').evaluateAll(tracks=>tracks.every(track=>{
      const parent=track.getBoundingClientRect();
      const fill=track.firstElementChild!.getBoundingClientRect();
      return fill.left>=parent.left-1&&fill.right<=parent.right+1&&fill.top>=parent.top-1&&fill.bottom<=parent.bottom+1;
    }))).toBe(true);
  }
  await page.getByRole('button',{name:/English/}).click();
  await page.setViewportSize({width:390,height:844});
  await expect(stats.locator('h1')).not.toContainText(/[а-яё]/i);
  await expect(stats.locator('.statistics-card strong')).toHaveText(['3','1','67%']);
  const cards=stats.locator('.statistics-cards');
  expect(await cards.locator('.statistics-card').last().evaluate(el=>el.clientWidth)).toBeGreaterThan((await cards.evaluate(el=>el.clientWidth))-5);
  await page.screenshot({path:'test-results/cp074-progress-en-390.png',animations:'disabled',fullPage:true});
  await page.getByText('RU',{exact:true}).click();
  await page.getByRole('button',{name:'Минуты',exact:true}).click();
  await expect(stats.locator('.statistics-bars')).toHaveCount(0);
  await expect(stats.locator('.statistics-chart [role=status]')).toBeVisible();
});
