import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, it, expect } from 'vitest';
import { feedback } from '../workers/feedback.mjs';

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../workers/migrations/0006_feedback.sql',import.meta.url),'utf8'));
  const env = {
    DB:{prepare:sql=>({first:async()=>db.prepare(sql).get(),bind:(...values)=>({
      first:async()=>db.prepare(sql).get(...values), run:async()=>db.prepare(sql).run(...values),
    })})},
    TELEGRAM_BOT_USERNAME:'ExampleBot', TELEGRAM_BOT_TOKEN:[123,crypto.randomUUID()].join(':'),
    TELEGRAM_WEBHOOK_SECRET:crypto.randomUUID(), TELEGRAM_FORUM_ID:'-12345', TELEGRAM_MODERATORS:'42,55',
    TELEGRAM_TOPIC_BUGS:'11', TELEGRAM_TOPIC_SUGGESTIONS:'12', TELEGRAM_TOPIC_IDEAS:'13', TELEGRAM_TOPIC_DISCUSSION:'14',
  };
  const calls=[];
  const message = {message_id:21,chat:{id:100,type:'private'},from:{id:100,language_code:'ru'},photo:[{}],caption:'Private content'};
  const callback = data => ({callback_query:{id:'abc',from:message.from, data,
    message:{chat:message.chat,message_id:22,reply_to_message:message}}});
  const moderator = (id, state, user=42) => ({callback_query:{
    id:'def',from:{id:user,language_code:'ru'},data:'status:'+id+':'+state,
    message:{chat:{id:-12345,type:'supergroup'},message_thread_id:11,message_id:78},
  }});
  const config = () => feedback(new Request('https://example.invalid/api/feedback/config'), env);
  const post = (body, auth=env.TELEGRAM_WEBHOOK_SECRET, fail='') => feedback(new Request('https://example.invalid/api/feedback/telegram',{
    method:'POST', headers:{'content-type':'application/json','X-Telegram-Bot-Api-Secret-Token':auth},body:JSON.stringify(body),
  }), env, async (url,options)=>{
    const method=url.split('/').at(-1);
    calls.push({method,body:JSON.parse(options.body)});
    if(method===fail) throw Error('Timeout');
    return Response.json({ok:true,result:{message_id:78}});
  });
  return {db,env,config,post,calls,message,callback,moderator};
}

describe('Feedback bridge',()=>{
  it('is disabled without a complete deployment and never discloses credentials',async()=>{
    const {env,config,post,calls,message}=fixture();
    expect(await (await config()).json()).toEqual({bot:'ExampleBot'});
    expect((await post({message},'wrong')).status).toBe(403);
    env.TELEGRAM_BOT_USERNAME='unsafe/redirect';
    expect(await (await config()).json()).toEqual({bot:null});
    expect((await post({message})).status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it('copies nothing on a private upload or cancel and ignores other chats', async()=>{
    const {calls,post,message,callback}=fixture();
    await post({message});
    expect(calls[0].body.chat_id).toBe(100);
    expect(calls[0].body.reply_markup.inline_keyboard.flat()).toHaveLength(5);
    await post(callback('cancel'));
    await post(callback('publish:bugs'));
    await post({message:{...message,chat:{type:'group',id:-234}}});
    const forged=callback('publish:bugs');
    forged.callback_query.from={id:777};
    await post(forged);
    expect(calls.some(call=>call.method==='copyMessage')).toBe(false);
  });

  it.each([['bugs',11],['suggestions',12],['ideas',13],['discussion',14]])('routes %s exactly once with no author or message stored',async(category,topic)=>{
    const {db,post,callback,calls}=fixture();
    const request=callback('publish:'+category);
    await Promise.all([post(request),post(request)]);
    const copies=calls.filter(call=>call.method==='copyMessage');
    expect(copies).toHaveLength(1);
    expect(copies[0].body).toMatchObject({chat_id:-12345,message_thread_id:topic,message_id:21,protect_content:true});
    const row=db.prepare('SELECT * FROM feedback_tickets').get();
    expect(row.state).toBe('open');
    expect(JSON.stringify(row)).not.toContain('Private content');
    expect(JSON.stringify(calls)).not.toContain('Private content');
  });

  it('authorizes moderator, target and thread, then notifies the sender once',async()=>{
    const {db,post,callback,moderator,calls,message}=fixture();
    await post(callback('publish:bugs'));
    const {id}=db.prepare('SELECT id FROM feedback_tickets').get();
    await post(moderator(id,'fixed',77));
    const other=moderator(id,'fixed');
    other.callback_query.message.message_thread_id=13;
    await post(other);
    expect(db.prepare('SELECT state FROM feedback_tickets').get().state).toBe('open');
    await post(moderator(id,'working'));
    await post(moderator(id,'fixed'));
    await post(moderator(id,'fixed'));
    expect(calls.filter(c=>c.method==='sendMessage' && c.body.chat_id===100 && c.body.text.includes('Исправлено'))).toHaveLength(1);
    await post({message:{...message,text:'/status'}});
    expect(calls.at(-1).body.text).toContain('Исправлено');
  });

  it('does not confirm or silently duplicate a timed-out publication',async()=>{
    const {db,post,callback,calls}=fixture();
    await post(callback('publish:bugs'),undefined,'copyMessage');
    await post(callback('publish:bugs'));
    expect(calls.filter(c=>c.method==='copyMessage')).toHaveLength(1);
    expect(db.prepare('SELECT state FROM feedback_tickets').get().state).toBe('pending');
    expect(calls.some(c=>c.body.text?.includes('Принято'))).toBe(false);
  });
});
