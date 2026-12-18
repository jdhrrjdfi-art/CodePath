import { DatabaseSync, backup } from 'node:sqlite';
import { chmodSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, renameSync, unlinkSync } from 'node:fs';
import path from 'node:path';

const file=process.env.CODEPATH_ACCOUNTS_DB;
if(!file||!path.isAbsolute(file))throw new Error('An absolute account database path is required');
const directory=path.join(path.dirname(file),'backups');
mkdirSync(directory,{recursive:true,mode:0o700});
const name='accounts-'+new Date().toISOString().replace(/[:.]/g,'-')+'.sqlite';
const destination=path.join(directory,name),pending=destination+'.partial';
const database=new DatabaseSync(file,{readOnly:true});
try {
  // Claim this timestamp before checking its final name. Another run cannot
  // publish the same name while we own the pending file.
  closeSync(openSync(pending,'wx',0o600));
  try {
    if(existsSync(destination))throw new Error('Account backup already exists for this timestamp');
    await backup(database,pending);
    chmodSync(pending,0o600);
    const copy=new DatabaseSync(pending,{readOnly:true});
    try {
      const result=copy.prepare('PRAGMA integrity_check').all();
      if(result.length!==1||Object.values(result[0])[0]!=='ok')throw new Error('Account backup integrity check failed');
      if(copy.prepare('PRAGMA foreign_key_check').all().length)throw new Error('Account backup foreign key check failed');
    } finally {copy.close();}
    renameSync(pending,destination);
  } catch(error) {
    try {unlinkSync(pending);} catch {}
    throw error;
  }
} finally {database.close();}
// Interrupted writes, legacy zero-byte placeholders and nonfiles do not
// count toward the seven restore points.
const entries=readdirSync(directory).filter(entry=>{
  if(!/^accounts-\d{4}-\d{2}-\d{2}T[\d-]+Z\.sqlite$/.test(entry))return false;
  const stat=lstatSync(path.join(directory,entry),{throwIfNoEntry:false});
  return stat?.isFile() && stat.size>0;
}).sort().reverse();
for(const entry of entries.slice(7)){
  const target=path.resolve(directory,entry);
  if(path.dirname(target)!==path.resolve(directory))throw new Error('Invalid backup path');
  try {unlinkSync(target);} catch(error) {if(error.code!=='ENOENT')throw error;}
}
console.log('Account database backup completed');
