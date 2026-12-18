import {test,expect} from '@playwright/test';
import {DatabaseSync} from 'node:sqlite';
import {AccountProjects} from '../server/account-projects.mjs';
import {seedSyntheticProfile} from './controls-helpers';
import {portableState} from '../src/accounts/portable-state.js';

const project=(id:string,name:string,value:string)=>({id,name,language:'javascript',entry:'main.js',
 files:{'main.js':'console.log('+JSON.stringify(value)+');'},folders:[],stdin:''});
const value=(revision:number,projects:ReturnType<typeof project>[])=>({version:1,revision,projects});
const progress={version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}};

test('keeps a newer local edit during reconnect without creating a false conflict copy',async({browser})=>{
 test.setTimeout(75000);
 const db=new DatabaseSync(':memory:'),context=await browser.newContext();
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE account_users(id TEXT PRIMARY KEY); INSERT INTO account_users VALUES('student');");
 const store=new AccountProjects(db);
 const original=project('active','Active','base'), independent=project('remote-only','Other project','remote-only');
 store.write('student',0,value(0,[original]));
 const page=await context.newPage();
 let offline=false,holdWrite=false,hasHeldWrite=false;
 let accepted!:()=>void,sendResponse!:()=>void;
 const uploadAccepted=new Promise<void>(resolve=>{accepted=resolve;});
 const gate=new Promise<void>(resolve=>{sendResponse=resolve;});
 function sources(){return store.read('student').library.projects.map(project=>project.files['main.js']);}
 try{
  const profile=await seedSyntheticProfile(page);
  await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'application/javascript',body:'window.google={accounts:{id:{initialize(){},renderButton(){},disableAutoSelect(){}}}};'}));
  await page.route('**/api/accounts/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path.endsWith('/config'))return route.fulfill({json:{configured:true,clientId:'123456789-test.apps.googleusercontent.com'}});
   if(path.endsWith('/me'))return route.fulfill({json:{user:{id:'student',username:'student',admin:false},csrf:'synthetic-csrf'}});
   if(path.endsWith('/progress'))return route.fulfill({json:{progress,state:portableState(profile),stateRevision:1}});
   if(!path.endsWith('/projects'))return route.fulfill({json:{ok:true}});
   if(offline)return route.abort('failed');
   const request=route.request().postDataJSON();
   const reply=request.action==='write'?store.write('student',request.baseRevision,request.library):store.read('student',request.revision);
   if(holdWrite&&!hasHeldWrite&&request.action==='write'&&!reply.conflict){
    hasHeldWrite=true;accepted();await gate;
   }
   return route.fulfill({json:{...reply,history:store.history('student')}});
  });
  await page.goto('/#/playground/projects',{waitUntil:'commit'});await page.reload({waitUntil:'commit'});
  await expect(page.getByRole('button',{name:'Active',exact:true})).toBeVisible();
  await expect(page.getByText('Проекты сохранены на сервере',{exact:true})).toBeVisible();
  async function edit(source:string){
   const editor=page.getByRole('textbox',{name:'Редактор javascript',exact:true});
   await editor.focus();await editor.press('ControlOrMeta+A');await page.keyboard.insertText(source);
   await expect(page.getByText('Все изменения сохранены',{exact:true})).toBeVisible();
  }
  offline=true;
  await edit('console.log("first-local");');
  expect(store.write('student',1,value(1,[original,independent])).conflict).toBe(false);
  holdWrite=true;offline=false;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await uploadAccepted;
  expect(sources()).toEqual(expect.arrayContaining(['console.log("first-local");','console.log("remote-only");']));
  await edit('console.log("newer-local");');
  sendResponse();
  await expect.poll(sources).toContain('console.log("newer-local");');
  expect(sources().sort()).toEqual(['console.log("newer-local");','console.log("remote-only");']);
  await expect(page.getByRole('button',{name:'Other project',exact:true})).toBeVisible();
  await expect(page.getByText('Проекты сохранены на сервере',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:/conflict copy/})).toHaveCount(0);
 }finally{sendResponse();await context.close();db.close();}
});
