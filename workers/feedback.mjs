// Telegram receives a copy only after the author selects a destination.
const categories = ['bugs', 'suggestions', 'ideas', 'discussion'];
const labels = {
  ru: {
    start: 'Напиши одно сообщение про CodePath. Можно добавить скриншот или видео с подписью. Скрой личные данные, пароли и ключи. Для проверки статуса отправь /status',
    confirm: 'Опубликовать это сообщение вместе с вложением в сообществе CodePath? Участники увидят содержимое. Проверь, что в нём нет личных данных. Выбери тему для публикации',
    categories: ['Баги', 'Предложения', 'Идеи функций', 'Обсуждения'],
    cancel: 'Не публиковать', cancelled: 'Не опубликовано', unavailable: 'Отправка не подтверждена. Проверь /status',
    unauthorized: 'Только для модераторов', empty: 'Обращений пока нет', duplicate: 'Обращение уже зарегистрировано',
    pending: 'Отправка не подтверждена', open: 'Принято', working: 'В работе', fixed: 'Исправлено', closed: 'Закрыто',
  },
  en: {
    start: 'Write a single message about CodePath. You can add a screenshot or a video with a caption. Remove personal details, passwords and keys. Use /status to check your tickets',
    confirm: 'Publish this message and its attachment to the CodePath community? Members can see the content. Remove personal information before choosing a topic',
    categories: ['Bugs', 'Suggestions', 'Feature ideas', 'Discussion'],
    cancel: 'Do not publish', cancelled: 'Not published', unavailable: 'Delivery unconfirmed. Check /status',
    unauthorized: 'Moderators only', empty: 'No tickets yet', duplicate: 'Already registered',
    pending: 'Delivery unconfirmed', open: 'Received', working: 'In progress', fixed: 'Fixed', closed: 'Closed',
  },
};

function config(env) {
  const bot = env.TELEGRAM_BOT_USERNAME;
  const chat = Number(env.TELEGRAM_FORUM_ID);
  const admins = String(env.TELEGRAM_MODERATORS ?? '').split(',').map(id => Number(id.trim()));
  const threads = Object.fromEntries(categories.map(key => [key, Number(env['TELEGRAM_TOPIC_' + key.toUpperCase()])]));
  const positive = n => Number.isSafeInteger(n) && n > 0;
  if (!env.DB || !/^[a-z][a-z0-9_]{1,28}bot$/i.test(bot ?? '') ||
      !/^\d+:[A-Za-z0-9_-]{20,}$/.test(env.TELEGRAM_BOT_TOKEN ?? '') ||
      !/^[A-Za-z0-9_-]{32,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET ?? '') ||
      !Number.isSafeInteger(chat) || chat >= 0 || !admins.every(positive) ||
      !Object.values(threads).every(positive) || new Set(Object.values(threads)).size !== categories.length) return null;
  return { bot, chat, admins, threads };
}

function respond(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function authorized(secret, supplied) {
  if (!supplied || supplied.length > 256) return false;
  const digest = value => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  const [a,b] = await Promise.all([digest(secret), digest(supplied)]);
  const left = new Uint8Array(a), right = new Uint8Array(b);
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i];
  return !difference;
}

