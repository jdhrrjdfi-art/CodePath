import {it,expect} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import worker from '../workers/pages-entry.mjs';

it('detects simultaneous preference writes and preserves the winning account colour',async()=>{
  const sql=new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../workers/migrations/0001_accounts.sql',import.meta.url),'utf8'));
  const DB={prepare(query){let values=[];return {bind(...args){values=args;return this},
    async run(){return sql.prepare(query).run(...values)},
    async first(){return sql.prepare(query).get(...values)??null}}}};
  const token='a'.repeat(43),csrf='b'.repeat(43),now=Date.now();
  sql.prepare('INSERT INTO account_users(id,google_subject,username,created_at,last_seen) VALUES(?,?,?,?,?)').run('one','email:fixture','Alice',now,now);
  sql.prepare('INSERT INTO account_sessions VALUES(?,?,?,?)').run(createHash('sha256').update(token).digest('base64url'),'one',csrf,now+600000);
  const send=(colour,baseStateRevision)=>worker.fetch(new Request('https://cpdth.pages.dev/api/accounts/progress',{
    method:'POST',headers:{'Content-Type':'application/json',Origin:'https://cpdth.pages.dev',Cookie:'cp_session='+token,
      'X-CodePath-CSRF':csrf,'X-CodePath-Account-Id':'one'},
    body:JSON.stringify({action:'merge',progress:{version:1,completed:{[colour.slice(1)]:new Date(now).toISOString()},attempts:[]},baseStateRevision,
      state:{settings:{theme:'light',fontSize:18,wordWrap:true,appearance:{customAccent:colour}}}})
  }),{DB});
  for(const revision of [0,1]){
    const replies=await Promise.all((revision?['#111aaa','#22bb44']:['#123abc','#23ab49']).map(c=>send(c,revision)));
    expect(replies.map(r=>r.status)).toEqual([200,200]);
    const bodies=await Promise.all(replies.map(r=>r.json()));
    expect(bodies.filter(b=>b.conflict)).toHaveLength(1);
    const winner=bodies.find(b=>!b.conflict);
    const row=sql.prepare('SELECT * FROM account_preferences').get();
    expect(row.revision).toBe(revision+1);
    const progress=JSON.parse(sql.prepare('SELECT data FROM account_progress').get().data);
    expect(Object.keys(progress.completed)).toHaveLength(2*(revision+1));
    expect(JSON.parse(row.data).settings.appearance.customAccent).toBe(winner.state.settings.appearance.customAccent);
  }
  sql.close();
});
