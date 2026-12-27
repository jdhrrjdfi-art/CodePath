import { test, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

test('missed backups cannot evict real account restore points on the next successful run', () => {
  const dir=mkdtempSync(path.join(tmpdir(),'codepath-backup-rotation-'));
  const backups=path.join(dir,'backups'), file=path.join(dir,'accounts.sqlite');
  const makeDb=(target,marker)=>{
    const db=new DatabaseSync(target);
    try { db.exec('CREATE TABLE sample(marker TEXT)'); db.prepare('INSERT INTO sample VALUES (?)').run(marker); }
    finally { db.close(); }
  };
  const run=()=>spawnSync(process.execPath,[path.resolve('server/accounts-backup.mjs')],{env:{...process.env,CODEPATH_ACCOUNTS_DB:file},encoding:'utf8'});
  try {
    mkdirSync(backups);
    const old=Array.from({length:7},(_,i)=>'accounts-2001-01-0'+(i+1)+'T00-00-00-000Z.sqlite');
    for(const name of old) makeDb(path.join(backups,name),name);
    for(let i=0;i<2;i++) expect(run().status).not.toBe(0);
    const afterFailures=readdirSync(backups).sort();
    // Old versions could already have left empty .sqlite files in the archive.
    const legacy='accounts-2002-01-01T00-00-00-000Z.sqlite';
    const interrupted=legacy+'.partial';
    writeFileSync(path.join(backups,legacy),'');
    writeFileSync(path.join(backups,interrupted),'not a restore point');
    makeDb(file,'current');
    const done=run();expect(done.status,done.stderr).toBe(0);
    const afterSuccess=readdirSync(backups).filter(name=>name!==legacy && name!==interrupted).sort();
    expect(afterSuccess.slice(0,6)).toEqual(old.slice(1));
    expect(afterSuccess).toHaveLength(7);
    expect(afterFailures).toEqual(old);
    const db=new DatabaseSync(path.join(backups,afterSuccess[6]),{readOnly:true});
    try { expect(db.prepare('SELECT marker FROM sample').get().marker).toBe('current'); }
    finally { db.close(); }
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
