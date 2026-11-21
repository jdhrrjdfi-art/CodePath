import { DatabaseSync, backup } from 'node:sqlite';
import { chmodSync, closeSync, lstatSync, mkdirSync, openSync, readdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';

const file=process.env.CODEPATH_ACCOUNTS_DB;
if(!file||!path.isAbsolute(file))throw new Error('An absolute account database path is required');
const directory=path.join(path.dirname(file),'backups');
mkdirSync(directory,{recursive:true,mode:0o700});
const name='accounts-'+new Date().toISOString().replace(/[:.]/g,'-')+'.sqlite';
const destination=path.join(directory,name);
closeSync(openSync(destination,'wx',0o600));
const database=new DatabaseSync(file,{readOnly:true});
try{await backup(database,destination);chmodSync(destination,0o600);}finally{database.close();}
// Retention applies only to this service's own regular backup files.
const entries=readdirSync(directory).filter(entry=>/^accounts-\d{4}-\d{2}-\d{2}T[\d-]+Z\.sqlite$/.test(entry)).sort().reverse();
for(const entry of entries.slice(7)){
  const target=path.resolve(directory,entry);
  if(path.dirname(target)!==path.resolve(directory))throw new Error('Invalid backup path');
  if(lstatSync(target).isFile())unlinkSync(target);
}
console.log('Account database backup completed');
