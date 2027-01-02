import { githubAppConfig } from './github-identity.mjs';
import { discordAppConfig } from './discord-identity.mjs';
import {PublicRuntimeCatalog} from './public-runtime-catalog.mjs';
import {AccountSessionResolver} from './account-session.mjs';
import { createTutorServer } from './app.mjs';
import { loadLocalPythonCheck } from './local-lesson-check.mjs';
import { tutorConfiguration } from './configuration.mjs';
import { AiSetup } from './ai-setup.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import accountConfig from './accounts-config.json' with { type: 'json' };
import { mailSender } from './mail-sender.mjs';
import { workspaceDirectory } from '../scripts/workspace-paths.mjs';
const configuration = tutorConfiguration();
const root = workspaceDirectory(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), 'resources');
const provider = new AiSetup({ provider: configuration.provider, root, settingsFile: path.join(process.env.LOCALAPPDATA || homedir(), 'CodePath', 'ai-settings.json') });
await provider.restore();
const origin = process.env.APP_ORIGIN || 'http://127.0.0.1:5173';
const port = Number(process.env.TUTOR_PORT || 8787);
const localOrigin = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin);
let accounts = null;
const accountEndpoint=process.env.CODEPATH_ACCOUNT_SESSION_ENDPOINT||process.env.CODEPATH_ACCOUNTS_PROXY||'';
const sender = accountEndpoint?null:mailSender();
const clientId = process.env.GOOGLE_CLIENT_ID || (localOrigin ? accountConfig.localClientId : '');
if(clientId&&!accountEndpoint&&process.env.CODEPATH_DISABLE_LOCAL_ACCOUNTS!=='true') {
  const { Accounts } = await import('./accounts.mjs');
  accounts = new Accounts({github:githubAppConfig(),discord:discordAppConfig(), clientId, databaseFile:process.env.CODEPATH_ACCOUNTS_DB || path.join(process.env.LOCALAPPDATA || homedir(),'CodePath','accounts.sqlite'), origins:process.env.CODEPATH_ACCOUNT_ORIGINS ? process.env.CODEPATH_ACCOUNT_ORIGINS.split(',') : (localOrigin ? ['http://localhost:5173','http://127.0.0.1:5173'] : [origin]), adminSubjects:(process.env.CODEPATH_ADMIN_GOOGLE_SUBJECTS ?? '').split(',').filter(Boolean), ownerEmail:process.env.CODEPATH_OWNER_EMAIL || '', sender });
}
const accountSessions=accountEndpoint?new AccountSessionResolver({endpoint:accountEndpoint,origin}):accounts;
const execution = process.env.CODEPATH_EXECUTION_ENDPOINT ? new ExecutionProxy({endpoint:process.env.CODEPATH_EXECUTION_ENDPOINT,credential:process.env.CODEPATH_EXECUTION_CREDENTIAL}) : null;
const runtimeCatalog=process.env.CODEPATH_PUBLIC_EXECUTION_ORIGIN?new PublicRuntimeCatalog(process.env.CODEPATH_PUBLIC_EXECUTION_ORIGIN):null;
export const server = createTutorServer({ runtimeCatalog, execution, provider, jobOptions:{loadLocalPythonCheck}, setupManager: localOrigin ? provider : null, accounts, accountSessions, additionalOrigins:localOrigin ? [...new Set(['http://localhost:5173','http://127.0.0.1:5173',...(accounts?.origins??[])])] : [], origin, generationTimeoutMs: 180000 }).listen(port, '127.0.0.1', () => console.log('CodePath tutor on 127.0.0.1:' + server.address().port));

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  provider?.dispose?.();
  server.close(() => { accounts?.close(); sender?.close(); });
  server.closeAllConnections();
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
import { ExecutionProxy } from './execution-proxy.mjs';
