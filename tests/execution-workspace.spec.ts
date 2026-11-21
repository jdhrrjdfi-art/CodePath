import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
import {executionLanguages} from '../src/content/execution-contract.mjs';
test('a JavaScript project exposes real debugger controls and cancels its session on code edits',async({page})=>{
 const id='00000000-0000-4000-8000-000000000001',receipt=id+id;
 let deleted=0,version=1;
 const paused=()=>({id,state:'paused',version,frames:[{file:'main.js',line:2,name:'main',variables:[{name:'x',type:'number',value:'3'}]}],stdout:'',stderr:''});
 await page.route('**/api/tutor/executions',route=>route.fulfill({json:{session:'controlled-session',languages:executionLanguages.map(item=>({...item,available:true,debugger:['python','javascript'].includes(item.id)}))}}));
 await page.route('**/api/tutor/debuggers**',async route=>{
   const request=route.request();
   if(request.method()==='DELETE'){deleted++;return route.fulfill({json:{...paused(),state:'terminated'}});}
   if(request.method()==='POST'&&!request.url().endsWith(id)){expect(request.postDataJSON().project.language).toBe('javascript');return route.fulfill({json:{...paused(),receipt}});}
   if(request.method()==='POST'){expect(request.postDataJSON().command).toBe('next');version++;}
   return route.fulfill({json:paused()});
 });
 await seedSyntheticProfile(page);await page.goto('/#/playground/projects');
 await page.getByRole('combobox',{name:'Язык проекта',exact:true}).click();await page.getByRole('option',{name:'JavaScript',exact:true}).click();
 await page.getByRole('button',{name:'Создать проект',exact:true}).click();
 await page.getByText('Живой отладчик · javascript',{exact:true}).click();
 await page.getByRole('button',{name:'Начать отладку',exact:true}).click();
 await expect(page.getByRole('cell',{name:'3',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Запустить проект',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Шаг с обходом',exact:true}).click();
 await expect.poll(()=>version).toBe(2);
 const editor=page.getByRole('textbox',{name:'Редактор javascript',exact:true});await editor.focus();await page.keyboard.insertText('// edit\n');
 await expect.poll(()=>deleted).toBeGreaterThan(0);
 await expect(page.getByRole('button',{name:'Начать отладку',exact:true})).toBeEnabled();
});
