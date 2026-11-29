// Local compatibility experiment only: this fixture is not an AI provider.
// Never use this worker as a production entry point.
import { DurableObject } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';
import { createTutorServer } from '../../server/app.mjs';

const fixture = {
  kind: 'cloud', engine: 'fixture',
  status: async () => ({ available: true, state: 'configured' }),
  respond: async () => ({ text: 'Тестовый ответ', recommendations: [] }),
};

export class LocalTutorCoordinator extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS requests (at INTEGER NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, record TEXT NOT NULL)');
    let row = sql.exec("SELECT value FROM state WHERE key = 'session'").toArray()[0];
    if (!row) {
      row = { value: crypto.randomUUID() };
      sql.exec("INSERT INTO state (key, value) VALUES ('session', ?)", row.value);
    }
    this.session = row.value;
    this.jobStore = {
      load: () => sql.exec('SELECT record FROM jobs').toArray().map(row => JSON.parse(row.record)),
      save: record => sql.exec('INSERT OR REPLACE INTO jobs (id, record) VALUES (?, ?)', record.id, JSON.stringify(record)),
      remove: id => sql.exec('DELETE FROM jobs WHERE id = ?', id),
    };
  }

  async scheduleCleanup() {
    const sql = this.ctx.storage.sql;
    const jobExpiry = sql.exec("SELECT MIN(CAST(json_extract(record, '$.expiresAt') AS INTEGER)) AS at FROM jobs").one().at;
    const requestExpiry = sql.exec('SELECT MIN(at) + 86400000 AS at FROM requests').one().at;
    const next = [jobExpiry, requestExpiry].filter(value => value !== null).sort((a, b) => a - b)[0];
    if (next === undefined) return;
    const current = await this.ctx.storage.getAlarm();
    if (current === null || next < current) await this.ctx.storage.setAlarm(Math.max(Date.now() + 1, next));
  }

  async alarm() {
    const sql = this.ctx.storage.sql;
    const now = Date.now();
    sql.exec("DELETE FROM jobs WHERE CAST(json_extract(record, '$.expiresAt') AS INTEGER) <= ?", now);
    sql.exec('DELETE FROM requests WHERE at <= ?', now - 86400000);
    await this.scheduleCleanup();
  }

  async fetch(request) {
    if (request.method === 'POST' && new URL(request.url).pathname.startsWith('/api/tutor')) {
      const sql = this.ctx.storage.sql;
      const now = Date.now();
      sql.exec('DELETE FROM requests WHERE at <= ?', now - 86400000);
      const count = sql.exec('SELECT COUNT(*) AS n FROM requests').one().n;
      if (count >= 30) return Response.json({ error: 'Тестовый лимит исчерпан' }, { status: 429 });
      sql.exec('INSERT INTO requests (at) VALUES (?)', now);
    }
    this.handler ??= httpServerHandler(createTutorServer({
      provider: fixture, tuneServer: false, initialSession: this.session, origin: 'http://127.0.0.1:5173',
      // A short TTL makes the local alarm test observable; production must define its own policy.
      jobOptions: { store: this.jobStore, hold: work => this.ctx.waitUntil(work), ttlMs: 5000 },
    }));
    const response = await this.handler.fetch(request, this.env, this.ctx);
    await this.scheduleCleanup();
    return response;
  }
}

export default {
  fetch(request, env) {
    return env.TUTOR.get(env.TUTOR.idFromName('local-fixture')).fetch(request);
  },
};
