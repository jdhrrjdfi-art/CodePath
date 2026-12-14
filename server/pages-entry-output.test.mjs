import { describe, expect, it } from 'vitest';
import handler, { parseWorkersAiOutput, requestOrigin, sendLoginCode, releaseFailedEmailReservation } from '../workers/pages-entry.mjs';

describe('login email delivery', () => {
  it('releases only the failed reservation, without undoing a newer request', async () => {
    const record = { next_send: 200, window_count: 2, day_count: 2 };
    const env = { DB: { prepare: sql => ({ bind: (subject, reservation) => ({ run: async () => { expect(sql).toContain('WHERE subject=? AND next_send=?'); if (subject === 'address' && record.next_send === reservation) { record.next_send = 0; record.window_count--; record.day_count--; } } }) }) } };
    await releaseFailedEmailReservation(env, 'address', 100);
    expect(record).toEqual({ next_send: 200, window_count: 2, day_count: 2 });
    await releaseFailedEmailReservation(env, 'address', 200);
    expect(record).toEqual({ next_send: 0, window_count: 1, day_count: 1 });
  });
  it('refreshes Gmail authorization and sends a MIME message without exposing credentials', async () => {
    const calls = [];
    const env = { CODEPATH_GMAIL_CLIENT_ID: 'client', CODEPATH_GMAIL_CLIENT_SECRET: 'CHANGEME', CODEPATH_GMAIL_REFRESH_TOKEN: 'CHANGEME', CODEPATH_EMAIL_FROM: 'CodePath <sender@gmail.com>' };
    const ok = await sendLoginCode(env, 'user@example.com', '123456', async (url, options) => { calls.push({ url, options }); return calls.length === 1 ? Response.json({ access_token: 'CHANGEME' }) : Response.json({ id: 'message' }); }, () => {}, 'https://codepath.example');
    expect(ok).toBe(true);
    expect(calls[0].url).toBe('https://oauth2.googleapis.com/token');
    expect(calls[1].url).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    const raw = JSON.parse(calls[1].options.body).raw;
    const mime = Buffer.from(raw, 'base64url').toString('utf8');
    expect(mime).toContain('To: user@example.com');
    expect(mime).not.toContain('CHANGEME');
    expect(mime).toContain('Content-Type: multipart/alternative');
    expect(mime).toContain('Content-Type: text/plain; charset=UTF-8');
    expect(mime).toContain('Content-Type: text/html; charset=UTF-8');
    expect(mime).not.toContain('CHANGEME');
    const decodedParts = mime.split(/\r\n--codepath_[A-Za-z0-9_-]+(?:--)?\r\n/u).map(part => {
      const separator = part.indexOf('\r\n\r\n');
      return separator < 0 ? '' : Buffer.from(part.slice(separator + 4).trim(), 'base64').toString('utf8');
    }).join('\n');
    expect(decodedParts).toContain('https://codepath.example/brand/codepath-mail.png');
    expect(decodedParts).toContain('Код подтверждения CodePath');
    expect(decodedParts).toMatch(/\n123456 — Код подтверждения CodePath/u);
    expect(decodedParts).toContain('aria-hidden="true">Код подтверждения CodePath</div>');
    expect(decodedParts.match(/123456/gu)).toHaveLength(2);
  });
  it('sends a code through Sendliberty using the configured sender', async () => {
    let captured;
    const ok = await sendLoginCode({ CODEPATH_SENDLIBERTY_API_KEY: 'CHANGEME', CODEPATH_EMAIL_FROM: 'CodePath <sender@gmail.com>' }, 'user@example.com', '123456', async (url, options) => { captured = { url, options }; return new Response('{}', { status: 200 }); }, () => {}, 'https://codepath.example');
    expect(ok).toBe(true);
    expect(captured.url).toBe('https://sendliberty.com/api/send');
    expect(JSON.parse(captured.options.body)).toMatchObject({ from: 'CodePath <sender@gmail.com>', to: 'user@example.com', subject: 'Код подтверждения CodePath' });
    expect(JSON.parse(captured.options.body).text).toContain('123456');
    expect(JSON.parse(captured.options.body).html).toContain('https://codepath.example/brand/codepath-mail.png');
    expect(JSON.parse(captured.options.body).html).toContain('letter-spacing:8px');
    expect(JSON.parse(captured.options.body).html).not.toContain('copy');
  });
  it('reports provider failures without treating them as delivery', async () => {
    expect(await sendLoginCode({ CODEPATH_SENDLIBERTY_API_KEY: 'CHANGEME', CODEPATH_EMAIL_FROM: 'sender@gmail.com' }, 'user@example.com', '123456', async () => new Response('', { status: 429 }))).toBe(false);
  });
  it('uses the existing alternative after Gmail rejects its refresh authorization', async () => {
    const calls = [], diagnostics = [];
    const env = { CODEPATH_GMAIL_CLIENT_ID: 'client', CODEPATH_GMAIL_CLIENT_SECRET: 'CHANGEME', CODEPATH_GMAIL_REFRESH_TOKEN: 'CHANGEME', CODEPATH_SENDLIBERTY_API_KEY: 'CHANGEME', CODEPATH_EMAIL_FROM: 'sender@gmail.com' };
    const ok = await sendLoginCode(env, 'user@example.com', '123456', async (url, options) => {
      calls.push({ url, options });
      return calls.length === 1 ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : Response.json({ success: true });
    }, value => diagnostics.push(value));
    expect(ok).toBe(true);
    expect(calls.map(call => call.url)).toEqual(['https://oauth2.googleapis.com/token', 'https://sendliberty.com/api/send']);
    expect(JSON.parse(calls[1].options.body).text).toContain('123456');
    expect(diagnostics).toEqual(['gmail_token_request', 'gmail_token_invalid_grant', 'sendliberty_send_request']);
    expect(env.CODEPATH_GMAIL_REFRESH_TOKEN).toBe('CHANGEME');
  });
  it('does not duplicate a send after Gmail accepts the token but the send fails', async () => {
    const calls = [];
    const env = { CODEPATH_GMAIL_CLIENT_ID: 'client', CODEPATH_GMAIL_CLIENT_SECRET: 'CHANGEME', CODEPATH_GMAIL_REFRESH_TOKEN: 'CHANGEME', CODEPATH_SENDLIBERTY_API_KEY: 'CHANGEME', CODEPATH_EMAIL_FROM: 'sender@gmail.com' };
    expect(await sendLoginCode(env, 'user@example.com', '123456', async url => {
      calls.push(url);
      return calls.length === 1 ? Response.json({ access_token: 'CHANGEME' }) : new Response('', { status: 503 });
    })).toBe(false);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
  });
  it('keeps delivery failed when the alternative also rejects the request', async () => {
    const env = { CODEPATH_GMAIL_CLIENT_ID: 'client', CODEPATH_GMAIL_CLIENT_SECRET: 'CHANGEME', CODEPATH_GMAIL_REFRESH_TOKEN: 'CHANGEME', CODEPATH_SENDLIBERTY_API_KEY: 'CHANGEME', CODEPATH_EMAIL_FROM: 'sender@gmail.com' };
    let count = 0;
    const diagnostics = [];
    expect(await sendLoginCode(env, 'user@example.com', '123456', async () => ++count === 1 ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : new Response('', { status: 401 }), value => diagnostics.push(value))).toBe(false);
    expect(count).toBe(2);
    expect(diagnostics.at(-1)).toBe('sendliberty_api_401');
  });
});

