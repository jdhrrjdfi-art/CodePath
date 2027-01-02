import { test, expect } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { executionLanguages } from '../src/content/execution-contract.mjs';

test('cancelled JSON import cannot overwrite a second import, even after its old read completes', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.goto('/#/playground/projects');
  const file = page.locator('.project-library-toolbar input[type=file]');
  await expect(file).toBeEnabled();
  await page.evaluate(() => {
    const original = FileReader.prototype.readAsText;
    const delayed: Array<() => void> = [];
    Object.assign(window,{delayedImportCount:()=>delayed.length,releaseImport:(index:number)=>delayed[index]()});
    FileReader.prototype.readAsText = function(blob, encoding) {
      if (blob instanceof File && /delayed/.test(blob.name)) {
        const receive = this.onload;
        this.onload = event => { delayed.push(() => receive?.call(this,event)); };
      }
      return original.call(this,blob,encoding);
    };
  });
  const load = (name:string) => file.setInputFiles({ name:name+'.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify({id:'seed',name,entry:'main.py',files:{'main.py':'print(42)'},folders:[],stdin:''})) });
  await load('delayed-old');
  const progress=page.getByRole('progressbar');
  await expect(progress).toHaveCount(1);
  // The browser has finished reading, but the app has not consumed its onload yet.
  await expect.poll(()=>page.evaluate(()=>(window as any).delayedImportCount())).toBe(1);
  await page.getByRole('button',{name:'Отмена',exact:true}).click();
  await expect(progress).toHaveCount(0);
  await expect(file).toBeEnabled();
  await load('delayed-kept');
  await expect(progress).toHaveCount(1);
  await expect.poll(()=>page.evaluate(()=>(window as any).delayedImportCount())).toBe(2);
  await page.evaluate(()=>(window as any).releaseImport(0));
  await expect(progress).toHaveCount(1);
  await expect(page.getByRole('heading',{name:'delayed-old'})).toHaveCount(0);
  await page.evaluate(()=>(window as any).releaseImport(1));
  await expect(page.locator('.project-heading h2')).toHaveText('delayed-kept');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText('Все изменения сохранены',{exact:true}).first()).toBeVisible();
  await page.reload();
  await expect(page.locator('.project-list button')).toHaveText(['delayed-kept']);
});

test('the execution Stop is not offered for a debugger session; debugger Stop actually releases it', async ({page})=>{
  const id='00000000-0000-4000-8000-000000000001', paused={id,state:'paused',version:1,frames:[],stdout:'',stderr:''};
  let released=false;
  await page.route('**/api/tutor/executions',route=>route.fulfill({json:{session:'controlled-session',languages:executionLanguages.map(item=>({...item,available:true,debugger:item.id==='python'}))}}));
  await page.route('**/api/tutor/debuggers**',route=>{
    if(route.request().method()==='DELETE')released=true;
    return route.fulfill({json:{...paused,receipt:id+id}});
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/playground/projects');
  await page.getByRole('button',{name:'Создать проект',exact:true}).click();
  await page.locator('.live-debugger summary').click();
  await page.getByRole('button',{name:'Начать отладку',exact:true}).click();
  await expect(page.getByRole('button',{name:'Завершить отладку',exact:true})).toBeEnabled();
  await expect(page.getByRole('button',{name:'Остановить',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Запустить проект',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Завершить отладку',exact:true}).click();
  await expect.poll(()=>released).toBe(true);
  await expect(page.getByRole('button',{name:'Запустить проект',exact:true})).toBeEnabled();
});

test('file actions cannot become whole-project deletion; the dialog shows the bound target', async ({page})=>{
  await seedSyntheticProfile(page);
  await page.goto('/#/playground/projects');
  await page.getByRole('button',{name:'Создать проект',exact:true}).click();
  const title=page.locator('.project-heading h2');
  await expect(title).toBeVisible();
  const name=await title.innerText();
  const path=page.getByLabel('Путь файла или папки',{exact:true});
  const removePath=page.getByRole('button',{name:'Удалить путь',exact:true});
  await path.fill('@project');
  await expect(removePath).toBeDisabled();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await path.fill('unused.py');
  await expect(removePath).toBeDisabled();
  await path.fill('utils/greeting.py');
  await removePath.click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByRole('heading')).toHaveText(/Удалить путь/);
  await expect(dialog.getByText('utils/greeting.py',{exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Отмена',exact:true}).click();
  await page.getByRole('button',{name:'Удалить проект',exact:true}).click();
  await expect(dialog.getByRole('heading')).toHaveText(/Удалить проект/);
  await expect(dialog.getByText(name,{exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Отмена',exact:true}).click();
  await expect(title).toHaveText(name);
});
