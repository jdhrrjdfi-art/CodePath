import {execFileSync,spawnSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync,copyFileSync,readdirSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {collectSources} from '../snapshots/policy.mjs';
import {sharedServerOrigin} from './server-origin.mjs';
import {initSync,parse} from 'es-module-lexer';
initSync();
import {builtinModules} from 'node:module';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function imports(name,bytes){return parse(bytes.toString('utf8'),name)[0].map(item=>item.n).filter(value=>typeof value==='string');}
export function runtimePackages(files){return [...new Set([...files].flatMap(([name,bytes])=>/\.(mjs|js)$/.test(name)?imports(name,bytes):[]).filter(name=>!name.startsWith('.')&&!name.startsWith('node:')&&!builtinModules.includes(name)).map(name=>name.startsWith('@')?name.split('/').slice(0,2).join('/'):name.split('/')[0]))];}
export function runtimeSources(files,entry='server/windows.mjs'){
 const selected=new Map();
 function visit(name){
   if(selected.has(name))return;
   if(name.startsWith('../')||path.isAbsolute(name)||!files.has(name))throw new Error('Missing packaged dependency: '+name);
   const bytes=files.get(name);selected.set(name,bytes);
   if(!/\.(?:mjs|js)$/.test(name))return;
   for(const dependency of imports(name,bytes).filter(name=>name.startsWith('.')))visit(path.posix.normalize(path.posix.join(path.posix.dirname(name),dependency)));
 }
 visit(entry);visit('package.json');visit('scripts/native/extract-runtime.ps1');return selected;
}
function run(executable,args,cwd=root){const result=spawnSync(executable,args,{cwd,windowsHide:true,encoding:'utf8'});if(result.error||result.status!==0)throw new Error('Build step failed: '+path.basename(executable)+'\n'+(result.stderr||result.stdout||'').slice(-1600));return result.stdout;}
function tree(directory,prefix='',entries=new Map()){
 for(const item of readdirSync(directory)){const file=path.join(directory,item),name=prefix+item,info=lstatSync(file);if(info.isSymbolicLink())throw new Error('Package symlinks are forbidden');if(info.isDirectory())tree(file,name+'/',entries);else if(info.isFile())entries.set(name,readFileSync(file));else throw new Error('Unexpected package file');}return entries;
}
async function main(){
 if(process.platform!=='win32'||process.arch!=='x64')throw new Error('Build Windows x64 on Windows');
 const serverOrigin=sharedServerOrigin(process.env.CODEPATH_SERVER_URL??'');
 const npm=process.env.npm_execpath;if(!npm)throw new Error('Run npm run windows:build');
 run(process.execPath,[npm,'run','build']);
 const sources=collectSources(root).files,outputBase=path.resolve(root,'../CodePathAI-builds');mkdirSync(outputBase,{recursive:true});
 const output=mkdtempSync(path.join(outputBase,new Date().toISOString().replaceAll(':','-')+'_windows-preview_')),app=path.join(output,'CodePath');mkdirSync(app);
 const selected=runtimeSources(sources);
 for(const [relative,bytes]of selected){const target=path.join(app,relative);mkdirSync(path.dirname(target),{recursive:true});writeFileSync(target,bytes,{flag:'wx'});}
 const packages=new Set(),lock=JSON.parse(sources.get('package-lock.json'));
 function dependency(name){
   if(packages.has(name))return;if(!/^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/i.test(name))throw new Error('Invalid runtime package');packages.add(name);
   const directory=path.join(root,'node_modules',name),metadata=JSON.parse(readFileSync(path.join(directory,'package.json'),'utf8'));
   if(lock.packages?.['node_modules/'+name]?.version!==metadata.version)throw new Error('Runtime package differs from lockfile');
   for(const [relative,bytes]of tree(directory)){const target=path.join(app,'node_modules',name,relative);mkdirSync(path.dirname(target),{recursive:true});writeFileSync(target,bytes,{flag:'wx'});}
   for(const child of Object.keys(metadata.dependencies??{}))dependency(child);
 }
 for(const name of runtimePackages(selected))dependency(name);
 for(const [relative,bytes]of tree(path.join(root,'dist'))){const target=path.join(app,'dist',relative);mkdirSync(path.dirname(target),{recursive:true});writeFileSync(target,bytes,{flag:'wx'});}
 copyFileSync(process.execPath,path.join(app,'node.exe'));
 const licenseSource='https://raw.githubusercontent.com/nodejs/node/'+process.version+'/LICENSE';
 const licenseCache=path.resolve(root,'../CodePathAI-native-resources/windows-build-tools');mkdirSync(licenseCache,{recursive:true});const licenseFile=path.join(licenseCache,'node-'+process.version+'-LICENSE.txt');
 if(!existsSync(licenseFile)){const response=await fetch(licenseSource,{redirect:'error',signal:AbortSignal.timeout(30000)});if(!response.ok||Number(response.headers.get('content-length'))>2097152)throw new Error('Node license unavailable');const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length>2097152||!bytes.toString('utf8').startsWith('Node.js is licensed'))throw new Error('Unexpected Node license');writeFileSync(licenseFile,bytes,{flag:'wx'});}
 const license=readFileSync(licenseFile);if(!license.toString('utf8').includes('Copyright'))throw new Error('Missing Node redistribution license');writeFileSync(path.join(app,'LICENSE-Node.txt'),license,{flag:'wx'});copyFileSync(path.join(root,'LICENSE'),path.join(app,'LICENSE'));
 writeFileSync(path.join(app,'connection.json'),JSON.stringify({serverOrigin},null,2)+'\n',{flag:'wx'});
 writeFileSync(path.join(app,'README.txt'),'CodePath preview\r\nKeep this entire folder together. Start CodePath.exe.\r\nThe launcher opens your default browser at http://127.0.0.1:5173 and owns only its application processes. Closing the launcher stops those processes.\r\nNo API keys, user database, model weights or SSH credentials are bundled. Existing AI settings remain private on this device.\r\nShared-server URL: '+(serverOrigin||'not configured')+'\r\nThis preview is unsigned and is not a certified release.\r\n',{flag:'wx'});
 const files=tree(app),manifest=[...files].map(([name,bytes])=>({path:name,bytes:bytes.length,sha256:digest(bytes)}));
 const manifestBytes=Buffer.from(JSON.stringify(manifest,null,2)+'\n');writeFileSync(path.join(app,'MANIFEST.json'),manifestBytes,{flag:'wx'});
 const staging=mkdtempSync(path.join(tmpdir(),'codepath-windows-build-'));const cs=path.join(staging,'Launcher.cs');writeFileSync(cs,readFileSync(path.join(root,'scripts/native/Launcher.cs'),'utf8').replace('__MANIFEST_SHA256__',digest(manifestBytes)),{flag:'wx'});
 const compiler=path.join(process.env.SystemRoot??'C:/Windows','Microsoft.NET/Framework64/v4.0.30319/csc.exe');if(!existsSync(compiler))throw new Error('Windows .NET Framework compiler is missing');
 const executable=path.join(app,'CodePath.exe');
 run(compiler,['/nologo','/target:winexe','/platform:x64','/optimize+','/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:System.Web.Extensions.dll','/out:'+executable,cs]);
 run(executable,['--verify-only'],app);run(executable,['--smoke'],app);
 const payload=tree(app),archive=path.join(output,'CodePath-windows.zip');
 // Snapshot ZIPs deliberately accept only project_snapshot/ entries. Keep that
 // boundary intact; application packages use the Windows archive implementation.
 const quote=value=>"'"+value.replaceAll("'","''")+"'";
 run('powershell.exe',['-NoProfile','-NonInteractive','-Command',`$ErrorActionPreference='Stop'; Compress-Archive -LiteralPath ${quote(app)} -DestinationPath ${quote(archive)} -CompressionLevel Optimal`],output);
 const report={at:new Date().toISOString(),status:'portable-preview-built-not-release-certified',serverOrigin,serverConnected:false,executable,archive,nodeVersion:process.version,nodeLicenseSource:licenseSource,nodeLicenseSha256:digest(license),nodeSha256:digest(readFileSync(path.join(app,'node.exe'))),executableSha256:digest(readFileSync(executable)),archiveSha256:digest(readFileSync(archive)),payloadFiles:payload.size,payloadManifestVerified:true,startupSmokePassed:true,physicalInteractionTested:false,signed:false,includesModels:false,includesPrivateCredentials:false};
 writeFileSync(path.join(output,'WINDOWS_BUILD_REPORT.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(report,null,2));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
