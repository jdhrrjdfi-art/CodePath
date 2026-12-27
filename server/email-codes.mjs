import {createHash,createHmac,randomBytes,randomInt,timingSafeEqual} from 'node:crypto';
import {domainToASCII} from 'node:url';

const hash=value=>createHash('sha256').update(value).digest('hex');
const random=()=>randomBytes(32).toString('base64url');
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
export function normalizedEmail(value){
  if(typeof value!=='string'||value.length>254||/[\s\x00-\x1f\x7f]/.test(value))fail(400,'Проверь адрес почты');
  const parts=value.split('@');
  if(parts.length!==2||!parts[0]||parts[0].length>64||! /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(parts[0])||parts[0].startsWith('.')||parts[0].endsWith('.')||parts[0].includes('..'))fail(400,'Проверь адрес почты');
  const domain=domainToASCII(parts[1]).toLowerCase();
  if(!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(domain))fail(400,'Проверь адрес почты');
  return parts[0].toLowerCase()+'@'+domain;
}
export class EmailCodes{
  constructor({db,sender,now=()=>Date.now()}){
    this.db=db;this.sender=sender;this.now=now;this.secret=randomBytes(32);
    db.exec(`CREATE TABLE IF NOT EXISTS account_email_codes(digest TEXT PRIMARY KEY,email_digest TEXT NOT NULL,code_digest TEXT NOT NULL,csrf TEXT NOT NULL,expires INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,delivered INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS account_email_limits(subject TEXT PRIMARY KEY,next_send INTEGER NOT NULL,window_start INTEGER NOT NULL,window_count INTEGER NOT NULL,day_start INTEGER NOT NULL,day_count INTEGER NOT NULL);`);
    // The HMAC key is process-local: pending codes are revoked on a service restart.
    db.exec('DELETE FROM account_email_codes');
  }
  reserve(subject,minuteLimit,dayLimit){
    const at=this.now();
    const row=this.db.prepare('SELECT * FROM account_email_limits WHERE subject=?').get(subject);
    const minuteStart=row&&at-row.window_start<900000?row.window_start:at;
    const minuteCount=row&&at-row.window_start<900000?row.window_count:0;
    const dayStart=row&&at-row.day_start<86400000?row.day_start:at;
    const dayCount=row&&at-row.day_start<86400000?row.day_count:0;
    if((row&&at<row.next_send)||minuteCount>=minuteLimit||dayCount>=dayLimit)fail(429,'Слишком много кодов - подожди и попробуй позже');
    this.db.prepare('INSERT INTO account_email_limits VALUES(?,?,?,?,?,?) ON CONFLICT(subject) DO UPDATE SET next_send=excluded.next_send,window_start=excluded.window_start,window_count=excluded.window_count,day_start=excluded.day_start,day_count=excluded.day_count').run(subject,at+(subject==='global'?0:60000),minuteStart,minuteCount+1,dayStart,dayCount+1);
  }
  codeDigest(digest,code){return createHmac('sha256',this.secret).update(digest+':'+code).digest('hex');}
  async start(value,language='ru'){
    if(!this.sender)fail(503,'Отправка кодов ещё не настроена');
    const email=normalizedEmail(value),emailDigest=hash(email),at=this.now();
    this.db.prepare('DELETE FROM account_email_codes WHERE expires<=?').run(at);
    this.db.prepare('DELETE FROM account_email_limits WHERE day_start<?').run(at-172800000);
    this.db.exec('BEGIN IMMEDIATE');
    try{this.reserve(emailDigest,3,10);this.reserve('global',20,100);this.db.exec('COMMIT');}catch(reason){this.db.exec('ROLLBACK');throw reason;}
    const token=random(),digest=hash(token),csrf=random(),code=String(randomInt(1000000)).padStart(6,'0');
    this.db.prepare('DELETE FROM account_email_codes WHERE email_digest=?').run(emailDigest);
    this.db.prepare('INSERT INTO account_email_codes(digest,email_digest,code_digest,csrf,expires) VALUES(?,?,?,?,?)').run(digest,emailDigest,this.codeDigest(digest,code),csrf,at+600000);
    try{
      await this.sender.sendCode({to:email,code,language});
      const delivered=this.db.prepare('UPDATE account_email_codes SET delivered=1 WHERE digest=?').run(digest);
      if(!delivered.changes)fail(409,'Запроси новый код');
    }catch{this.db.prepare('DELETE FROM account_email_codes WHERE digest=?').run(digest);fail(503,'Не удалось отправить код - попробуй позже');}
    return {token,csrf};
  }
  verify({token,csrf,code}){
    if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token)||typeof csrf!=='string'||typeof code!=='string'||!/^\d{6}$/.test(code))fail(400,'Введи шестизначный код из письма');
    const digest=hash(token),row=this.db.prepare('SELECT * FROM account_email_codes WHERE digest=?').get(digest);
    if(!row||!row.delivered||row.expires<=this.now()||row.attempts>=5||row.csrf!==csrf)fail(401,'Код устарел - запроси новый');
    this.db.prepare('UPDATE account_email_codes SET attempts=attempts+1 WHERE digest=?').run(digest);
    if(!timingSafeEqual(Buffer.from(row.code_digest,'hex'),Buffer.from(this.codeDigest(digest,code),'hex'))){
      if(row.attempts>=4)this.db.prepare('DELETE FROM account_email_codes WHERE digest=?').run(digest);
      fail(401,row.attempts>=4?'Код устарел - запроси новый':'Неверный код');
    }
    this.db.prepare('DELETE FROM account_email_codes WHERE digest=?').run(digest);
    return 'email:'+row.email_digest;
  }
}
