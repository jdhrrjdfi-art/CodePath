import type {Profile} from '../domain/types';
import {learningForecast} from './forecast';
import {languageSkills,skillReport} from './skills';
import {courses} from '../content/catalog';
import {hasPreparedCourse} from '../content/prepared/catalog';
import {isSupplementaryCourse} from '../content/supplementary-courses';
import {courseProgress} from './course-progress';
import {topicFacts} from './dynamic';
import {chosenInterests} from '../content/supplementary-courses';
import {describeInterest} from '../content/interests';

export type ForecastPeriods={day:string;week:string;month:string};
export type ForecastAnalysis={signature:string;at:string;providerKind:'local'|'cloud';model?:string;periods?:ForecastPeriods;error?:string};
export function forecastPeriods(text:string):ForecastPeriods{
  let data;
  try{data=JSON.parse(text.trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,''));}catch{throw new Error('ИИ вернул неполный прогноз - попробуй обновить его');}
  if(!data||Array.isArray(data)||!['day','week','month'].every(key=>typeof data[key]==='string'&&data[key].trim().length>0&&data[key].length<=1200))throw new Error('ИИ вернул неполный прогноз - попробуй обновить его');
  return {day:data.day.trim(),week:data.week.trim(),month:data.month.trim()};
}
export function activeLearningProgram(profile:Profile,languageId:string,title?:string,kind?:'language'|'topic'){
  return Object.values(profile.dynamicLearning?.programs??{}).filter(program=>program.accepted&&(!kind||program.request.subject.kind===kind)&&(program.request.subject.key===languageId||(languageId.startsWith('custom:')&&program.request.subject.key==='custom-'+languageId.slice(7))||(title&&program.request.subject.title===title))&&(profile.aiSetup?.mode==='none'?program.providerKind==='prepared':program.providerKind!=='prepared')).sort((a,b)=>b.accepted!.at.localeCompare(a.accepted!.at)||b.createdAt.localeCompare(a.createdAt))[0];
}
export function selectedGuidedPrograms(profile:Profile){
  const selected=chosenInterests(profile.learningPreferences?.interests??[]);
  const ids=new Set(selected.flatMap(interest=>{
    const item=describeInterest(interest);
    const language=interest.kind==='language'?interest.languageId:interest.kind==='custom'?'custom:'+interest.id:item.key;
    const kind=interest.kind==='language'?'language':interest.kind==='custom'?interest.subjectKind:'topic';
    const program=activeLearningProgram(profile,language,item.title,kind);
    return program?[program.id]:[];
  }));
  return Object.values(profile.dynamicLearning?.programs??{}).filter(program=>program.accepted&&program.guide&&ids.has(program.id));
}
export function languageProgress(profile:Profile,languageId:string,title?:string,kind?:'language'|'topic'){
  const program=activeLearningProgram(profile,languageId,title,kind);
  let total=0,completed=0;
  if(program){const nodes=program.accepted!.curriculum.nodes;total=nodes.length;completed=nodes.filter(node=>program.progress[node.id]&&topicFacts(program.progress[node.id]).completed).length;}
  else if(profile.aiSetup?.mode==='none'&&hasPreparedCourse(languageId))total=10;
  else if(!profile.aiSetup||profile.aiSetup.mode==='none'){
    const course=courses.filter(course=>course.status==='available'&&!isSupplementaryCourse(course.id)&&course.languageIds.includes(languageId)).sort((a,b)=>a.languageIds.length-b.languageIds.length)[0];
    if(course){const data=courseProgress(profile,course.id);total=data.lessons.length;completed=data.completed.length;}
  }
  return {total,completed,percent:total?Math.round(completed/total*100):0};
}
export function forecastRequest(profile:Profile,languageId:string){
  const goal=profile.settings.forecastGoals?.[languageId];
  const stats=learningForecast(profile,languageId,goal?.daysPerWeek??3,new Date(),goal?.groupId);
  const facts=languageSkills(languageId).slice(0,30).map(skill=>{const report=skillReport(profile,skill);return {skillId:skill.id,passed:Math.min(1000,report.passed),independent:Math.min(1000,report.independent),assisted:Math.min(1000,report.assisted),difficulties:Math.min(1000,report.difficulties),evidenceIds:[]};});
  const summary={target:goal?.goal.slice(0,220),daysPerWeek:stats.days,minutesPerDay:stats.minutes,practiceDays28:stats.activeDays,checks28:stats.attempts,failures28:stats.failures,assisted28:stats.assisted,group:goal?.groupId?.slice(0,32),supplements:stats.supplements.map(item=>item.title.slice(0,35)).slice(0,2)};
  if(JSON.stringify(summary).length>600){summary.target=summary.target?.slice(0,100);summary.supplements=[];}
  return {consent:true,intent:'report',forecast:true,languageId,completedLessonIds:[],facts,
    goal:JSON.stringify(summary),
    question:'В поле text ответа помести JSON-объект с тремя строками day, week, month. В каждой опиши конкретный учебный результат, практику и закрепление: на следующий учебный день, за 7 дней и за 30 дней. Учитывай цель, язык, ритм, ошибки, подсказки и дополнительные занятия из goal и facts. Не обещай освоение, не выдумывай готовые курсы или фактические минуты. Если minutesPerDay=null, укажи условие по времени. recommendations оставь пустым массивом.'};
}
