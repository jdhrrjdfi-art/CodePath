// Shared names and formats; image names and compiler commands stay server-side.
export const executionLanguages = Object.freeze([
  ['python','Python','py'], ['javascript','JavaScript','js'], ['typescript','TypeScript','ts'],
  ['cpp','C++','cpp'], ['c','C','c'], ['csharp','C#','cs'], ['java','Java','java'],
  ['kotlin','Kotlin','kt'], ['swift','Swift','swift'], ['dart','Dart','dart'], ['go','Go','go'],
  ['rust','Rust','rs'], ['php','PHP','php'], ['ruby','Ruby','rb'], ['r','R','r'],
  ['julia','Julia','jl'], ['lua','Lua','lua'], ['bash','Bash','sh'], ['haskell','Haskell','hs'], ['elixir','Elixir','exs'],
].map(([id,title,extension]) => Object.freeze({id,title,extension,entry:id==='java'?'Main.java':id==='csharp'?'Program.cs':'main.'+extension})));
const aliases = { 'c++':'cpp','c#':'csharp','js':'javascript','ts':'typescript','py':'python','golang':'go','shell':'bash','sh':'bash','c sharp':'csharp' };
export function normalizedLanguage(value) {
  const name = String(value ?? '').normalize('NFKC').trim().replace(/\s+/g,' ');
  const key = name.toLowerCase();
  const known = executionLanguages.find(item => item.id === (Object.hasOwn(aliases,key) ? aliases[key] : key) || item.title.toLowerCase() === key);
  return known ? { id:known.id,title:known.title,known:true } : { id:key,title:name,known:false };
}
export function executionPath(value) {
  if(typeof value!=='string'||value.length>160||!value||!/^[-A-Za-z0-9_./]+$/.test(value)||value.split('/').some(part=>!part||part==='.'||part==='..'))throw new Error('Invalid relative source path');
  return value;
}
export function validateExecution(input) {
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['language','files','entry','stdin','folders'].includes(key)))throw new Error('Invalid execution request');
  if(!executionLanguages.some(item=>item.id===input.language))throw new Error('Runtime is not installed for this language');
  const {files,entry,stdin='',folders=[]}=input;
  if(!files||typeof files!=='object'||Array.isArray(files)||typeof stdin!=='string'||stdin.length>16000)throw new Error('Invalid project input');
  const entries=Object.entries(files);
  if(!entries.length||entries.length>80||entries.some(([name,source])=>!executionPath(name)||typeof source!=='string'||source.length>100000)||entries.reduce((n,[,s])=>n+s.length,0)>500000)throw new Error('Project source limit exceeded');
  executionPath(entry);
  if(!Array.isArray(folders)||folders.length>80||new Set(folders).size!==folders.length||folders.some(folder=>!executionPath(folder)||Object.hasOwn(files,folder)||Object.keys(files).some(name=>folder.startsWith(name+'/'))))throw new Error('Invalid project folders');
  if(!Object.hasOwn(files,entry)||entries.some(([name])=>entries.some(([other])=>other.startsWith(name+'/'))))throw new Error('Invalid entry or conflicting source paths');
  return {language:input.language,files:Object.fromEntries(entries),entry,stdin,folders:[...folders]};
}
