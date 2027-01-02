import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';

for(const language of ['javascript','typescript']){
  test(language+' runs locally with stdin and no access to application data',async({page})=>{
    await seedSyntheticProfile(page);
    await page.route('**/api/tutor/executions',route=>route.fulfill({status:404}));
    await page.evaluate(async language=>{
      const {saveSourceDraft}=await import('/src/storage/database.ts');
      const type=language==='typescript'?': number':'';
      await saveSourceDraft(language,'playground','const n'+type+'=Number(stdin);console.log(n*3,typeof document,typeof localStorage);');
      await saveSourceDraft(language,'playground-stdin','14');
    },language);
    await page.goto('/#/playground/'+language);
    await page.getByRole('button',{name:'Запустить',exact:true}).click();
    await expect(page.getByRole('log',{name:'Вывод программы',exact:true})).toContainText('42 undefined undefined');
  });
}
test('browser runner blocks fetch, limits output and terminates loops',async({page})=>{
  await seedSyntheticProfile(page);
  const statuses=await page.evaluate(async()=>{
    const {runBrowserScript}=await import('/src/runtime/browser-script.ts');
    const run=(source:string)=>runBrowserScript(source,'',new AbortController().signal).then(result=>result.status);
    return Promise.all([run('await fetch("https://example.invalid/")'),run('console.log("a".repeat(33000))'),run('while(true){}')]);
  });
  expect(statuses).toEqual(['error','output-limit','timeout']);
});

test('imported TypeScript project runs with its saved stdin after reload',async({page})=>{
  await seedSyntheticProfile(page);
  await page.route('**/api/tutor/executions',route=>route.fulfill({status:404}));
  await page.goto('/#/playground/projects');
  const input=page.locator('.project-library-toolbar input[type=file]');
  await expect(input).toBeEnabled();
  const project={id:crypto.randomUUID(),name:'Typed project',language:'typescript',entry:'main.ts',files:{'main.ts':'const n:number=Number(stdin);console.log(n*2)'},folders:[],stdin:'21'};
  await input.setInputFiles({name:'typed.json',buffer:Buffer.from(JSON.stringify(project)),mimeType:'application/json'});
  await expect(page.locator('.project-heading h2')).toHaveText(project.name);
  await expect(page.getByText('Все изменения сохранены',{exact:true}).first()).toBeVisible();
  await page.reload();
  await page.getByRole('button',{name:'Запустить проект'}).click();
  await expect(page.locator('.project-output pre')).toContainText('42');
});
