import { readFile } from 'node:fs/promises';

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_DEPLOY_API_TOKEN;
const databaseId = '186acddf-81fa-401e-a775-a61edc7b2930';
if (!accountId || !apiToken) throw new Error('Missing Cloudflare deployment configuration');

const sql = await readFile(new URL('../../workers/migrations/0001_accounts.sql', import.meta.url), 'utf8');
const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ sql }),
});
const payload = await response.json();
if (!response.ok || !payload.success || payload.result?.some((statement) => !statement.success)) {
  const reason = payload.errors?.map(({ code, message }) => `${code}: ${message}`).join('; ')
    || payload.result?.flatMap((statement) => statement.errors ?? []).map(({ code, message }) => `${code}: ${message}`).join('; ')
    || `HTTP ${response.status}`;
  throw new Error(`D1 migration failed: ${reason}`);
}
console.log(`Applied ${payload.result.length} D1 migration statements`);
