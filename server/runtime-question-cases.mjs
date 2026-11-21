import {createHash,randomInt} from 'node:crypto';
import {inspectRuntimeQuestionPrograms} from './choice-code-pool.mjs';
const key=record=>JSON.stringify([record.code.replaceAll('\r\n','\n').trimEnd(),record.stdin]);
export const hasAssistantMarker=source=>/<\/?think>|<\|(?:im_start|im_end|endoftext|fim_prefix|fim_suffix)\|>/.test(source);
function partition(language,records){
 const groups=new Map(),broken=[];
 for(const record of records){
  if(record.status==='error'){broken.push(record);continue;}
  if(!groups.has(record.stdout))groups.set(record.stdout,[]);
  groups.get(record.stdout).push(record);
 }
 return {kind:'runtime-cases-v1',language,groups:[...groups].map(([stdout,programs])=>({stdout,programs})),broken};
}
export async function inspectRuntimeCases(cases,language,execute,signal){
 signal.throwIfAborted();
 if(!Array.isArray(cases)||cases.length<1||cases.length>12||cases.some(item=>!item||Object.keys(item).sort().join(',')!=='code,stdin'||typeof item.code!=='string'||!item.code.trim()||item.code.length>300||typeof item.stdin!=='string'||item.stdin.length>1000))throw new Error('Invalid bounded source/input cases');
 const unique=[...new Map(cases.map(item=>[key(item),item])).values()],records=new Array(unique.length);
 const controller=new AbortController(),active=AbortSignal.any([signal,controller.signal]);let next=0;
 const inspect=async()=>{while(next<unique.length){
  active.throwIfAborted();const index=next++,item=unique[index];
  const pool=await inspectRuntimeQuestionPrograms([item.code],language,execute,active,{stdin:item.stdin});
  const record=pool.groups[0]?.programs[0]??pool.broken[0];
  if(!record)throw new Error('Missing independently checked case');
  records[index]={...record,stdin:item.stdin,id:createHash('sha256').update(key(item)).digest('hex')};
 }};
 const workers=[inspect(),inspect()];
 try{await Promise.all(workers);}catch(error){controller.abort(error);await Promise.allSettled(workers);throw error;}
 finally{controller.abort();}
 return partition(language,records);
}
export function mergeRuntimeCasePools(pools){
 if(!Array.isArray(pools)||!pools.length||pools.length>12||pools.some(pool=>pool.kind!=='runtime-cases-v1'||pool.language!==pools[0].language))throw new Error('Incompatible source/input pools');
 const records=new Map();
 for(const record of pools.flatMap(pool=>[...pool.groups.flatMap(group=>group.programs),...pool.broken])){
  const identity=key(record),previous=records.get(identity);
  if(previous&&(previous.status!==record.status||previous.stdout!==record.stdout))throw new Error('Case changed its observed result');
  records.set(identity,record);
 }
 if(records.size>12)throw new Error('Case budget exceeded');
 return partition(pools[0].language,[...records.values()]);
}
function mix(values,correct){
 const order=values.map((_,index)=>index);
 for(let index=order.length-1;index>0;index--){const other=randomInt(index+1);[order[index],order[other]]=[order[other],order[index]];}
 return {values:order.map(index=>values[index]),answers:order.flatMap((index,position)=>correct.includes(index)?[position]:[])};
}
export function sourceErrorPool(pool){
 const records=pool.groups.flatMap(group=>group.programs),workingSources=new Set(records.map(record=>record.code.replaceAll('\r\n','\n').trimEnd())),inputs=new Set(records.map(record=>record.stdin));
 return {...pool,broken:pool.broken.filter(record=>!hasAssistantMarker(record.code)&&!workingSources.has(record.code.replaceAll('\r\n','\n').trimEnd())&&inputs.has(record.stdin))};
}
export function selectRuntimeCaseQuestions(pool,{allowBehavioral=false}={}){
 if(pool.kind!=='runtime-cases-v1')throw new Error('Expected source/input cases');
 const groups=pool.groups.filter(group=>group.stdout.trim()&&group.programs.length);
 if(groups.length<3||!pool.broken.length&&!allowBehavioral)throw new Error('Need three observed case outputs and an actual error');
 const [a,b,c]=groups,first=a.programs[0],second=b.programs[0],third=c.programs[0];
 const single=mix([a.stdout,b.stdout,c.stdout],[0]);
 const multiple=mix([{case:first,stdout:a.stdout},{case:second,stdout:b.stdout},{case:first,stdout:b.stdout},{case:second,stdout:a.stdout}],[0,1]);
 const find=pool.broken.length?mix([{case:second},{case:third},{case:pool.broken[0]}],[2]):mix([{case:first,expected:a.stdout},{case:second,expected:b.stdout},{case:third,expected:a.stdout}],[2]);
 return {single:{case:first,outputs:single.values,answer:single.answers[0]},multiple:{pairs:multiple.values,answers:multiple.answers},findError:{cases:find.values.map(item=>item.case),answer:find.answers[0],...(pool.broken.length?{mode:'runtime',diagnostic:pool.broken[0].diagnostic}:{mode:'behavioral',expectations:find.values.map(item=>item.expected)})}};
}

// A topic description is not a selectable exercise question.
export function questionStemMatches(role,text){
 if(!['single','multiple','find'].includes(role))return true;
 if(typeof text!=='string'||!/(как|котор|что|выбер|укаж|определ|which|what|choose|select|determine)/iu.test(text))return false;
 const targets={single:/(вывод|вывед|напечат|результат|output|print)/iu,multiple:/(пар|соответств|pair|match)/iu,find:/(ошиб|сбо|не\s+работ|error|fail|defect|broken)/iu};
 return targets[role].test(text);
}
