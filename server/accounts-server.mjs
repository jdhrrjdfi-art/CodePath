import { createServer } from 'node:http';
import { Accounts } from './accounts.mjs';
import { githubAppConfig } from "./github-identity.mjs";
import { discordAppConfig } from './discord-identity.mjs';
import {mailSender} from './mail-sender.mjs';

if(!process.env.GOOGLE_CLIENT_ID||!process.env.CODEPATH_ACCOUNTS_DB||!process.env.CODEPATH_ACCOUNT_ORIGINS)throw new Error('Configure Google client ID, account origins and database path');
const port=Number(process.env.CODEPATH_ACCOUNTS_PORT||8788);
if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid account service port');
const sender=mailSender();
const accounts=new Accounts({github:githubAppConfig(),discord:discordAppConfig(),clientId:process.env.GOOGLE_CLIENT_ID,databaseFile:process.env.CODEPATH_ACCOUNTS_DB,origins:process.env.CODEPATH_ACCOUNT_ORIGINS.split(','),adminSubjects:(process.env.CODEPATH_ADMIN_GOOGLE_SUBJECTS??'').split(',').filter(Boolean),ownerEmail:process.env.CODEPATH_OWNER_EMAIL||'',sender});
const server=createServer(async(request,response)=>{
  if(!await accounts.handle(request,response)){response.writeHead(404,{'Content-Type':'application/json','Cache-Control':'no-store'});response.end(JSON.stringify({error:'Не найдено'}));}
});
server.requestTimeout=20000;
server.headersTimeout=15000;
server.keepAliveTimeout=5000;
server.maxRequestsPerSocket=100;
server.maxConnections=16;
server.maxHeadersCount=30;
server.listen(port,'127.0.0.1',()=>console.log('CodePath accounts listening on loopback port '+port));
let closing=false;
function shutdown(){if(closing)return;closing=true;server.close(()=>{accounts.close();sender?.close();});server.closeAllConnections();}
process.once('SIGTERM',shutdown);process.once('SIGINT',shutdown);
