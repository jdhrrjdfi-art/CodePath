import { expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { AccountProjects } from './account-projects.mjs';
import { mergeProjectLibraries } from '../src/content/project-sync.mjs';
const project=(code='print(2)')=>({id:'project-one',name:'Example',entry:'main.py',files:{'main.py':code},folders:[],stdin:''});
const library=(projects=[])=>({version:1,revision:0,projects});
it('uses owner-bound atomic revisions and preserves historical source versions',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    db.exec("PRAGMA foreign_keys=ON; CREATE TABLE account_users(id TEXT PRIMARY KEY); INSERT INTO account_users VALUES('alice'),('bob');");
    const store=new AccountProjects(db,()=>123);
    expect(store.read('alice').revision).toBe(0);
    expect(store.write('alice',0,library([project()])).revision).toBe(1);
    const conflict=store.write('alice',0,library([project('print(3)')]));
    expect(conflict.conflict).toBe(true);expect(conflict.library.projects[0].files['main.py']).toBe('print(2)');
    expect(store.read('bob').library.projects).toEqual([]);
    expect(()=>store.read('bob',1)).toThrow('not found');
    for(let revision=1;revision<7;revision++)store.write('alice',revision,library([project('print('+revision+')')]));
    expect(store.history('alice').map(x=>x.revision)).toEqual([7,6,5,4,3]);
    expect(store.read('alice',3).library.projects[0].files['main.py']).toBe('print(2)');
    expect(()=>store.write('alice',7,library([{...project(),entry:'../outside.py'}]))).toThrow();
    expect(store.read('alice').revision).toBe(7);
  }finally{db.close();}
});
it('merges disjoint device edits and retains both versions of a conflicting project',()=>{
  const base=library([project()]);
  const result=mergeProjectLibraries(base,library([project('print(3)')]),library([project('print(4)')]),()=> 'conflict-copy');
  expect(result.conflicts).toBe(1);
  expect(result.library.projects.map(p=>p.files['main.py'])).toEqual(['print(4)','print(3)']);
  expect(new Set(result.library.projects.map(p=>p.id)).size).toBe(2);
  expect(mergeProjectLibraries(base,library([]),base,()=> 'unused').library.projects).toEqual([]);
  expect(mergeProjectLibraries(base,base,library([]),()=> 'unused').library.projects).toEqual([]);
  expect(mergeProjectLibraries(base,library([]),library([project('print(5)')]),()=> 'unused').library.projects[0].files['main.py']).toBe('print(5)');
});
