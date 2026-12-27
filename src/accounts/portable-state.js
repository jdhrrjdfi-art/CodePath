const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const keys=(input,names)=>record(input)?Object.fromEntries(names.filter(name=>input[name]!==undefined).map(name=>[name,input[name]])):{};
export function checkedJson(value){
  const text=JSON.stringify(value);
  if(typeof text!=='string'||text.length>1800000)throw new Error('Данные слишком большие');
  let count=0;
  function visit(item,depth){
    if(++count>100000||depth>60)throw new Error('Некорректная структура данных');
    if(item&&typeof item==='object')for(const [key,value]of Object.entries(item)){
      if(['__proto__','constructor','prototype'].includes(key))throw new Error('Некорректная структура данных');
      visit(value,depth+1);
    }
  }
  const result=JSON.parse(text);visit(result,0);return result;
}
export function portableSettings(input){
  if(!record(input)||!['dark','light','system'].includes(input.theme)||!Number.isFinite(input.fontSize)||input.fontSize<8||input.fontSize>48||typeof input.wordWrap!=='boolean')throw new Error('Некорректные настройки');
  const result=keys(input,['theme','interfaceLanguage','fontSize','wordWrap','forecastLanguage','forecastGoals']);
  for(const key of ['dismissedSuggestions','exploredFeatures']){
    const values=input[key];
    if(Array.isArray(values)&&values.length<=64&&values.every(value=>typeof value==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(value)))result[key]=[...new Set(values)];
  }
  for(const key of ['recommendationHistory','dismissedRecommendations']){
    const values=input[key];
    if(Array.isArray(values)&&values.length<=128&&values.every(value=>typeof value==='string'&&/^[a-z0-9][a-z0-9:_/.-]{0,199}$/i.test(value)))result[key]=[...new Set(values)].slice(-128);
  }
  if(['auto','step-by-step','examples','concise'].includes(input.studyStyle))result.studyStyle=input.studyStyle;
  if([0,5,15,30].includes(input.lessonMinutes))result.lessonMinutes=input.lessonMinutes;
  if(record(input.workbench)&&input.workbench.version===1&&['study','columns'].includes(input.workbench.layout))result.workbench={version:1,layout:input.workbench.layout};
  if(input.editor)result.editor=keys(input.editor,['version','font','lineSpacing','tabSize','lineNumbers','minimap','activeLine','whitespace','ligatures','cursor','blink']);
  if(input.appearance){
    result.appearance=keys(input.appearance,['version','accent','motion','motionLevel','motionStyle','motionSpeed','background','typingStyle','typingSpeed']);
    const customAccent=input.appearance.customAccent;
    if(typeof customAccent==='string'&&/^#[0-9a-f]{6}$/i.test(customAccent))result.appearance.customAccent=customAccent;
    if(typeof input.appearance.snow==='boolean')result.appearance.snow=input.appearance.snow;
    result.appearance.typography=keys(input.appearance.typography,['font','headingFont','bodyWeight','headingWeight']);
    result.appearance.sounds=keys(input.appearance.sounds,['enabled','volume','preset','learning','interactions']);
  }
  return checkedJson(result);
}
export const profileStateKeys=['selectedCourseId','learningPreferences','onboardingDraft','languageLearning','dynamicLearning','exerciseVariants','activeLearningSeconds'];
const privateOutput='Вывод хранится на устройстве';
const privateError='Ошибка выполнения; подробности остались на устройстве';
export function portableState(profile){
  const state=checkedJson({settings:portableSettings(profile.settings),...keys(profile,profileStateKeys)});
  function clean(item){
    if(Array.isArray(item))return item.map(clean);
    if(!record(item))return item;
    if(item.assessment==='execution'&&Array.isArray(item.rows))return {...item,error:typeof item.error==='string'?privateError:item.error,rows:item.rows.map(row=>({...row,actual:row.actual!==null&&row.passed===false?(row.expected===privateOutput?privateOutput+' ':privateOutput):row.actual}))};
    const result={};
    for(const [key,value]of Object.entries(item))result[key]=key==='code'&&typeof item.at==='string'?'':key==='feedback'&&item.assessment==='model'?'Разбор ИИ хранится на устройстве':clean(value);
    return result;
  }
  return checkedJson(clean(state));
}
const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const canonical=value=>Array.isArray(value)?value.map(canonical):isRecord(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const same=(left,right)=>JSON.stringify(canonical(left))===JSON.stringify(canonical(right));
export function mergePortableStates(base,local,cloud){
  const conflicts=[];
  function merge(path,b,l,c,hasBase,hasLocal,hasCloud){
    if(hasLocal===hasCloud&&(!hasLocal||same(l,c)))return {present:hasLocal,value:l};
    if(['settings.recommendationHistory','settings.dismissedRecommendations'].includes(path)&&Array.isArray(l)&&Array.isArray(c)&&l.every(value=>typeof value==='string')&&c.every(value=>typeof value==='string'))return {present:true,value:[...new Set([...l,...c])].slice(-128)};
    // An unchanged side also acknowledges a deletion on the other side.
    if(hasBase===hasLocal&&(!hasBase||same(l,b)))return {present:hasCloud,value:c};
    if(hasBase===hasCloud&&(!hasBase||same(c,b)))return {present:hasLocal,value:l};
    // These are capped histories of features, not replacement preferences.
    // Keep agreed old entries first so the cap cannot evict a new discovery
    // in favour of older entries repeated by the other device.
    if((path==='settings.exploredFeatures'||path==='settings.dismissedSuggestions')&&Array.isArray(l)&&Array.isArray(c)){
      const before=new Set(Array.isArray(b)?b:[]),localItems=new Set(l),cloudItems=new Set(c);
      const retained=[...before].filter(id=>localItems.has(id)&&cloudItems.has(id));
      const additions=[...new Set([...l,...c])].filter(id=>!before.has(id));
      return {present:true,value:[...retained,...additions].slice(-64)};
    }
    // Recurse only when both edits are records. Removing or clearing a record
    // while the other device edits it is one conflict, not an invented {}.
    if(isRecord(l)&&isRecord(c)&&(!hasBase||isRecord(b))){
      const result={};
      const keys=new Set([...Object.keys(isRecord(b)?b:{}),...Object.keys(isRecord(l)?l:{}),...Object.keys(isRecord(c)?c:{})]);
      for(const key of keys){
        const item=merge(path?path+'.'+key:key,b?.[key],l?.[key],c?.[key],isRecord(b)&&Object.hasOwn(b,key),isRecord(l)&&Object.hasOwn(l,key),isRecord(c)&&Object.hasOwn(c,key));
        if(item.present)result[key]=item.value;
      }
      return {present:true,value:result};
    }
    conflicts.push({path,base:b,local:l,cloud:c,basePresent:hasBase,localPresent:hasLocal,cloudPresent:hasCloud});
    return {present:hasLocal,value:l};
  }
  const merged=merge('',base,local,cloud,base!==undefined,local!==undefined,cloud!==undefined).value;
  return {state:checkedJson(merged),conflicts};
}
export function reconcileLegacyPortableState(local,cloud,localRevision,cloudRevision){
  const comparison=mergePortableStates(undefined,local,cloud);
  const sameSnapshot=same(local,cloud),localNewer=Number.isSafeInteger(localRevision)&&Number.isSafeInteger(cloudRevision)&&localRevision>cloudRevision;
  return {state:localNewer?local:cloud,conflicts:comparison.conflicts,pending:!sameSnapshot&&localNewer};
}
export function preservePrivateCode(local,remote){
  if(Array.isArray(remote))return remote.map((value,index)=>{
    const previous=Array.isArray(local)?record(value)&&(value.id||value.at)?local.find(item=>record(item)&&(value.id?item.id===value.id:item.at===value.at)):local[index]:undefined;
    return preservePrivateCode(previous,value);
  });
  if(!record(remote))return remote;
  if(remote.assessment==='execution'&&Array.isArray(remote.rows))return {...remote,error:remote.error===privateError&&typeof local?.error==='string'?local.error:remote.error,rows:remote.rows.map((row,index)=>({...row,actual:row.passed===false&&[privateOutput,privateOutput+' '].includes(row.actual)&&typeof local?.rows?.[index]?.actual==='string'&&local.rows[index].expected===row.expected&&local.rows[index].passed===false?local.rows[index].actual:row.actual}))};
  return Object.fromEntries(Object.entries(remote).map(([key,value])=>[key,key==='code'&&value===''&&typeof local?.[key]==='string'?local[key]:key==='feedback'&&remote.assessment==='model'&&value==='Разбор ИИ хранится на устройстве'&&typeof local?.feedback==='string'?local.feedback:preservePrivateCode(local?.[key],value)]));
}
