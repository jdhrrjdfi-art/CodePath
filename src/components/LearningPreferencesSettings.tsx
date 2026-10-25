import {t} from '../i18n/locale';
import {useEffect,useState} from 'react';
import {Check,ChevronDown} from 'lucide-react';
import {useLearning} from '../state/learning-context';
import {chosenInterests} from '../content/supplementary-courses';
import {describeInterest} from '../content/interests';
import {languages} from '../content/catalog';
import {dailyGoalLabel} from '../learning/preferences';
import {InterestPicker} from './InterestPicker';
import {LanguageGroupChoices} from './LanguageGroupChoices';
import {DailyGoalPicker,goalDraft,goalFromDraft} from './DailyGoalPicker';
import {AiSetup} from './AiSetup';
import {AiConsentControl} from './TutorPanel';
import {Select} from './Select';
import {Button,SectionTitle} from './ui';
import {Sheet} from './Sheet';
import type {AiSetupChoice} from '../domain/preferences';
import type {Profile} from '../domain/types';

type Step='groups'|'languages'|'goal'|'ai';
export function LearningPreferencesSettings(){
  const {profile,savePreferences,saveAiSetup,saveState,updateSettings}=useLearning();
  const saved=profile.learningPreferences?{...profile.learningPreferences,interests:chosenInterests(profile.learningPreferences.interests)}:undefined;
  const [open,setOpen]=useState(false),[step,setStep]=useState<Step|null>(null);
  const [interests,setInterests]=useState(saved?.interests??[]),[goal,setGoal]=useState(()=>goalDraft(saved?.dailyGoal));
  const [goals,setGoals]=useState<NonNullable<Profile['settings']['forecastGoals']>>(profile.settings.forecastGoals??{});
  const [group,setGroup]=useState('all'),[requested,setRequested]=useState(profile.settings.forecastLanguage??'');
  const [ai,setAi]=useState<AiSetupChoice|undefined>(profile.aiSetup??profile.aiSetupDemo),[aiChanged,setAiChanged]=useState(false),[aiReady,setAiReady]=useState(false);
  const [error,setError]=useState(''),[submitted,setSubmitted]=useState(false),[notice,setNotice]=useState(false);
  const ids=interests.filter(item=>item.kind==='language').map(item=>item.languageId);
  const languageId=ids.includes(requested)?requested:ids[0]??'';
  const entry=goals[languageId];
  const completed={groups:Boolean(saved?.interests.length),languages:Boolean(saved?.interests.length),goal:Boolean(saved?.interests.some(item=>item.kind==='language'&&profile.settings.forecastGoals?.[item.languageId]?.goal.trim())),ai:Boolean(profile.aiSetup??profile.aiSetupDemo)};
  const steps=[{id:'groups' as const,title:t('Направление')},{id:'languages' as const,title:t('Языки')},{id:'goal' as const,title:t('Цель и ритм')},{id:'ai' as const,title:t('Помощник')}];
  useEffect(()=>{if(submitted&&saveState==='saved'){setOpen(false);setSubmitted(false);setNotice(true);if(new URLSearchParams(window.location.hash.split('?')[1]??'').get('return')==='progress')window.location.hash='/progress';}},[submitted,saveState]);
  function edit(){
    setInterests(saved?.interests??[]);setGoal(goalDraft(saved?.dailyGoal));setGoals(profile.settings.forecastGoals??{});setRequested(profile.settings.forecastLanguage??'');
    setGroup(profile.settings.forecastGoals?.[profile.settings.forecastLanguage??'']?.groupId??'all');setAi(profile.aiSetup??profile.aiSetupDemo);setAiChanged(false);setAiReady(false);
    const section=new URLSearchParams(window.location.hash.split('?')[1]??'').get('section');
    setStep(section==='forecast'?'goal':section==='ai'?'ai':steps.find(item=>!completed[item.id])?.id??null);
    setError('');setSubmitted(false);setNotice(false);setOpen(true);
  }
  function save(){
    try{
      if(aiChanged&&!aiReady)throw new Error(t('Заверши настройку помощника перед сохранением'));
      savePreferences(interests,goalFromDraft(goal));
      const values={...profile.settings.forecastAi};
      for(const id of ids)if(goals[id]?.goal.trim()){
        const enabled=profile.aiConsent?.enabled===true;
        const changed=aiChanged||JSON.stringify(goals[id])!==JSON.stringify(profile.settings.forecastGoals?.[id])||JSON.stringify(goalFromDraft(goal))!==JSON.stringify(saved?.dailyGoal)||enabled!==values[id]?.enabled;
        values[id]={...values[id],enabled,revision:(values[id]?.revision??0)+(changed?1:0)};
      }
      updateSettings({forecastLanguage:languageId||undefined,forecastGoals:goals,forecastAi:values});
      if(aiChanged&&ai)saveAiSetup(ai);
      setError('');setSubmitted(true);
    }catch(reason){setError((reason as Error).message);}
  }
  const patchGoal=(patch:Partial<{goal:string;daysPerWeek:number}>)=>setGoals(previous=>({...previous,[languageId]:{...(previous[languageId]??{goal:'',daysPerWeek:3}),...(group!=='all'&&group!=='custom'?{groupId:group}:{}),...patch}}));
  return <section className="settings-section preferences-settings" id="preferences-settings"><SectionTitle title={t('Ваши направления')}/>
    <div className="preferences-summary"><p>{saved?.interests.length?saved.interests.map(item=>describeInterest(item).title).join(' · '):t('Направления пока не выбраны')}</p><p className="muted">{dailyGoalLabel(saved?.dailyGoal)}</p><Button variant="secondary" onClick={edit}>{t('Изменить предпочтения')}</Button></div>
    {notice&&<p role="status">{t('Предпочтения сохранены на этом устройстве.')}</p>}
    <Sheet open={open} title={t('Изменить предпочтения')} className="preferences-sheet" onClose={()=>{if(saveState!=='saving')setOpen(false);}}>
      <div className="preferences-step-list">{steps.map((item,index)=><button type="button" key={item.id} className="preferences-step" aria-expanded={step===item.id} onClick={()=>setStep(step===item.id?null:item.id)}><span className="preferences-step-number">{completed[item.id]?<Check size={17}/>:index+1}</span><strong>{item.title}</strong><ChevronDown size={17}/></button>)}</div>
      {!step&&<p>{t('Всё настроено - выбери раздел, если хочешь что-то изменить')}</p>}
      {step==='groups'&&<><LanguageGroupChoices selectedLanguageIds={ids} selectedGroupId={group} onChoose={id=>{setGroup(id);setStep('languages');}}/><div className="progress-empty-actions"><Button variant="secondary" onClick={()=>{setGroup('all');setStep('languages');}}>{t('Все языки')}</Button><Button variant="secondary" onClick={()=>{setGroup('custom');setStep('languages');}}>{t('Свой язык или тема')}</Button></div></>}
      {step==='languages'&&<><InterestPicker key={group} groupId={group} variant="onboarding" selected={interests} onChange={setInterests}/><Button variant="secondary" onClick={()=>setStep('goal')}>{t('Продолжить')}</Button></>}
      {step==='goal'&&<div className="preferences-goal-fields">
        {ids.length>1&&<label>{t('Язык')}<Select label={t('Язык')} value={languageId} options={ids.map(id=>({value:id,label:languages.find(item=>item.id===id)?.title??id}))} onChange={setRequested}/></label>}
        {languageId&&<><label>{t('Чему хочешь научиться')}<textarea value={entry?.goal??''} maxLength={300} placeholder={t('Например, научиться создавать свои небольшие проекты')} onChange={event=>patchGoal({goal:event.target.value})}/></label><label>{t('Учебных дней в неделю')}<Select label={t('Учебных дней в неделю')} value={String(entry?.daysPerWeek??3)} options={Array.from({length:7},(_,i)=>({value:String(i+1),label:String(i+1)}))} onChange={value=>patchGoal({daysPerWeek:Number(value)})}/></label></>}
        <DailyGoalPicker draft={goal} onChange={setGoal}/>
        <p>{t('Выбранный ИИ анализирует цель, ритм, сводку ошибок и подсказок без исходного кода - после новых результатов прогноз обновляется, запросы используют квоту провайдера')}</p><AiConsentControl/>
        <Button variant="secondary" onClick={()=>setStep(completed.ai?null:'ai')}>{t('Продолжить')}</Button>
      </div>}
      {step==='ai'&&<AiSetup value={ai} onChange={value=>{setAi(value);setAiChanged(true);setAiReady(false);}} onReady={setAiReady}/>}
      {error&&<p role="alert" className="preference-error">{t(error)}</p>}
      {submitted&&saveState==='error'&&<p role="alert">{t('Не удалось сохранить настройки')}</p>}
      <div className="sheet-actions"><Button variant="secondary" disabled={saveState==='saving'} onClick={()=>setOpen(false)}>{t('Отмена')}</Button><Button disabled={saveState==='saving'||aiChanged&&!aiReady} onClick={save}>{t('Сохранить предпочтения')}</Button></div>
    </Sheet>
  </section>;
}
