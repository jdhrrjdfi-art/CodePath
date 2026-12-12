// Micro-USD prices per million tokens, from Cloudflare Workers AI model pricing.
export const MODEL_PRICES = Object.freeze({
  '@cf/qwen/qwen3.8-27b': [450000, 3200000],
  '@cf/qwen/qwen2.5-coder-32b-instruct': [660000, 1000000],
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast': [293000, 2253000],
  '@cf/google/gemma-4-26b-a4b-it': [100000, 300000],
  '@cf/ibm-granite/granite-4.0-h-micro': [17000, 112000],
  '@cf/openai/gpt-oss-20b': [200000, 300000],
});
export const FREE_HOURLY_UNITS = 60000;
export const PRO_HOURLY_UNITS = FREE_HOURLY_UNITS * 5;
export const PRO_MONTHLY_RUB = 200;
const HOUR = 3600000;
const monthStart = now => new Date(new Date(now).toISOString().slice(0, 7) + '-01T00:00:00Z').getTime();
export const estimateTokens = value => Math.max(1, Math.ceil(JSON.stringify(value).length / 3));
export function modelCost(model, inputTokens, outputTokens) {
  const [input, output] = MODEL_PRICES[model] ?? MODEL_PRICES['@cf/qwen/qwen3.8-27b'];
  if(inputTokens<=0&&outputTokens<=0)return 0;
  return Math.max(1, Math.ceil((Math.max(0, inputTokens) * input + Math.max(0, outputTokens) * output) / 1000000));
}
export function measuredTokens(result, inputFallback, outputFallback) {
  const usage = result?.usage ?? result?.response?.usage;
  return {
    input: Number.isFinite(usage?.prompt_tokens) ? usage.prompt_tokens : inputFallback,
    output: Number.isFinite(usage?.completion_tokens) ? usage.completion_tokens : outputFallback,
  };
}
// A crashed coordinator or a closed tab must not consume the rest of the month.
// The coordinator already expires running work after four minutes.
export const RESERVATION_TTL = 5 * 60_000;
export async function budgetStatus(db, subject, now = Date.now(), rubPerUsd = 100) {
  await db.prepare('UPDATE account_ai_usage SET charged_units=0, settled=1 WHERE subject=? AND settled=0 AND created_at<=?')
    .bind(subject, now - RESERVATION_TTL).run();
  const entitlement = subject.startsWith('user:') ? await db.prepare('SELECT tier FROM account_ai_entitlements WHERE user_id=?').bind(subject.slice(5)).first() : null;
  const tier = entitlement?.tier === 'pro' ? 'pro' : 'free';
  const limit = tier === 'pro' ? PRO_HOURLY_UNITS : FREE_HOURLY_UNITS;
  const start = Math.floor(now / HOUR) * HOUR;
  const row = await db.prepare('SELECT COALESCE(SUM(charged_units),0) AS used FROM account_ai_usage WHERE subject=? AND created_at>=? AND created_at<?').bind(subject, start, start + HOUR).first();
  const hourly = { used: Math.max(0, row?.used ?? 0), limit, resetAt: start + HOUR, tier };
  if (tier !== 'pro') return hourly;
  const rate = Number.isFinite(rubPerUsd) && rubPerUsd >= 50 ? rubPerUsd : 200;
  const reset = new Date(monthStart(now));
  reset.setUTCMonth(reset.getUTCMonth() + 1);
  const month = await db.prepare('SELECT COALESCE(SUM(charged_units),0) AS used FROM account_ai_usage WHERE subject=? AND created_at>=? AND created_at<?')
    .bind(subject, monthStart(now), reset.getTime()).first();
  return { ...hourly, monthly: { used: month?.used ?? 0, limit: Math.floor(PRO_MONTHLY_RUB / rate * 1000000), resetAt: reset.getTime() } };
}
export async function reserveBudget(db, { id, subject, model, inputTokens, maxOutputTokens, now = Date.now(), rubPerUsd = 100 }) {
  const status = await budgetStatus(db, subject, now, rubPerUsd);
  const reserve = modelCost(model, inputTokens, maxOutputTokens);
  const monthlyLimit = status.monthly?.limit ?? null;
  const monthly = status.monthly?.used ?? 0;
  const inserted = await db.prepare(`INSERT INTO account_ai_usage(id,subject,model,created_at,reserved_units,charged_units,settled)
    SELECT ?,?,?,?,?,?,0 WHERE
      (SELECT COALESCE(SUM(charged_units),0) FROM account_ai_usage WHERE subject=? AND created_at>=? AND created_at<?)+?<=?
      AND (? IS NULL OR (SELECT COALESCE(SUM(charged_units),0) FROM account_ai_usage WHERE subject=? AND created_at>=? AND created_at<?)+?<=?)
    ON CONFLICT(id) DO NOTHING RETURNING id`)
    .bind(id, subject, model, now, reserve, reserve, subject, status.resetAt - HOUR, status.resetAt, reserve, status.limit, monthlyLimit, subject, monthStart(now), status.monthly?.resetAt ?? null, reserve, monthlyLimit).first();
  if (inserted) return { reserved: true, duplicate: false, reserve };
  const existing = await db.prepare('SELECT subject,model,reserved_units FROM account_ai_usage WHERE id=?').bind(id).first();
  if (existing?.subject === subject && existing.model === model) return { reserved: true, duplicate: true, reserve: existing.reserved_units };
  return { reserved: false, duplicate: false, reserve, status, monthlyUsed: monthly, monthlyLimit };
}
export async function settleBudget(db, id, model, inputTokens, outputTokens) {
  if (inputTokens > 0 || outputTokens > 0) {
    const reservation = await db.prepare('SELECT model FROM account_ai_usage WHERE id=? AND settled=0').bind(id).first();
    if (!reservation) return;
    model = reservation.model;
  }
  await db.prepare('UPDATE account_ai_usage SET charged_units=?,settled=1 WHERE id=? AND settled=0')
    .bind(modelCost(model, inputTokens, outputTokens), id).run();
}
