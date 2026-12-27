import { test, expect } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test('a pending file rename in one project cannot rename the matching file in another', async ({page}) => {
  await seedSyntheticProfile(page);
  await page.goto('/#/playground/projects');
  const name = page.getByLabel('Название нового проекта', {exact:true});
  const create = page.getByRole('button', {name:'Создать проект', exact:true});
  const picker = page.locator('.project-list');
  for (const title of ['First project', 'Second project']) {
    await name.fill(title);
    await create.click();
    await expect(page.locator('.project-heading h2')).toHaveText(title);
  }
  await picker.getByRole('button', {name:'First project'}).click();
  const list = page.locator('.project-files ul');
  const path = page.getByLabel('Путь файла или папки', {exact:true});
  const dest = page.getByLabel('Новый путь', {exact:true});
  const rename = page.getByRole('button', {name:'Переименовать / переместить', exact:true});
  const remove = page.getByRole('button', {name:'Удалить путь', exact:true});
  await list.getByRole('button', {name:'utils/greeting.py', exact:true}).click();
  await dest.fill('utils/renamed.py');
  await expect(rename).toBeEnabled();
  await picker.getByRole('button', {name:'Second project'}).click();
  await expect(page.locator('.project-heading h2')).toHaveText('Second project');
  if (await rename.isEnabled()) await rename.click();
  await expect(list.getByRole('button', {name:'utils/greeting.py', exact:true})).toHaveCount(1, {timeout:3000});
  await expect(list.getByRole('button', {name:'utils/renamed.py', exact:true})).toHaveCount(0);
  await expect(path).toHaveValue('');
  await expect(dest).toHaveValue('');
  await expect(remove).toBeDisabled();
  await expect(rename).toBeDisabled();
  await list.getByRole('button', {name:'utils/greeting.py', exact:true}).click();
  await dest.fill('utils/second.py');
  await rename.click();
  await expect(list.getByRole('button', {name:'utils/second.py', exact:true})).toBeVisible();
  await picker.getByRole('button', {name:'First project'}).click();
  await expect(list.getByRole('button', {name:'utils/greeting.py', exact:true})).toBeVisible();
});
