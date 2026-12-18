import {test,expect,type BrowserContext,type Page} from '@playwright/test';
import {DatabaseSync} from 'node:sqlite';
import {AccountProjects} from '../server/account-projects.mjs';
import {seedSyntheticProfile} from './controls-helpers';
import {portableState} from '../src/accounts/portable-state.js';

test('two devices retain both conflicting sources, restore copies and isolate another account',async({browser})=>{
 test.setTimeout(90000);
 const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON; CREATE TABLE account_users(id TEXT PRIMARY KEY); INSERT INTO account_users VALUES('student'),('other');");
 const store=new AccountProjects(db),contexts:BrowserContext[]=[];
 const progress={version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}};
 // An emoji spans each of the old and the available UTF-16 truncation boundaries.
 const restoredPrefix='A'.repeat(54)+'🤖'+'b'.repeat(18);
 const projectName=restoredPrefix+'🚀tail', restoredName=restoredPrefix+' (v1)';
 async function device(){
   const context=await browser.newContext();contexts.push(context);const page=await context.newPage();
   const profile=await seedSyntheticProfile(page);let user='student',offline=false;
   await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'application/javascript',body:'window.google={accounts:{id:{initialize(){},renderButton(){},disableAutoSelect(){}}}};'}));
   await page.route('**/api/accounts/**',route=>{
     const path=new URL(route.request().url()).pathname,body=route.request().method()==='POST'?route.request().postDataJSON():{};
     if(path.endsWith('/config'))return route.fulfill({json:{configured:true,clientId:'123456789-test.apps.googleusercontent.com'}});
     if(path.endsWith('/me'))return route.fulfill({json:{user:{id:user,username:user,admin:false},csrf:'synthetic-csrf'}});
     if(path.endsWith('/progress'))return route.fulfill({json:{progress,state:portableState(profile),stateRevision:1}});
     if(path.endsWith('/projects')){
       if(offline)return route.abort('failed');
       if(route.request().headers()['x-codepath-account-id']!==user)return route.fulfill({status:401,json:{error:'Аккаунт изменился'}});
       const value=body.action==='write'?store.write(user,body.baseRevision,body.library):store.read(user,body.revision);
       return route.fulfill({json:{...value,history:store.history(user)}});
     }
     return route.fulfill({json:{ok:true}});
   });
   await page.goto('/#/playground/projects',{waitUntil:'commit'});await page.reload({waitUntil:'commit'});
   await expect(page.locator('.topbar .profile-identity')).toContainText(user);
   return {page,setOffline:(value:boolean)=>{offline=value;},switchUser:(value:string)=>{user=value;}};
 }
 async function edit(page:Page,source:string){
   const editor=page.getByRole('textbox',{name:'Редактор javascript',exact:true});await editor.focus();await editor.press('ControlOrMeta+A');await page.keyboard.insertText(source);
   await expect(page.getByText('Все изменения сохранены',{exact:true})).toBeVisible();
 }
 const sources=()=>store.read('student').library.projects.map((project:{files:Record<string,string>})=>Object.values(project.files).join('\n'));
 try{
   const a=await device();await a.page.getByRole('combobox',{name:'Язык проекта',exact:true}).click();await a.page.getByRole('option',{name:'JavaScript',exact:true}).click();
   await a.page.getByRole('textbox',{name:'Название нового проекта',exact:true}).fill(projectName);await a.page.getByRole('button',{name:'Создать проект',exact:true}).click();
   await expect.poll(()=>store.read('student').library.projects.length).toBe(1);
   const b=await device();await expect(b.page.getByRole('button',{name:projectName,exact:true})).toBeVisible();
   await expect(b.page.getByText('Проекты сохранены на сервере',{exact:true})).toBeVisible();
   b.setOffline(true);await edit(b.page,'console.log("from-b");');
   await edit(a.page,'console.log("from-a");');await expect.poll(sources).toContain('console.log("from-a");');
   b.setOffline(false);await b.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await expect.poll(()=>sources().length).toBe(2);
   expect(sources()).toEqual(expect.arrayContaining(['console.log("from-a");','console.log("from-b");']));
   await expect(b.page.getByText('Синхронизировано. Конфликтующие изменения сохранены отдельными копиями',{exact:true})).toBeVisible();
   await b.page.getByText('Версии проектов на сервере',{exact:true}).click();
   await b.page.getByRole('button',{name:'Восстановить копии версии 1',exact:true}).click();
   await expect.poll(()=>sources().length).toBe(3);
   expect(store.read('student').library.projects.find(project=>project.name.endsWith(' (v1)'))?.name).toBe(restoredName);
   await b.page.getByRole('button',{name:restoredName,exact:true}).click();
   const downloading=b.page.waitForEvent('download');
   await b.page.getByRole('button',{name:'Экспорт проекта',exact:true}).click();
   const stream=await (await downloading).createReadStream();
   if(!stream)throw new Error('A local project export should have a readable JSON stream');
   const chunks:Buffer[]=[];
   for await(const chunk of stream)chunks.push(Buffer.from(chunk));
   const exported=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   expect(exported.name).toBe(restoredName);
   expect(exported.files).toEqual(store.read('student',1).library.projects[0].files);
   await b.page.reload();await expect(b.page.getByRole('button',{name:projectName,exact:true})).toBeVisible();
   b.switchUser('other');await b.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await expect(b.page.locator('.topbar .profile-identity')).toContainText('other');
   await expect(b.page.getByRole('textbox',{name:'Редактор javascript',exact:true})).toHaveCount(0);
   expect(store.read('other').library.projects).toEqual([]);expect(sources()).toHaveLength(3);
 }finally{for(const context of contexts)await context.close();db.close();}
});
