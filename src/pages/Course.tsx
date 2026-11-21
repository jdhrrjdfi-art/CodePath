import {t} from '../i18n/locale';
import {LanguageGroups} from '../components/LanguageGroups';
import {useLearning} from '../state/learning-context';
import {chosenInterests} from '../content/supplementary-courses';
import {describeInterest} from '../content/interests';
import {activeLearningProgram} from '../learning/ai-forecast';
import {ContinueLearning} from '../components/ContinueLearning';
import {preparedCourseId} from '../content/prepared/catalog';
export function Course(){
 const {profile}=useLearning();
 const options=chosenInterests(profile.learningPreferences?.interests??[]).map(interest=>({interest,item:describeInterest(interest)}));
 const ordered=[...options].sort((a,b)=>Number(b.interest.kind==='language'&&b.interest.languageId===profile.settings.forecastLanguage)-Number(a.interest.kind==='language'&&a.interest.languageId===profile.settings.forecastLanguage));
 const selection=profile.aiSetup?ordered.map(({interest,item})=>{const language=interest.kind==='language'?interest.languageId:'custom-language',kind=interest.kind==='language'?'language':interest.kind==='custom'?interest.subjectKind:'topic';return {language,kind,item,program:activeLearningProgram(profile,language,item.title,kind)};}).find(option=>option.program):undefined;
 const program=selection?.program;
 if(program?.accepted&&selection){
  const curriculum=program.accepted.curriculum;
  return <div className="course-page"><section className="simple-program panel" aria-label={t('Учебная программа')}><p className="eyebrow">{selection.item.title}</p><h1>{curriculum.title}</h1><ol className="program-outline">{curriculum.nodes.map((node,index)=><li key={node.id}><a href={program.providerKind==='prepared'?'#/prepared/'+preparedCourseId+'/'+node.id:'#/studio/'+program.id+'/'+node.id}><span>{index+1}</span>{node.title}</a></li>)}</ol><ContinueLearning language={selection.language} title={selection.item.title} subjectKind={selection.kind} subjectKey={program.request.subject.key}/></section><SavedHistory/><LanguageGroups/></div>;
 }
 return <div className="course-page"><div className="page-intro"><p className="eyebrow">{t('ВАШ ПУТЬ В КОД')}</p><h1>{t('С чего начнём')}<span className="accent course-intro-question">?</span></h1><p>{t('Выбери язык или предмет для своей программы')}</p></div><SavedHistory/><LanguageGroups/></div>;
}

function SavedHistory(){
 const {profile}=useLearning();
 const programs=Object.values(profile.dynamicLearning?.programs??{}).filter(item=>item.providerKind!=='prepared').sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 if(!programs.length)return null;
 return <section className="simple-program panel" aria-label={t('История обучения')}><h2>{t('История обучения')}</h2><ul>{programs.map(item=><li key={item.id}><a href={'#/studio/'+item.id}>{item.accepted?.curriculum.title ?? item.proposal.title}</a></li>)}</ul></section>;
}
