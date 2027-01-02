import { executionLanguages, executionPath, normalizedLanguage } from './execution-contract.mjs';
export function projectLanguage(project){
  const id=project.language??'python',known=executionLanguages.find(item=>item.id===id);
  if(known)return {...known,custom:false};
  if(typeof id!=='string'||!id.startsWith('custom:')||typeof project.languageTitle!=='string'||!project.languageTitle.trim()||project.languageTitle.length>150||/[\x00-\x1f\x7f]/.test(project.languageTitle))throw Error('Invalid project language');
  const normalized=normalizedLanguage(project.languageTitle);
  if(normalized.known||id!=='custom:'+normalized.id)throw Error('Invalid custom project language');
  return {id,title:normalized.title,extension:null,entry:'main.txt',custom:true};
}
export function checkedProject(value){
  if(!value||typeof value!=='object'||typeof value.id!=='string'||!/^[A-Za-z0-9-]{1,80}$/.test(value.id)||typeof value.name!=='string'||!value.name.trim()||value.name.length>80||typeof value.stdin!=='string'||value.stdin.length>16000||!Array.isArray(value.folders)||value.folders.length>80||!value.files||typeof value.files!=='object'||Array.isArray(value.files))throw new Error('Invalid project');
  const format=projectLanguage(value);
  const entries=Object.entries(value.files);
  if(!entries.length||entries.length>80||entries.some(([p,s])=>!executionPath(p)||typeof s!=='string'||s.length>100000)||entries.reduce((n,[,s])=>n+s.length,0)>500000||!executionPath(value.entry)||format.extension&&!value.entry.endsWith('.'+format.extension)||!Object.hasOwn(value.files,value.entry))throw new Error('Invalid project files');
  value.folders.forEach(executionPath);
  const paths=[...value.folders,...Object.keys(value.files)];
  if(new Set(value.folders).size!==value.folders.length||entries.some(([name])=>value.folders.includes(name)||paths.some(p=>p.startsWith(name+'/'))))throw new Error('Conflicting project paths');
  return {id:value.id,name:value.name.trim(),...(value.language?{language:format.id}:{}),...(format.custom?{languageTitle:format.title}:{}),entry:value.entry,files:Object.fromEntries(entries),folders:[...value.folders],stdin:value.stdin};
}
const MAX_PROJECTS=20;
export class ProjectMergeCapacityError extends Error {
  constructor(additionalSlots){
    super('Merged projects exceed library capacity');
    this.name='ProjectMergeCapacityError';
    this.additionalSlots=additionalSlots;
  }
}
export function checkedProjectLibrary(value){
  if(!value||value.version!==1||!Number.isSafeInteger(value.revision)||value.revision<0||!Array.isArray(value.projects)||value.projects.length>MAX_PROJECTS)throw new Error('Invalid project library');
  const projects=value.projects.map(checkedProject);
  if(new Set(projects.map(p=>p.id)).size!==projects.length||JSON.stringify(projects).length>2000000)throw new Error('Project library limit exceeded');
  return {version:1,revision:value.revision,projects};
}
export const projectSignature=project=>project?JSON.stringify([project.name,project.language??'python',project.languageTitle??null,project.entry,project.stdin,[...project.folders].sort(),Object.entries(project.files).sort(([a],[b])=>a<b?-1:a>b?1:0)]):null;
export function mergeProjectLibraries(base,local,remote,newId){
  base=checkedProjectLibrary(base);local=checkedProjectLibrary(local);remote=checkedProjectLibrary(remote);
  const byId=library=>new Map(library.projects.map(p=>[p.id,p]));
  const before=byId(base),mine=byId(local),theirs=byId(remote),projects=[],copies=new Set();let conflicts=0;
  for(const id of new Set([...before.keys(),...mine.keys(),...theirs.keys()])){
    if(copies.has(id))continue; // A previously accepted remote copy was already included in its original position.
    const old=before.get(id),left=mine.get(id),right=theirs.get(id);
    const a=projectSignature(left),b=projectSignature(right),original=projectSignature(old);
    if(a===b){if(left)projects.push(left);}
    else if(a===original){if(right)projects.push(right);}
    else if(b===original){if(left)projects.push(left);}
    else if(!left||!right){projects.push(left??right);conflicts++;}
    else{
      const copy={...left,name:left.name.slice(0,55)+' (conflict copy)'},stem=newId(id);
      // Reuse only an equivalent remote-only copy. Never overwrite an edited
      // copy or absorb a project that was already in this client's history.
      let serial=0,copyId=stem;
      while(before.has(copyId)||mine.has(copyId)||theirs.has(copyId)||copies.has(copyId)){
        const candidate=theirs.get(copyId);
        if(candidate&&!before.has(copyId)&&!mine.has(copyId)&&!copies.has(copyId)&&projectSignature(candidate)===projectSignature(copy))break;
        copyId=stem+'-'+(++serial);
      }
      copies.add(copyId);
      projects.push(right,theirs.get(copyId)??{...copy,id:copyId});conflicts++;
    }
  }
  // Never publish a partial merge or overwrite either version to fit the limit.
  if(projects.length>MAX_PROJECTS)throw new ProjectMergeCapacityError(projects.length-MAX_PROJECTS);
  return {library:checkedProjectLibrary({version:1,revision:local.revision,projects}),conflicts};
}

// The copy ID must survive a lost write response and a full browser restart.
// Hash project IDs, never source code. The suffix loop above handles occupied IDs.
export async function mergeProjectLibrariesForSync(base,local,remote){
  const ids=new Map();
  if(globalThis.crypto?.subtle){
    await Promise.all(local.projects.map(async ({id})=>{
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id));
      ids.set(id,'conflict-'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join(''));
    }));
  }
  return mergeProjectLibraries(base,local,remote,id=>ids.get(id)??crypto.randomUUID());
}
