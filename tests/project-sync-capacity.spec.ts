import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { AccountProjects } from '../server/account-projects.mjs';
import { portableState } from '../src/accounts/portable-state.js';
import { seedSyntheticProfile, readRecords } from './controls-helpers';
import type { ProjectLibrary } from '../src/learning/projects';

test('a full library keeps both edits and retries after an explicitly exported project is removed', async ({page}) => {
  test.setTimeout(100000);
  const db = new DatabaseSync(':memory:');
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE account_users(id TEXT PRIMARY KEY); INSERT INTO account_users VALUES('student');");
  const store = new AccountProjects(db);
  const projects = Array.from({length:20}, (_,i) => ({
    id:'project-'+i, name:'Project '+i, language:'javascript', entry:'main.js',
    files:{'main.js':'console.log('+i+')'}, folders:[], stdin:''
  }));
  const base = {version:1,revision:0,projects};
  store.write('student',0,base);
  let offline = false, writes = 0;
  try {
    const profile = await seedSyntheticProfile(page);
    await page.route('https://accounts.google.com/gsi/client', r => r.fulfill({contentType:'application/javascript',body:'window.google={accounts:{id:{initialize(){},renderButton(){},disableAutoSelect(){}}}};'}));
    await page.route('**/api/accounts/**', async r => {
      const path = new URL(r.request().url()).pathname.split('/').pop();
      if (path === 'config') return r.fulfill({json:{configured:true,clientId:'123456789-test.apps.googleusercontent.com'}});
      if (path === 'me') return r.fulfill({json:{user:{id:'student',username:'student',admin:false},csrf:'synthetic-csrf'}});
      if (path === 'progress') return r.fulfill({json:{state:portableState(profile),stateRevision:1,progress:{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}}}});
      if (path !== 'projects') return r.fulfill({json:{ok:true}});
      if (offline) return r.abort('failed');
      const q = r.request().postDataJSON();
      if (q.action === 'write') writes++;
      const reply = q.action === 'write' ? store.write('student',q.baseRevision,q.library) : store.read('student',q.revision);
      return r.fulfill({json:{...reply,history:store.history('student')}});
    });
    await page.goto('/#/playground/projects',{waitUntil:'commit'});
    await page.reload({waitUntil:'commit'});
    await expect(page.getByText('Проекты сохранены на сервере',{exact:true})).toBeVisible();
    offline = true;
    const editor = page.getByRole('textbox',{name:'Редактор javascript',exact:true});
    await editor.focus(); await editor.press('ControlOrMeta+A'); await page.keyboard.insertText('console.log("local")');
    const records = async () => (await readRecords(page)).drafts;
    const local = async () => (await records())['code-projects:v1'] as ProjectLibrary;
    await expect.poll(async () => (await local()).projects[0].files['main.js']).toBe('console.log("local")');
    const beforeWrites = writes;
    const remote = structuredClone(base); remote.projects[0].files['main.js'] = 'console.log("remote")';
    expect(store.write('student',1,remote).conflict).toBe(false);
    offline = false;
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.getByRole('status').filter({hasText:'Не хватает мест: 1'})).toBeVisible();
    expect(writes).toBe(beforeWrites);
    expect((await local()).projects[0].files['main.js']).toBe('console.log("local")');
    expect(store.read('student').library.projects[0].files['main.js']).toBe('console.log("remote")');
    expect(((await records())['code-project-sync:v1'] as {remoteRevision:number}).remoteRevision).toBe(1);

    // A user chooses an unrelated project and verifies the exported backup before removing it.
    await page.getByRole('button',{name:'Project 19',exact:true}).click();
    const downloaded = page.waitForEvent('download');
    await page.getByRole('button',{name:'Экспорт проекта',exact:true}).click();
    const stream = await (await downloaded).createReadStream();
    if (!stream) throw Error('Missing export');
    const chunks = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    expect(JSON.parse(Buffer.concat(chunks).toString('utf8'))).toMatchObject(projects[19]);
    await page.getByRole('button',{name:'Удалить проект',exact:true}).click();
    await page.getByRole('button',{name:'Подтвердить удаление',exact:true}).click();
    await expect(page.getByRole('button',{name:'Project 0 (conflict copy)',exact:true})).toBeVisible();
    const saved = store.read('student').library.projects;
    expect(saved).toHaveLength(20);
    expect(saved.find(p=>p.id==='project-0')?.files['main.js']).toBe('console.log("remote")');
    expect(saved.find(p=>p.name==='Project 0 (conflict copy)')?.files['main.js']).toBe('console.log("local")');
    expect(saved.some(p=>p.id==='project-19')).toBe(false);
    expect(writes).toBe(beforeWrites+1);
    expect((await local()).projects).toEqual(saved);
  } finally { db.close(); }
});
