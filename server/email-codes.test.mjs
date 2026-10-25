import {describe,it,expect,afterEach} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {EmailCodes,normalizedEmail} from './email-codes.mjs';
const databases=[];
afterEach(()=>{for(const database of databases.splice(0))database.close();});
function fixture(){
  const db=new DatabaseSync(':memory:');databases.push(db);
  let at=Date.parse('2026-10-24T12:00:00Z');
  const deliveries=[];
  const codes=new EmailCodes({db,now:()=>at,sender:{async sendCode(value){deliveries.push(value);}}});
  return {db,codes,deliveries,advance:milliseconds=>{at+=milliseconds;}};
}
describe('email one-time codes',()=>{
  it('sends a code without returning or storing it in plaintext, then consumes it once',async()=>{
    const app=fixture(),challenge=await app.codes.start('Person@Example.com');
    expect(Object.keys(challenge).sort()).toEqual(['csrf','token']);expect(app.deliveries[0].to).toBe('person@example.com');
    const code=app.deliveries[0].code;expect(code).toMatch(/^\d{6}$/);
    const row=app.db.prepare('SELECT * FROM account_email_codes').get();expect(row.code_digest).not.toBe(code);expect(row.code).toBeUndefined();
    expect(app.codes.verify({...challenge,code})).toMatch(/^email:[a-f0-9]{64}$/);
    expect(()=>app.codes.verify({...challenge,code})).toThrow('Код устарел');
  });
  it('binds the code to its browser challenge and limits guesses',async()=>{
    const app=fixture(),challenge=await app.codes.start('person@example.com'),code=app.deliveries[0].code;
    expect(()=>app.codes.verify({...challenge,csrf:'different',code})).toThrow('Код устарел');
    const wrong=code==='000000'?'111111':'000000';
    for(let count=0;count<5;count++)expect(()=>app.codes.verify({...challenge,code:wrong})).toThrow();
    expect(()=>app.codes.verify({...challenge,code})).toThrow('Код устарел');
  });
  it('expires codes and replaces older codes when resending',async()=>{
    const app=fixture(),old=await app.codes.start('person@example.com');
    await expect(app.codes.start('person@example.com')).rejects.toThrow('Слишком много кодов');
    app.advance(61000);
    const next=await app.codes.start('PERSON@example.com');
    expect(()=>app.codes.verify({...old,code:app.deliveries[0].code})).toThrow('Код устарел');
    app.advance(600001);
    expect(()=>app.codes.verify({...next,code:app.deliveries[1].code})).toThrow('Код устарел');
  });
  it('fails closed when SMTP is missing or delivery fails',async()=>{
    const db=new DatabaseSync(':memory:');databases.push(db);
    await expect(new EmailCodes({db,sender:null}).start('person@example.com')).rejects.toThrow('ещё не настроена');
    const broken=new EmailCodes({db,sender:{async sendCode(){throw new Error('synthetic failure');}}});
    await expect(broken.start('person@example.com')).rejects.toThrow('Не удалось отправить код');
    expect(db.prepare('SELECT count(*) AS n FROM account_email_codes').get().n).toBe(0);
  });
  it('normalizes addresses and rejects injected headers',()=>{
    expect(normalizedEmail('Me+tag@Example.com')).toBe('me+tag@example.com');
    for(const value of ['x@example.com\r\nBcc: other@example.com','a@localhost','bad@@example.com','.bad@example.com'])expect(()=>normalizedEmail(value)).toThrow();
  });
});
