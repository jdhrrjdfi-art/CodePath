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
  if(!record(input)||!['dark','light'].includes(input.theme)||!Number.isFinite(input.fontSize)||input.fontSize<8||input.fontSize>48||typeof input.wordWrap!=='boolean')throw new Error('Некорректные настройки');
  const result=keys(input,['theme','interfaceLanguage','fontSize','wordWrap','forecastLanguage','forecastGoals']);
  if(record(input.workbench)&&input.workbench.version===1&&['study','columns'].includes(input.workbench.layout))result.workbench={version:1,layout:input.workbench.layout};
  if(input.editor)result.editor=keys(input.editor,['version','font','lineSpacing','tabSize','lineNumbers','minimap','activeLine','whitespace','ligatures','cursor','blink']);
  if(input.appearance){
    result.appearance=keys(input.appearance,['version','accent','motion','motionLevel','motionStyle','motionSpeed','background','typingStyle','typingSpeed']);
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
export function preservePrivateCode(local,remote){
  if(Array.isArray(remote))return remote.map((value,index)=>{
    const previous=Array.isArray(local)?record(value)&&(value.id||value.at)?local.find(item=>record(item)&&(value.id?item.id===value.id:item.at===value.at)):local[index]:undefined;
    return preservePrivateCode(previous,value);
  });
  if(!record(remote))return remote;
  if(remote.assessment==='execution'&&Array.isArray(remote.rows))return {...remote,error:remote.error===privateError&&typeof local?.error==='string'?local.error:remote.error,rows:remote.rows.map((row,index)=>({...row,actual:row.passed===false&&[privateOutput,privateOutput+' '].includes(row.actual)&&typeof local?.rows?.[index]?.actual==='string'&&local.rows[index].expected===row.expected&&local.rows[index].passed===false?local.rows[index].actual:row.actual}))};
  return Object.fromEntries(Object.entries(remote).map(([key,value])=>[key,key==='code'&&value===''&&typeof local?.[key]==='string'?local[key]:key==='feedback'&&remote.assessment==='model'&&value==='Разбор ИИ хранится на устройстве'&&typeof local?.feedback==='string'?local.feedback:preservePrivateCode(local?.[key],value)]));
}