async function processUpdate(update, env, settings, send) {
  const { chat, admins, threads } = settings;
  const query = update?.callback_query;
  const source = query?.message ?? update?.message;
  const actor = query?.from ?? source?.from;
  if (!source || !Number.isSafeInteger(actor?.id) || actor.is_bot || !Number.isSafeInteger(source.message_id)) return;
  const api = async (method, body) => {
    // Never log an exception, URL or response body containing bot credentials or user data.
    const response = await send('https://api.telegram.org/bot' + env.TELEGRAM_BOT_TOKEN + '/' + method, {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
      signal:AbortSignal.timeout(7000), redirect:'error',
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw Object.assign(new Error('Telegram unavailable'), {
      rejected:result.ok === false && result.error_code >= 400 && result.error_code < 500,
    });
    return result.result;
  };
  const db = (sql, ...args) => env.DB.prepare(sql).bind(...args);
  // An expired toast must not cause Telegram to replay the whole webhook.
  const answer = text => api('answerCallbackQuery', { callback_query_id:query.id, text }).catch(()=>{});
  const tell = (id, text) => api('sendMessage', { chat_id:id, text });
  const locale = actor.language_code?.startsWith('ru') ? 'ru' : 'en';
  const t = labels[locale];
  const now = Date.now();
  const actions = id => ['working','fixed','closed'].map(state => ({
    text:labels.ru[state], callback_data:'status:' + id + ':' + state,
  }));

  if (query && source.chat?.id === chat) {
    const action = /^status:([a-f0-9]{16}):(working|fixed|closed)$/.exec(query.data);
    if (!action || !admins.includes(actor.id)) return answer(t.unauthorized);
    const [, id, state] = action;
    const ticket = await db('SELECT * FROM feedback_tickets WHERE id=? AND target=?', id, source.message_id).first();
    if (!ticket || threads[ticket.category] !== source.message_thread_id) return answer(t.unauthorized);
    if (ticket.state !== state && !['open','working'].includes(ticket.state)) return answer(t[ticket.state]);
    // Atomic state change doubles as the notification claim. An explicit failure can be retried.
    const changed = await db('UPDATE feedback_tickets SET state=?,notified=1 WHERE id=? AND state=? AND (state<>? OR notified=0) RETURNING id',
      state, id, ticket.state, state).first();
    if (changed) {
      try { await tell(ticket.sender, '#' + id + ' · ' + labels[ticket.locale][state]); }
      catch {
        await db('UPDATE feedback_tickets SET notified=0 WHERE id=? AND state=?', id, state).run();
        return answer(t.unavailable);
      }
    }
    const badge = { text:'#' + id + ' · ' + labels.ru[state], callback_data:query.data };
    await api('editMessageReplyMarkup', {
      chat_id:chat, message_id:source.message_id,
      reply_markup:{inline_keyboard:state==='working' ? [[badge],actions(id).slice(1)] : [[badge]]},
    }).catch(()=>{});
    return answer(t[state]);
  }

  if (source.chat?.type !== 'private' || source.chat.id !== actor.id) return;
  const sender = actor.id;
  await db('DELETE FROM feedback_tickets WHERE created < ?', now - 90 * 86400000).run();
  if (!query) {
    if (source.text === '/status') {
      const row = await db('SELECT id,state FROM feedback_tickets WHERE sender=? ORDER BY created DESC LIMIT 1', sender).first();
      return tell(sender, row ? '#' + row.id + ' · ' + t[row.state] : t.empty);
    }
    if (source.text?.startsWith('/start')) return tell(sender, labels[/^\/start cp_(ru|en)$/.exec(source.text)?.[1] ?? locale].start);
    if (source.text?.startsWith('/') || source.media_group_id || source.forward_origin ||
        !(source.text || source.photo?.length || source.video)) return tell(sender, t.start);
    const buttons = categories.map((category, i) => ({
      text:t.categories[i], callback_data:'publish:' + category,
    }));
    return api('sendMessage', {
      chat_id:sender, text:t.confirm,
      reply_parameters:{message_id:source.message_id},
      reply_markup:{inline_keyboard:[buttons.slice(0,2), buttons.slice(2), [{text:t.cancel, callback_data:'cancel'}]]},
    });
  }
  const eraseButtons = () => api('editMessageReplyMarkup', {chat_id:sender,message_id:source.message_id,reply_markup:{inline_keyboard:[]}}).catch(()=>{});
  const original = source.reply_to_message;
  const cancel = query.data === 'cancel';
  const category = /^publish:(bugs|suggestions|ideas|discussion)$/.exec(query.data)?.[1];
  if ((!category && !cancel) || original?.chat?.id !== sender || original.from?.id !== sender || !Number.isSafeInteger(original.message_id)) return answer(t.unavailable);
  const id = crypto.randomUUID().replaceAll('-', '').slice(0,16);
  const claimed = await db('INSERT INTO feedback_tickets (id,sender,source,category,locale,created,state) VALUES (?,?,?,?,?,?,?) ON CONFLICT(sender,source) DO NOTHING RETURNING id',
    id, sender, original.message_id, category ?? '', locale, now, cancel ? 'cancelled' : 'pending').first();
  if (!claimed) {
    const previous = await db('SELECT state FROM feedback_tickets WHERE sender=? AND source=?',sender,original.message_id).first();
    return answer(previous?.state === 'cancelled' ? t.cancelled : previous?.state === 'pending' ? t.pending : t.duplicate);
  }
  if (cancel) { await eraseButtons(); return answer(t.cancelled); }
  try {
    const result = await api('copyMessage', {
      chat_id:chat, message_thread_id:threads[category], from_chat_id:sender, message_id:original.message_id,
      protect_content:true, reply_markup:{inline_keyboard:[actions(id)]},
    });
    await db("UPDATE feedback_tickets SET state='open',target=? WHERE id=?", result.message_id, id).run();
  } catch (error) {
    // Network timeouts can happen after Telegram delivered the copy. Never replay it blindly.
    if (error?.rejected) await db("DELETE FROM feedback_tickets WHERE id=? AND state='pending'",id).run();
    return answer(t.unavailable);
  }
  await eraseButtons();
  await tell(sender, '#' + id + ' · ' + t.open);
  return answer(t.open);
}

export async function feedback(request, env, send = fetch) {
  const path = new URL(request.url).pathname;
  const settings = config(env);
  if (path === '/api/feedback/config' && request.method === 'GET') {
    if (!settings) return respond({bot:null});
    try {
      await env.DB.prepare('SELECT id FROM feedback_tickets LIMIT 1').first();
      return respond({bot:settings.bot});
    } catch { return respond({bot:null}); }
  }
  if (path !== '/api/feedback/telegram' || request.method !== 'POST' || !settings) return respond({},404);
  if (!await authorized(env.TELEGRAM_WEBHOOK_SECRET,request.headers.get('X-Telegram-Bot-Api-Secret-Token'))) return respond({},403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return respond({},415);
  if (Number(request.headers.get('content-length')) > 262144) return respond({},413);
  try {
    const update = await request.json();
    await processUpdate(update,env,settings,send);
    return respond({ok:true});
  } catch { return respond({ok:false},503); }
}
