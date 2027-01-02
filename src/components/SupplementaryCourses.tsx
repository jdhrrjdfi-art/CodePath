import { t } from '../i18n/locale';
import { ContinueLearning } from './ContinueLearning';
import { supplementaryForGroup } from '../content/supplementary-courses';
import {interestKey} from '../learning/preferences';
import type {LearningInterest} from '../domain/preferences';
import { InterestIcon } from './InterestIcon';
export function SupplementaryCourses({groupId,onboarding=false,concise=false,selected=[],onChange}:{groupId?:string;onboarding?:boolean;concise?:boolean;selected?:LearningInterest[];onChange?:(value:LearningInterest[])=>void}){
 return <section className="language-groups" aria-label={t('Другие курсы')}><h3>{t('Другие курсы')}</h3><div className={concise?"preferences-course-list":"language-group-grid"}>{supplementaryForGroup(groupId).map(item=>{
  const interest:LearningInterest=item.course?{kind:'course',courseId:item.course.id}:{kind:'custom',id:'supplement:'+item.id,subjectKind:'topic',title:item.title};
  const key=interestKey(interest),checked=selected.some(value=>interestKey(value)===key);
  const toggle = () => onChange?.(checked ? selected.filter(value => interestKey(value) !== key) : [...selected, interest]);
  if(concise&&onChange)return <button type="button" className="preferences-course" key={item.id} aria-pressed={checked} onClick={toggle}>
   <span aria-hidden="true"><InterestIcon interest={interest}/></span><strong>{item.title}</strong>
  </button>;
  if(onboarding)return <button type="button" className="language-choice-card supplementary-choice-card" data-motion-item key={item.id} aria-pressed={checked} onClick={toggle}>
    <div className="supplementary-choice-heading"><span aria-hidden="true"><InterestIcon interest={interest}/></span><h4>{item.title}</h4></div>
    <p>{item.description.replace(/\.+$/u,'')}</p>
  </button>;
  return <article className="language-choice-card supplementary-choice-card" data-motion-item key={item.id} role={onboarding?undefined:'group'} tabIndex={onboarding?-1:0} aria-keyshortcuts={onboarding?undefined:'Enter Space'} aria-label={onboarding?undefined:item.title} onClick={event=>{
   if(onboarding||(event.target as Element).closest('button,a,input,[role="button"]'))return;
   event.currentTarget.querySelector<HTMLButtonElement>('.card-progress > button')?.click();
  }} onKeyDown={event=>{
   if(!onboarding&&(event.key==='Enter'||event.key===' ')&&event.target===event.currentTarget){event.preventDefault();event.currentTarget.querySelector<HTMLButtonElement>('.card-progress > button')?.click();}
  }}><div className="supplementary-choice-heading"><span aria-hidden="true"><InterestIcon interest={interest}/></span><h4>{item.title}</h4></div><p>{item.description.replace(/\.+$/u,'')}</p>{onboarding?onChange&&<label className="interest-option choice-card"><input type="checkbox" aria-label={item.title} checked={checked} onChange={()=>onChange(checked?selected.filter(value=>interestKey(value)!==key):[...selected,interest])}/><span>{t('Выбрать курс')}</span></label>:<ContinueLearning cardAction courseId={item.course?.id} language="custom-language" title={item.title} subjectKind="topic" subjectKey={'course:'+item.id}/>}</article>;
 })}</div></section>;
}
