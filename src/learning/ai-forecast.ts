import type {Profile} from '../domain/types';
import {learningForecast} from './forecast';
import {languageSkills,skillReport} from './skills';
import {courses} from '../content/catalog';
import {courseProgress} from './course-progress';
import {topicFacts} from './dynamic';

export type ForecastPeriods={day:string;week:string;month:string};
export type ForecastAnalysis={signature:string;at:string;providerKind:'local'|'cloud';model?:string;periods?:ForecastPeriods;error?:string};
export function forecastPeriods(text:string):ForecastPeriods{
  let data;
  try{data=JSON.parse(text.trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,''));}catch{throw new Error('ИИ вернул неполный прогноз - попробуй обновить его');}
  if(!data||Array.isArray(data)||!['day','week','month'].every(key=>typeof data[key]==='string'&&data[key].trim().length>0&&data[key].length<=1200))throw new Error('ИИ вернул неполный прогноз - попробуй обновить его');
  return {day:data.day.trim(),week:data.week.trim(),month:data.month.trim()};
}
export function languageProgress(profile:Profile,languageId:string){
  let total=0,completed=0;
  for(const course of courses.filter(course=>course.status==='available'&&course.languageIds.includes(languageId))){const data=courseProgress(profile,course.id);total+=data.lessons.length;completed+=data.completed.length;}
  for(const program of Object.values(profile.dynamicLearning?.programs??{})){
    if(program.request.subject.kind!=='language'||program.request.subject.key!==languageId)continue;
    const nodes=program.accepted?.curriculum.nodes??program.proposal.nodes;
    total+=nodes.length;completed+=nodes.filter(node=>program.progress[node.id]&&topicFacts(program.progress[node.id]).completed).length;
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
