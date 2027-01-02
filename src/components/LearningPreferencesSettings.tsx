import {t} from '../i18n/locale';
import {useEffect,useState} from 'react';
import {useLearning} from '../state/learning-context';
import {chosenInterests} from '../content/supplementary-courses';
import {InterestPicker} from './InterestPicker';
import {LanguageGroupChoices} from './LanguageGroupChoices';
import {Button} from './ui';
import {Sheet} from './Sheet';
import { SegmentedControl } from './SegmentedControl';

export function LearningPreferencesSettings({label='Изменить выбор'}:{label?:string}={}){
  const {profile,savePreferences,saveState}=useLearning();
  const saved=profile.learningPreferences;
  const [open,setOpen]=useState(false),[step,setStep]=useState<'groups'|'languages'>('languages');
  const [interests,setInterests]=useState(saved?.interests??[]);
  const [group,setGroup]=useState('all');
  const [error,setError]=useState(''),[submitted,setSubmitted]=useState(false);
  const languageIds=interests.flatMap(item=>item.kind==='language'?[item.languageId]:[]);
  useEffect(()=>{
    if(!submitted||saveState!=='saved')return;
    setOpen(false);
    setSubmitted(false);
    if(new URLSearchParams(window.location.hash.split('?')[1]??'').get('return')==='progress')window.location.hash='/progress';
  },[submitted,saveState]);

  function edit(){
    setInterests(chosenInterests(saved?.interests??[]));
    setGroup('all');
    setStep('languages');
    setError('');
    setSubmitted(false);
    setOpen(true);
  }
  function save(){
    try{
      savePreferences(interests,saved?.dailyGoal??null);
      setError('');
      setSubmitted(true);
    }catch(reason){setError((reason as Error).message);}
  }
  function close(){if(saveState!=='saving')setOpen(false);}

  return <>
    <Button variant="secondary" onClick={edit}>{t(label)}</Button>
    <Sheet open={open} title={t('Изменить предпочтения')} className="preferences-sheet" iconClose onClose={close}
      footer={<div className="sheet-actions"><Button variant="secondary" disabled={saveState==='saving'} onClick={close}>{t('Отмена')}</Button><Button disabled={saveState==='saving'} onClick={save}>{t('Сохранить')}</Button></div>}>
      <SegmentedControl className="preferences-step-list" value={step} label={t('Изменить предпочтения')}>
        <button type="button" className="preferences-step" aria-pressed={step==='groups'} onClick={()=>setStep('groups')}>{t('Направление')}</button>
        <button type="button" className="preferences-step" aria-pressed={step==='languages'} onClick={()=>{setGroup('all');setStep('languages');}}>{t('Языки')}</button>
      </SegmentedControl>
      <div className="preferences-pane" key={step}>
        {step==='groups'
          ? <LanguageGroupChoices selectedLanguageIds={languageIds} selectedGroupId={group} onChoose={id=>{setGroup(id);setStep('languages');}}/>
          : <InterestPicker key={group} groupId={group} variant="onboarding" concise selected={interests} onChange={setInterests}/>}
      </div>
      {error&&<p role="alert" className="preference-error">{t(error)}</p>}
      {submitted&&saveState==='error'&&<p role="alert">{t('Не удалось сохранить настройки')}</p>}
    </Sheet>
  </>;
}
