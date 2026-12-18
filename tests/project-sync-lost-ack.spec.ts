import {test,expect} from '@playwright/test';
import {DatabaseSync} from 'node:sqlite';
import {AccountProjects} from '../server/account-projects.mjs';
import {portableState} from '../src/accounts/portable-state.js';
import {seedSyntheticProfile,readRecords} from './controls-helpers';
import type {ProjectLibrary} from '../src/learning/projects';

test('a lost sync acknowledgement at 20 projects recovers on reload without deleting, duplicating or rewriting a project', async ({page})=>{
  test.setTimeout(90000);
  const db=new DatabaseSync(':memory:');
  db.exec("CREATE TABLE account_users(id TEXT PRIMARY KEY); INSERT INTO account_users VALUES('student');");
  const store=new AccountProjects(db);
  const base={version:1,revision:0,projects:Array.from({length:19},(_,i)=>({id:'p-'+i,name:'Project '+i,language:'javascript',entry:'main.js',files:{'main.js':'// base '+i},folders:[],stdin:''}))};
  store.write('student',0,base);
  let offline=false,dropNext=false,lost=false,writes=0;
  try{
    const profile=await seedSyntheticProfile(page);
    await page.route('https://accounts.google.com/gsi/client',r=>r.fulfill({contentType:'application/javascript',body:'window.google={accounts:{id:{initialize(){},renderButton(){},disableAutoSelect(){}}}};'}));
    await page.route('**/api/accounts/**',async r=>{
      const path=new URL(r.request().url()).pathname.split('/').pop();
      if(path==='config')return r.fulfill({json:{configured:true,clientId:'123456789-test.apps.googleusercontent.com'}});
      if(path==='me')return r.fulfill({json:{user:{id:'student',username:'student',admin:false},csrf:'synthetic'}});
      if(path==='progress')return r.fulfill({json:{state:portableState(profile),stateRevision:1,progress:{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}}}});
      if(path!=='projects')return r.fulfill({json:{ok:true}});
      if(offline)return r.abort('failed');
      const q=r.request().postDataJSON();
      const reply=q.action==='write'?store.write('student',q.baseRevision,q.library):store.read('student',q.revision);
      if(q.action==='write'){writes++;if(dropNext&&!reply.conflict){dropNext=false;lost=true;offline=true;return r.abort('failed');}}
      return r.fulfill({json:{...reply,history:store.history('student')}});
    });
    await page.goto('/#/playground/projects',{waitUntil:'commit'});await page.reload({waitUntil:'commit'});
    await expect(page.getByText('Проекты сохранены на сервере',{exact:true})).toBeVisible();
    const projects=async()=>((await readRecords(page)).drafts['code-projects:v1'] as ProjectLibrary).projects;
    offline=true;
    const editor=page.getByRole('textbox',{name:'Редактор javascript',exact:true});
    await editor.focus();await editor.press('ControlOrMeta+A');await page.keyboard.insertText('// offline edit');
    await expect.poll(async()=>(await projects())[0].files['main.js']).toBe('// offline edit');
    const other=structuredClone(base);
    other.projects[0].files['main.js']='// edited elsewhere';
    expect(store.write('student',1,other).conflict).toBe(false);
    offline=false;dropNext=true;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await expect.poll(()=>lost).toBe(true);
    const accepted=store.read('student');
    expect(accepted.library.projects).toHaveLength(20);
    const acceptedWrites=writes;
    offline=false;await page.reload({waitUntil:'commit'});
    await expect(page.getByRole('button',{name:'Project 0 (conflict copy)',exact:true})).toBeVisible({timeout:8000});
    const current=await projects();
    expect(current).toHaveLength(20);
    expect(current.find(x=>x.id==='p-0')?.files['main.js']).toBe('// edited elsewhere');
    expect(current.find(x=>x.name==='Project 0 (conflict copy)')?.files['main.js']).toBe('// offline edit');
    expect(current.map(x=>x.id)).toEqual(accepted.library.projects.map(x=>x.id));
    expect(writes).toBe(acceptedWrites);
  }finally{db.close();}
});
