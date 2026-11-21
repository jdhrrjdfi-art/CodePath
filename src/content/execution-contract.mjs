// Shared names and formats; image names and compiler commands stay server-side.
export const executionLanguages = Object.freeze([
  ['python','Python','py'], ['javascript','JavaScript','js'], ['typescript','TypeScript','ts'],
  ['c','C','c'], ['cpp','C++','cpp'], ['csharp','C#','cs'], ['java','Java','java'],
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
export function isNodeLanguage(subject) {
  return subject?.kind === 'language' && ['javascript', 'typescript'].includes(normalizedLanguage(subject.title).id);
}
const browserApi = /\b(?:document|window)\s*(?:\?\.|\.|\[)|\b(?:querySelector(?:All)?|getElementById|createElement)\b/i;
export function requiresBrowserApi(outcome) {
  return browserApi.test(outcome) || (/\baddEventListener\b/i.test(outcome) && !/\bEventTarget\b/.test(outcome));
}

// Plan outcomes can describe a browser dependency without naming its API.
export function requiresBrowserPractice(outcome) {
  if (requiresBrowserApi(outcome)) return true;
  const pageAction = /(?:клик[а-яё]*|нажат[а-яё]*)\s+по\s+(?:(?:html[- ]?)?элемент|кнопк)|(?:отправ[а-яё]*|событи[а-яё]*\s+['"`]?submit['"`]?)\s+(?:веб[- ]?)?форм|\b(?:click(?:ing)?\s+(?:(?:on\s+)?(?:a|the)\s+)?(?:button|element)|submit(?:ting)?\s+(?:(?:a|the)\s+)?(?:html\s+)?form)\b/iu;
  const browserImplementation = /(?:созда[а-яё]*|обработ[а-яё]*|регистрир[а-яё]*|переда[а-яё]*)\s+(?:[а-яё]+\s+){0,3}(?:событи|обработчик|слушател)[^.!?]*\sв браузере|\b(?:creat\w*|handl\w*|register\w*|pass\w*)\b[^.!?]*\b(?:event|listener)\b[^.!?]*\bin (?:a |the )?browser\b/iu;
  const browserEvent = /(?:браузерн[а-яё]*\s+событи|событи[ея]\s+браузера|event\s+(?:from|in)\s+(?:the\s+)?browser|browser\s+event)/iu;
  const browserNodeMutation = /(?:получ[а-яё]*|измен[а-яё]*|добав[а-яё]*|удал[а-яё]*)[^.!?]{0,100}(?:узл[а-яё]*\s+в\s+DOM|обработчик[а-яё]*\s+на\s+(?:один\s+)?элемент[а-яё]*)/iu;
  const browserElementWork = /(?:созда[а-яё]*|получ[а-яё]*|измен[а-яё]*)\s+(?:(?:html[- ]?)?элемент[а-яё]*\s+DOM|(?:веб[- ]?)?форм[а-яё]*|(?:html[- ]?)?элемент[а-яё]*\s+input)|созда[а-яё]*\s+элемент[а-яё]*\s+и\s+обработчик|(?:созда[а-яё]*|привяз[а-яё]*)[^.!?]{0,90}обработчик[а-яё]*[^.!?]{0,40}\sк\s+(?:нему|элемент[а-яё]*)|(?:меня[а-яё]*|измен[а-яё]*)[^.!?]{0,70}стил[а-яё]*\s+при\s+(?:наведени[а-яё]*|уходе\s+мыши)/iu;
  const simulation = /симуляц|имитир|обычн[а-яё]*\s+объект|тестов[а-яё]*\s+объект|\b(?:simulat\w*|plain object|sample object)\b/iu;
  const implicitDispatch = /(?:сгенерир[а-яё]*\s+(?:прост[а-яё]*\s+)?событи|вызыва[а-яё]*\s+при\s+возникновени[а-яё]*\s+событи|\b(?:generate\s+an?\s+event|called\s+when\s+an?\s+event\s+occurs?)\b)/iu;
  const explicitLocalEvent = /(?:объект[а-яё]*\s+событи|\b(?:event\s+object|EventEmitter|\.emit\s*\()\b)/iu;
  return browserImplementation.test(outcome) || browserNodeMutation.test(outcome) || (browserElementWork.test(outcome) && !simulation.test(outcome)) || (browserEvent.test(outcome) && !simulation.test(outcome)) ||
    (pageAction.test(outcome) && !simulation.test(outcome)) || (implicitDispatch.test(outcome) && !simulation.test(outcome) && !explicitLocalEvent.test(outcome));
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
