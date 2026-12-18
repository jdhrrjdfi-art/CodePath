import type { Profile } from '../domain/types';
import type { LearningRequest } from '../domain/dynamic';
import { normalizedLanguage } from '../content/execution-contract.mjs';
import { courses, lessonCatalog } from '../content/catalog';
import { practicePace, studyFacts } from './dynamic-memory';

type Subject = LearningRequest['subject'];

// Legacy cards used both 'javascript' and 'language:javascript', or the
// course title in place of a language. Only normalise explicit language IDs.
export function learningSubject(input: Subject): Subject {
  if(input.kind!=='language') return input;
  const language=normalizedLanguage(input.key.replace(/^language:/,''));
  if(language.known) return {...input,key:language.id,title:language.title};
  return {...input,key:input.key.replace(/^custom-([0-9a-f-]{36})$/i,'custom:$1').slice(0,100)};
}

export function planContext(profile:Profile, subject:Subject) {
  const language=subject.key;
  const goal=profile.languageLearning?.[language]?.goal;
  const saved=profile.settings.forecastGoals?.[language];
  const previous=Object.values(profile.dynamicLearning?.programs??{})
    .filter(item=>item.accepted && item.request.subject.kind===subject.kind && learningSubject(item.request.subject).key===language)
    .sort((a,b)=>Date.parse(b.accepted!.at)-Date.parse(a.accepted!.at))[0];
  const topics=previous?.personalization?.enabled ? studyFacts(previous,profile.dynamicLearning).topics.slice(-3) : [];
  const history=profile.attempts.filter(item=>{
    const courseId=item.courseId??lessonCatalog.find(lesson=>lesson.id===item.lessonId)?.courseId;
    return subject.kind==='language' ? courses.find(course=>course.id===courseId)?.languageIds.includes(language)
      : language==='course:'+courseId;
  }).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)).slice(-8);
  const recentResults=history.map(item=>({lesson:item.lessonId,passed:item.passed,assisted:Boolean(item.assistance?.hintLevel||item.assistance?.solutionViewedAt||item.assistance?.relatedSolutionViewedAt)}));
  const latest=topics.at(-1);
  const struggling=latest ? latest.quizMistakes>=2 || latest.attempts-latest.passed>=2 || latest.helpUsed
    : recentResults.slice(-3).filter(item=>!item.passed||item.assisted).length>=2;
  const independent=latest?.independent??recentResults.filter(item=>item.passed&&!item.assisted).length;
  const experience=previous?.request.level??profile.learningPreferences?.experience??'beginner';
  const level:LearningRequest['level']=experience==='beginner'&&independent>=4&&!struggling?'familiar':experience;
  const style:LearningRequest['style']=profile.settings.studyStyle && profile.settings.studyStyle!=='auto' ? profile.settings.studyStyle : struggling?'step-by-step':previous?.request.style??'examples';
  const activeDays=new Set(history.map(item=>item.at.slice(0,10))).size;
  const evidence={targetMinutesPerLesson:profile.settings.lessonMinutes||undefined,recentResults,activeDays,pace:previous?practicePace(previous)||undefined:undefined,goalKind:goal?.kind,daysPerWeek:saved?.daysPerWeek,dailyGoal:profile.learningPreferences?.dailyGoal,
    topics:topics.map(({title,attempts,passed,quizMistakes,independent,errors})=>({title:title.slice(0,60),attempts,passed,quizMistakes,independent,error:errors.at(-1)?.slice(0,60)}))};
  while(JSON.stringify(evidence).length>1000 && recentResults.length)recentResults.shift();
  while(JSON.stringify(evidence).length>1000 && evidence.topics.length)evidence.topics.shift();
  return {level,style,goal:(saved?.goal.trim()||goal?.description.trim()||previous?.request.goal||subject.title).slice(0,600),revisionNote:JSON.stringify(evidence)};
}
