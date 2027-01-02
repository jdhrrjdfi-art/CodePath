import { workspaceDirectory } from '../workspace-paths.mjs';
import { packagedVersion } from '../git-version.mjs';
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
const webViewFiles={
 'Microsoft.Web.WebView2.WinForms.dll':'42c8a0a41594647772439514e0b6dc4606a035d2676add008d77a8515532495b',
 'Microsoft.Web.WebView2.Core.dll':'fbefacb619894dd5cb9e36c744f42f660db59da0d77b5e43af4640679b62a14a',
 'WebView2Loader.dll':'b9a29e19915cdd8fd82acacd6038a8e4b21d8a8dabe6228023e80a6b857251a7'
};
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
 const sources=collectSources(root).files,outputBase=workspaceDirectory(root,'builds');mkdirSync(outputBase,{recursive:true});
 const output=mkdtempSync(path.join(outputBase,new Date().toISOString().replaceAll(':','-')+'_windows-preview_')),app=path.join(output,'CodePath');mkdirSync(app);
 const selected=runtimeSources(sources);
 for(const [relative,bytes]of selected){const target=path.join(app,relative);mkdirSync(path.dirname(target),{recursive:true});writeFileSync(target,bytes,{flag:'wx'});}
 const webViewSource=path.join(process.env.CODEPATH_WEBVIEW2_SDK_DIR??path.join(process.env.LOCALAPPDATA??'','PowerToys'));
 for(const [name,expected] of Object.entries(webViewFiles)){const source=path.join(webViewSource,name);if(!existsSync(source)||digest(readFileSync(source))!==expected)throw new Error('Pinned WebView2 SDK file unavailable or changed: '+name);copyFileSync(source,path.join(app,name));}
 const webViewLicense=path.join(root,'scripts/native/WebView2-LICENSE.txt');if(!existsSync(webViewLicense))throw new Error('WebView2 redistribution license is missing');copyFileSync(webViewLicense,path.join(app,'LICENSE-WebView2.txt'));
 const dotnetRoot=path.join(process.env.ProgramFiles??'C:/Program Files','dotnet'),dotnetExe=path.join(dotnetRoot,'dotnet.exe'),runtimeVersion='8.0.34';
 const runtimeParts=[`host/fxr/${runtimeVersion}`,`shared/Microsoft.NETCore.App/${runtimeVersion}`,`shared/Microsoft.WindowsDesktop.App/${runtimeVersion}`];
 if(!existsSync(dotnetExe)||runtimeParts.some(part=>!existsSync(path.join(dotnetRoot,part))))throw new Error('Offline .NET 8 desktop runtime is not installed; no runtime will be downloaded');
 mkdirSync(path.join(app,'runtime'),{recursive:true});
 copyFileSync(dotnetExe,path.join(app,'runtime','dotnet.exe'));
 for(const part of runtimeParts){for(const [name,bytes]of tree(path.join(dotnetRoot,part),part+'/')){const target=path.join(app,'runtime',name);mkdirSync(path.dirname(target),{recursive:true});writeFileSync(target,bytes,{flag:'wx'});}}
 for(const name of ['LICENSE.txt','ThirdPartyNotices.txt','eula.txt']){const source=path.join(dotnetRoot,name);if(existsSync(source))copyFileSync(source,path.join(app,'LICENSE-dotnet-'+name));}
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
 const licenseCache=path.resolve(workspaceDirectory(root, 'resources'), 'windows-build-tools');mkdirSync(licenseCache,{recursive:true});const licenseFile=path.join(licenseCache,'node-'+process.version+'-LICENSE.txt');
 if(!existsSync(licenseFile)){const response=await fetch(licenseSource,{redirect:'error',signal:AbortSignal.timeout(30000)});if(!response.ok||Number(response.headers.get('content-length'))>2097152)throw new Error('Node license unavailable');const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length>2097152||!bytes.toString('utf8').startsWith('Node.js is licensed'))throw new Error('Unexpected Node license');writeFileSync(licenseFile,bytes,{flag:'wx'});}
 const license=readFileSync(licenseFile);if(!license.toString('utf8').includes('Copyright'))throw new Error('Missing Node redistribution license');writeFileSync(path.join(app,'LICENSE-Node.txt'),license,{flag:'wx'});copyFileSync(path.join(root,'LICENSE'),path.join(app,'LICENSE'));
 writeFileSync(path.join(app,'connection.json'),JSON.stringify({serverOrigin},null,2)+'\n',{flag:'wx'});
 writeFileSync(path.join(app,'README.txt'),'CodePath desktop preview\r\nKeep this entire folder together. Start CodePath.exe.\r\nCodePath is an independent Windows app with its own embedded WebView2 window. Google Chrome and a separately installed .NET runtime are not required. Microsoft Edge WebView2 Runtime is required by Windows apps that embed WebView2; Windows 11 includes it and many Windows 10 installations have it.\r\nThe app bundles its UI, local server and .NET 8 runtime. It does not bundle WebView2 itself. App settings and progress are stored in the private CodePath WebView2 profile under LocalAppData. Existing browser profiles are left alone. No API keys, user database, model weights or SSH credentials are bundled.\r\nShared-server URL: '+(serverOrigin||'not configured')+'\r\nThis preview is unsigned and is not a certified release.\r\n',{flag:'wx'});
 const staging=mkdtempSync(path.join(tmpdir(),'codepath-windows-build-'));const uiProject=path.join(staging,'CodePath.UI.csproj');
 writeFileSync(uiProject,`<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>WinExe</OutputType><TargetFramework>net8.0-windows</TargetFramework><UseWindowsForms>true</UseWindowsForms><EnableWindowsTargeting>true</EnableWindowsTargeting><ImplicitUsings>disable</ImplicitUsings><Nullable>disable</Nullable><AssemblyName>CodePath.UI</AssemblyName></PropertyGroup><ItemGroup><Reference Include="Microsoft.Web.WebView2.WinForms"><HintPath>${path.join(app,'Microsoft.Web.WebView2.WinForms.dll')}</HintPath></Reference><Reference Include="Microsoft.Web.WebView2.Core"><HintPath>${path.join(app,'Microsoft.Web.WebView2.Core.dll')}</HintPath></Reference></ItemGroup></Project>`,'utf8');
 copyFileSync(path.join(root,'scripts/native/WebViewWindow.cs'),path.join(staging,'WebViewWindow.cs'));
 const emptyFeeds=mkdtempSync(path.join(tmpdir(),'codepath-empty-nuget-feed-'));const dotnet=path.join(dotnetRoot,'dotnet.exe');
 run(dotnet,['restore',uiProject,'--source',emptyFeeds,'-p:RestoreIgnoreFailedSources=true']);run(dotnet,['build',uiProject,'--no-restore','--configuration','Release','--output',app]);
 const files=tree(app),manifest=[...files].map(([name,bytes])=>({path:name,bytes:bytes.length,sha256:digest(bytes)}));
 const manifestBytes=Buffer.from(JSON.stringify(manifest,null,2)+'\n');writeFileSync(path.join(app,'MANIFEST.json'),manifestBytes,{flag:'wx'});
 const cs=path.join(staging,'Launcher.cs');writeFileSync(cs,readFileSync(path.join(root,'scripts/native/Launcher.cs'),'utf8').replace('__MANIFEST_SHA256__',digest(manifestBytes)),{flag:'wx'});
 const compiler=path.join(process.env.SystemRoot??'C:/Windows','Microsoft.NET/Framework64/v4.0.30319/csc.exe');if(!existsSync(compiler))throw new Error('Windows .NET Framework compiler is missing');
 const executable=path.join(app,'CodePath.exe');
 run(compiler,['/nologo','/target:winexe','/platform:x64','/optimize+','/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:System.Web.Extensions.dll','/out:'+executable,cs]);
 run(executable,['--verify-only'],app);run(executable,['--smoke'],app);
 const payload=tree(app),archive=path.join(output,'CodePath-windows.zip');
 // Snapshot ZIPs deliberately accept only project_snapshot/ entries. Keep that
 // boundary intact; application packages use the Windows archive implementation.
 const quote=value=>"'"+value.replaceAll("'","''")+"'";
 run('powershell.exe',['-NoProfile','-NonInteractive','-Command',`$ErrorActionPreference='Stop'; Compress-Archive -LiteralPath ${quote(app)} -DestinationPath ${quote(archive)} -CompressionLevel Optimal`],output);
 const source=packagedVersion(root);
 const report={sourceVersion:source.version,sourceCommit:source.commit,at:new Date().toISOString(),status:'embedded-webview2-desktop-preview-built-not-release-certified',serverOrigin,serverConnected:false,executable,archive,browserWindow:'embedded-webview2',browserRequirement:'Microsoft Edge WebView2 Runtime; Chrome not required',webView2SdkVersion:'1.0.4022.49',webView2SdkFiles:webViewFiles,dotnetRuntime:'8.0.34 bundled from installed runtime',restoreSources:'empty local directory; no packages downloaded',siteAssetsPackaged:true,standaloneWindowConfigured:true,nodeVersion:process.version,nodeLicenseSource:licenseSource,nodeLicenseSha256:digest(license),nodeSha256:digest(readFileSync(path.join(app,'node.exe'))),executableSha256:digest(readFileSync(executable)),archiveSha256:digest(readFileSync(archive)),payloadFiles:payload.size,payloadManifestVerified:true,startupSmokePassed:true,physicalInteractionTested:false,signed:false,includesModels:false,includesPrivateCredentials:false};
 writeFileSync(path.join(output,'WINDOWS_BUILD_REPORT.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(report,null,2));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