describe('parseWorkersAiOutput', () => {
  it('reads the chat-completions response returned by Qwen', () => {
    expect(parseWorkersAiOutput({ response: { choices: [{ message: { content: '{"text":"print выводит текст.","recommendations":[]}' } }] } }))
      .toEqual({ text: 'print выводит текст.', recommendations: [] });
  });
  it('accepts a structured object returned by Workers AI JSON mode', () => {
    expect(parseWorkersAiOutput({ response: { text: 'Переменная хранит значение под именем.', recommendations: [] } }))
      .toEqual({ text: 'Переменная хранит значение под именем.', recommendations: [] });
  });

  it('accepts a JSON string returned by a text response', () => {
    expect(parseWorkersAiOutput({ response: '{"text":"ok","recommendations":[]}' }))
      .toEqual({ text: 'ok', recommendations: [] });
  });

  it('allows a bounded plain-text answer only for the ordinary tutor question path', () => {
    expect(parseWorkersAiOutput({ response: 'A variable stores a value under a name.' }, { allowPlainText: true }))
      .toEqual({ text: 'A variable stores a value under a name.', recommendations: [] });
    expect(() => parseWorkersAiOutput({ response: 'A variable stores a value under a name.' })).toThrow();
  });

  it('rejects malformed and non-object responses', () => {
    expect(() => parseWorkersAiOutput({ response: 'not json' })).toThrow();
    expect(() => parseWorkersAiOutput({ response: '[1,2]' })).toThrow();
  });
});

describe('requestOrigin', () => {
  it('accepts a same-origin browser POST when Origin is omitted but Fetch Metadata confirms same-origin', () => {
    const request = new Request('https://cpdth.pages.dev/api/accounts/challenge', {
      method: 'POST', headers: { 'sec-fetch-site': 'same-origin' },
    });
    expect(requestOrigin(request)).toBe('https://cpdth.pages.dev');
  });

  it('continues to reject cross-site and mismatched-origin POST requests', () => {
    const crossSite = new Request('https://cpdth.pages.dev/api/accounts/challenge', {
      method: 'POST', headers: { origin: 'https://attacker.example', 'sec-fetch-site': 'cross-site' },
    });
    const missingMetadata = new Request('https://cpdth.pages.dev/api/accounts/challenge', { method: 'POST' });
    expect(() => requestOrigin(crossSite)).toThrow('Источник запроса запрещён');
    expect(() => requestOrigin(missingMetadata)).toThrow('Источник запроса запрещён');
  });
});

it('keeps two tabs bound to separate Google challenges and rejects replay', async () => {
  const rows = new Map();
  const env = { GOOGLE_CLIENT_ID:'test', DB:{prepare(sql){return {bind(...args){return {
    first:async()=>sql.includes('account_rate_limits')?{count:1}:rows.get(args[0]),
    run:async()=>{
      if(sql.startsWith('INSERT'))rows.set(args[0],{digest:args[0],nonce:args[1],csrf:args[2],origin:args[3]});
      else return {meta:{changes:Number(rows.delete(args[0]))}};
    }
  }}}}}};
  const origin='https://cpdth.pages.dev';
  const jar=[];
  const post=(path,csrf='')=>handler.fetch(new Request(origin+'/api/accounts/'+path,{
    method:'POST',headers:{origin,cookie:jar.join('; '),'content-type':'application/json','x-codepath-csrf':csrf},
    body:JSON.stringify({credential:'invalid'})
  }),env);
  const first=await post('challenge'),second=await post('challenge');
  for(const reply of [first,second])jar.push(reply.headers.get('set-cookie').split(';')[0]);
  expect(jar[0].split('=')[0]).not.toBe(jar[1].split('=')[0]);
  const a=await first.json(),b=await second.json();
  // No credentials accepted. A 401 reaches signature verification, 403 rejects the consumed nonce.
  expect((await post('google',a.csrf)).status).toBe(401);
  expect((await post('google',a.csrf)).status).toBe(403);
  expect((await post('google',b.csrf)).status).toBe(401);
});
