import { test, expect } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test('project import recovers after format, parse and size failures on mobile', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await seedSyntheticProfile(page, {theme:'light'});
  await page.goto('/#/playground/projects');
  const input = page.locator('.project-library-toolbar input[type=file]');
  await expect(input).toBeEnabled();
  for (const [name,buffer,error] of [
    ['bad.txt', Buffer.from('{}'), 'в формате JSON'],
    ['bad.json', Buffer.from('{'), 'неверный JSON'],
    ['big.json', Buffer.alloc(2000001), 'больше 2 МБ']
  ] as const) {
    await input.setInputFiles({name,buffer,mimeType:'application/json'});
    await expect(page.getByRole('alert').filter({hasText:error})).toBeVisible();
  }
  const project = {id:crypto.randomUUID(),name:'Mobile project',entry:'main.py',files:{'main.py':'print(42)'},folders:[],stdin:''};
  await input.setInputFiles({name:'ok.json',buffer:Buffer.from(JSON.stringify(project)),mimeType:'application/json'});
  await expect(page.locator('.project-heading h2')).toHaveText(project.name);
  await expect(page.getByText('Все изменения сохранены',{exact:true}).first()).toBeVisible();
  await page.reload();
  await expect(page.locator('.project-heading h2')).toHaveText(project.name);
});

test('program input survives language switches and reload', async ({page}) => {
  await seedSyntheticProfile(page);
  for (const [lang,expected,next] of [['javascript','','first'],['typescript','','second'],['javascript','first','third']]) {
    await page.goto('/#/playground/'+lang);
    await page.getByText('Ввод программы',{exact:true}).click();
    const field=page.getByLabel('Ввод программы',{exact:true});
    await expect(field).toHaveValue(expected);
    await field.fill(next);
    await expect(page.getByText('Сохраняем…',{exact:true})).toHaveCount(0);
  }
  await page.reload();
  await expect(page.getByLabel('Ввод программы',{exact:true})).toHaveValue('third');
});
