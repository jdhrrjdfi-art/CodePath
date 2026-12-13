import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import worker from '../workers/pages-entry.mjs';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('CREATE TABLE account_users(id TEXT PRIMARY KEY)');
  sqlite.exec(readFileSync(new URL('../workers/migrations/0004_account_ai_budget.sql', import.meta.url), 'utf8'));
  const db = { prepare: sql => ({ bind: (...values) => ({
    first: async () => sqlite.prepare(sql).get(...values),
    run: async () => sqlite.prepare(sql).run(...values),
  }) }) };
  return { db, sqlite };
}

async function tutorSession(env) {
  const response = await worker.fetch(new Request('https://codepath.test/api/tutor/status'), env);
  return (await response.json()).session;
}

describe('server AI budget settlement', () => {
  it('settles the actual automatic route once across a repeated request', async () => {
    const { db, sqlite } = database();
    const model = '@cf/google/gemma-4-26b-a4b-it';
    let calls = 0;
    const env = {
      DB: db, CODEPATH_TUTOR_SESSION_SECRET: crypto.randomUUID()+crypto.randomUUID(),
      AI: {run: async () => {throw new Error('unexpected direct call');}},
      TUTOR_JOBS: {idFromName: name => name, get: () => ({fetch: async () => {
        calls++;
        return Response.json({response:{text:'OK',recommendations:[]},usage:{prompt_tokens:40,completion_tokens:20},routed:{model,units:10}});
      }})},
    };
    const {session} = await (await worker.fetch(new Request('https://codepath.test/api/tutor/status?model=auto'),env)).json();
    const headers = {'content-type':'application/json','x-codepath-session':session,'x-codepath-request-id':crypto.randomUUID()};
    const send = () => worker.fetch(new Request('https://codepath.test/api/tutor',{
      method:'POST',headers,body:JSON.stringify({consent:true,intent:'help',interfaceLanguage:'ru'}),
    }),env);
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(409);
    expect(calls).toBe(1);
    expect(sqlite.prepare('SELECT model,charged_units,settled FROM account_ai_usage').all()).toEqual([
      {model:'auto:'+model,charged_units:10,settled:1}
    ]);
  });

  it('refunds the reservation when the model answer fails validation', async () => {
    const { db, sqlite } = database();
    const env = {
      DB: db,
      CODEPATH_TUTOR_SESSION_SECRET: Array.from({ length: 64 }, (_, index) => String(index % 10)).join(''),
      AI: { run: async () => ({ response: '{"unexpected":true}', usage: { prompt_tokens: 40, completion_tokens: 20 } }) },
    };
    const session = await tutorSession(env);
    const response = await worker.fetch(new Request('https://codepath.test/api/tutor', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-codepath-session': session },
      body: JSON.stringify({ consent: true, intent: 'help', interfaceLanguage: 'ru' }),
    }), env);

    expect(response.status).toBe(502);
    expect(sqlite.prepare('SELECT charged_units,settled FROM account_ai_usage').get()).toEqual({ charged_units: 0, settled: 1 });
  });

  it('charges a validated model answer once using measured usage', async () => {
    const { db, sqlite } = database();
    const env = {
      DB: db,
      CODEPATH_TUTOR_SESSION_SECRET: Array.from({ length: 64 }, (_, index) => String(index % 10)).join(''),
      AI: { run: async () => ({ response: '{"text":"Попробуй посмотреть на условие.","recommendations":[]}', usage: { prompt_tokens: 40, completion_tokens: 20 } }) },
    };
    const session = await tutorSession(env);
    const response = await worker.fetch(new Request('https://codepath.test/api/tutor', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-codepath-session': session },
      body: JSON.stringify({ consent: true, intent: 'help', interfaceLanguage: 'ru' }),
    }), env);

    expect(response.status).toBe(200);
    expect(sqlite.prepare('SELECT charged_units,settled FROM account_ai_usage').get()).toEqual({ charged_units: 82, settled: 1 });
  });

  it('keeps the original job reservation when a duplicate POST fails', async () => {
    const {db,sqlite}=database();
    const id=crypto.randomUUID(), owner=crypto.randomUUID();
    let count=0;
    const env={DB:db, CODEPATH_TUTOR_SESSION_SECRET:crypto.randomUUID()+crypto.randomUUID(),
      AI:{run:async()=>({response:'{}'})},
      TUTOR_JOBS:{idFromName:name=>name,get:()=>({fetch:async()=>Response.json({state:'queued'},{status:++count===1?200:409})})}};
    const session=await tutorSession(env);
    const post=()=>worker.fetch(new Request('https://codepath.test/api/tutor/jobs/'+id,{method:'POST',
      headers:{origin:'https://codepath.test','content-type':'application/json','x-codepath-session':session,'x-codepath-job-owner':owner},
      body:JSON.stringify({intent:'curriculum-material'})}),env);
    expect((await post()).status).toBe(200);
    expect((await post()).status).toBe(409);
    const rows=sqlite.prepare('SELECT charged_units,settled FROM account_ai_usage').all();
    expect(rows).toHaveLength(1);
    expect(rows[0].charged_units).toBeGreaterThan(0);
    expect(rows[0].settled).toBe(0);
  });
  it('releases the reservation as soon as a job is cancelled', async () => {
    const { db, sqlite } = database();
    const id = '12345678-1234-4234-8234-123456789abc';
    const owner = 'abcdefab-1234-4234-8234-123456789abc';
    const env = {
      DB: db,
      CODEPATH_TUTOR_SESSION_SECRET: Array.from({ length: 64 }, (_, index) => String(index % 10)).join(''),
      AI: { run: async () => ({ response: '{}' }) },
      TUTOR_JOBS: {
        idFromName: name => name,
        get: () => ({ fetch: async request => new Response(JSON.stringify({ state: request.method === 'DELETE' ? 'cancelled' : 'queued' }), { status: 200, headers: { 'content-type': 'application/json' } }) }),
      },
    };
    const session = await tutorSession(env);
    const headers = { origin: 'https://codepath.test', 'content-type': 'application/json', 'x-codepath-session': session, 'x-codepath-job-owner': owner };
    const start = await worker.fetch(new Request('https://codepath.test/api/tutor/jobs/' + id, { method: 'POST', headers, body: JSON.stringify({ intent: 'curriculum-material' }) }), env);
    expect(start.status).toBe(200);
    const cancel = await worker.fetch(new Request('https://codepath.test/api/tutor/jobs/' + id, { method: 'DELETE', headers }), env);

    expect(cancel.status).toBe(200);
    expect(sqlite.prepare('SELECT charged_units,settled FROM account_ai_usage WHERE id=?').get(id)).toEqual({ charged_units: 0, settled: 1 });
  });

  it('does not charge model usage reported by a failed background job', async () => {
    const { db, sqlite } = database();
    const id = '87654321-4321-4321-8321-cba987654321';
    const owner = 'abcdefab-4321-4321-8321-cba987654321';
    const env = {
      DB: db,
      CODEPATH_TUTOR_SESSION_SECRET: Array.from({ length: 64 }, (_, index) => String(index % 10)).join(''),
      AI: { run: async () => ({ response: '{}' }) },
      TUTOR_JOBS: {
        idFromName: name => name,
        get: () => ({ fetch: async request => new Response(JSON.stringify(request.method === 'GET' ? { state: 'failed', usage: { input: 40, output: 20 } } : { state: 'queued' }), { status: 200, headers: { 'content-type': 'application/json' } }) }),
      },
    };
    const session = await tutorSession(env);
    const headers = { origin: 'https://codepath.test', 'content-type': 'application/json', 'x-codepath-session': session, 'x-codepath-job-owner': owner };
    await worker.fetch(new Request('https://codepath.test/api/tutor/jobs/' + id, { method: 'POST', headers, body: JSON.stringify({ intent: 'curriculum-material' }) }), env);
    const status = await worker.fetch(new Request('https://codepath.test/api/tutor/jobs/' + id, { method: 'GET', headers }), env);

    expect(status.status).toBe(200);
    expect(sqlite.prepare('SELECT charged_units,settled FROM account_ai_usage WHERE id=?').get(id)).toEqual({ charged_units: 0, settled: 1 });
  });
});
