import { checkedProjectLibrary } from '../src/content/project-sync.mjs';
export class AccountProjects{
  constructor(db,now=Date.now){this.db=db;this.now=now;db.exec(`
    CREATE TABLE IF NOT EXISTS account_projects(user_id TEXT PRIMARY KEY REFERENCES account_users(id) ON DELETE CASCADE,revision INTEGER NOT NULL,data TEXT NOT NULL,updated_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS account_project_versions(user_id TEXT NOT NULL REFERENCES account_users(id) ON DELETE CASCADE,revision INTEGER NOT NULL,data TEXT NOT NULL,updated_at INTEGER NOT NULL,PRIMARY KEY(user_id,revision));
  `);}
  read(owner,revision){
    if(revision!==undefined&&(!Number.isSafeInteger(revision)||revision<1))throw new Error('Invalid project version');
    const row=revision===undefined?this.db.prepare('SELECT * FROM account_projects WHERE user_id=?').get(owner):this.db.prepare('SELECT * FROM account_project_versions WHERE user_id=? AND revision=?').get(owner,revision);
    if(revision!==undefined&&!row)throw new Error('Project version not found');
    return {revision:row?.revision??0,library:row?checkedProjectLibrary(JSON.parse(row.data)):{version:1,revision:0,projects:[]}};
  }
  history(owner){return this.db.prepare('SELECT revision,updated_at AS updatedAt FROM account_project_versions WHERE user_id=? ORDER BY revision DESC').all(owner);}
  write(owner,baseRevision,value){
    if(!Number.isSafeInteger(baseRevision)||baseRevision<0)throw new Error('Invalid project revision');
    const library=checkedProjectLibrary(value),data=JSON.stringify(library);
    if(Buffer.byteLength(data)>8000000)throw new Error('Project upload limit exceeded');
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const current=this.read(owner);
      if(current.revision!==baseRevision){this.db.exec('ROLLBACK');return {...current,conflict:true};}
      const revision=baseRevision+1,time=this.now();
      this.db.prepare('INSERT INTO account_projects VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,data=excluded.data,updated_at=excluded.updated_at').run(owner,revision,data,time);
      this.db.prepare('INSERT INTO account_project_versions VALUES(?,?,?,?)').run(owner,revision,data,time);
      this.db.prepare('DELETE FROM account_project_versions WHERE user_id=? AND revision NOT IN (SELECT revision FROM account_project_versions WHERE user_id=? ORDER BY revision DESC LIMIT 5)').run(owner,owner);
      this.db.exec('COMMIT');return {revision,library,conflict:false};
    }catch(error){try{this.db.exec('ROLLBACK');}catch{}throw error;}
  }
}
