import {test,expect} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const script=path.resolve('server/accounts-backup.mjs');
test('backs up committed WAL data and preserves existing backups when validation fails',()=>{
 const dir=mkdtempSync(path.join(process.cwd(),'.backup-test-'));
 let db;
 try{
  const file=path.join(dir,'accounts.sqlite');db=new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY); CREATE TABLE progress(user_id TEXT REFERENCES users(id), data TEXT); INSERT INTO users VALUES(\'test-user\'); INSERT INTO progress VALUES(\'test-user\',\'test-progress\');');
  const run=()=>spawnSync(process.execPath,[script],{env:{...process.env,CODEPATH_ACCOUNTS_DB:file},encoding:'utf8'});
  let result=run();expect(result.status).toBe(0);
  const folder=path.join(dir,'backups'),old=readdirSync(folder).filter(x=>x.endsWith('.sqlite'));expect(old).toHaveLength(1);
  const copy=new DatabaseSync(path.join(folder,old[0]),{readOnly:true});expect(copy.prepare('SELECT data FROM progress').get().data).toBe('test-progress');copy.close();
  db.exec('PRAGMA foreign_keys=OFF; INSERT INTO progress VALUES(\'missing\',\'invalid\');');
  result=run();expect(result.status).not.toBe(0);expect(readdirSync(folder).filter(x=>x.endsWith('.sqlite'))).toEqual(old);
 }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
