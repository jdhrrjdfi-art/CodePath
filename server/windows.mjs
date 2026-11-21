import {readFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {homedir} from 'node:os';
import {createHash} from 'node:crypto';
import {createWindowsGateway} from './windows-gateway.mjs';
import {sharedServerOrigin} from '../scripts/native/server-origin.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const config=JSON.parse(readFileSync(path.join(root,'connection.json'),'utf8'));
if(Object.keys(config).some(key=>key!=='serverOrigin'))throw new Error('Unexpected application configuration');
const smoke=process.env.CODEPATH_NATIVE_SMOKE==='1',serverOrigin=sharedServerOrigin(smoke?'':config.serverOrigin??'');
const port=smoke?15173:5173;let backend=null;
const version=JSON.parse(readFileSync(path.join(root,'package.json'),'utf8')).version;
const buildId=createHash('sha256').update(readFileSync(path.join(root,'MANIFEST.json'))).digest('hex');
const gateway=createWindowsGateway({distRoot:path.join(root,'dist'),serverOrigin,backend:()=>backend,version,buildId,port});
await gateway.listen();
process.env.APP_ORIGIN=gateway.origin();process.env.TUTOR_PORT='0';process.env.CODEPATH_DISABLE_LOCAL_ACCOUNTS='true';
if(serverOrigin){process.env.CODEPATH_ACCOUNTS_PROXY=serverOrigin;process.env.CODEPATH_ACCOUNT_SESSION_ENDPOINT=serverOrigin;process.env.CODEPATH_PUBLIC_EXECUTION_ORIGIN=serverOrigin;}
else{delete process.env.CODEPATH_ACCOUNTS_PROXY;delete process.env.CODEPATH_ACCOUNT_SESSION_ENDPOINT;delete process.env.CODEPATH_PUBLIC_EXECUTION_ORIGIN;}
delete process.env.CODEPATH_EXECUTION_ENDPOINT;delete process.env.CODEPATH_EXECUTION_CREDENTIAL;
const oldResources=['../','../../','../../../'].flatMap(prefix=>['CodePathAI-native-resources','native-resources'].map(name=>path.resolve(root,prefix+name))).find(directory=>existsSync(directory));
process.env.CODEPATH_NATIVE_RESOURCES??=oldResources??path.join(process.env.LOCALAPPDATA??homedir(),'CodePath','native-resources');
const {server:tutor}=await import('./index.mjs');
if(!tutor.listening)await new Promise((resolve,reject)=>{tutor.once('listening',resolve);tutor.once('error',reject);});
backend='http://127.0.0.1:'+tutor.address().port;gateway.markReady();
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{gateway.server.close();gateway.server.closeAllConnections();});
