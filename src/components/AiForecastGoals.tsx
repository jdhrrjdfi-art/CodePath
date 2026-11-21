import {useEffect,useRef,useState} from 'react';
import {useLearning} from '../state/learning-context';
import {t,currentInterfaceLanguage} from '../i18n/locale';
import {tutorApi,watchTutorStatus} from '../ai/client';
import type {TutorStatus} from '../ai/contracts';
import {tutorClientTimeoutMs} from '../ai/request-timeout';
import {sameTutorPermission} from '../domain/ai-consent';
import {loadProfile} from '../storage/database';
import {forecastPeriods,forecastRequest,type ForecastAnalysis} from '../learning/ai-forecast';
import {Button} from './ui';

export function AiForecastGoals({languageId}:{languageId:string}){
  const {profile,saveState,updateSettings}=useLearning();
  const [status,setStatus]=useState<TutorStatus>({available:false,session:null});
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const [statusRevision,setStatusRevision]=useState(0);
  const latest=useRef({profile,updateSettings});latest.current={profile,updateSettings};
  const consent=profile.aiConsent,choice=profile.settings.forecastAi?.[languageId];
  const payload=forecastRequest(profile,languageId);
  const signature=JSON.stringify([profile.settings.cloudSyncAccountId??'guest',currentInterfaceLanguage(),new Date().toLocaleDateString('en-CA'),payload,consent?.at,status.providerKind,status.engine,status.model,choice?.revision??0]);
  const [settled,setSettled]=useState('');
  useEffect(()=>{if(saveState==='saved')setSettled(signature);},[signature,saveState]);
  const analysis=choice?.analysis?.signature===signature?choice.analysis:undefined;
  const allowed=Boolean(consent?.enabled&&choice?.enabled&&profile.settings.forecastGoals?.[languageId]?.goal.trim());
  useEffect(()=>{const controller=new AbortController();void watchTutorStatus(setStatus,controller.signal).catch(()=>{});return()=>controller.abort();},[statusRevision]);
  useEffect(()=>{
    if(!allowed||analysis||settled!==signature||!status.available||!status.session)return;
    const controller=new AbortController();let timeout:ReturnType<typeof setTimeout>|undefined,active=true,timedOut=false;
    const timer=setTimeout(()=>void(async()=>{
      setBusy(true);setError('');
      const confirm=async()=>{
        const stored=await loadProfile();controller.signal.throwIfAborted();
        if(!stored||!sameTutorPermission(stored.aiConsent,consent,false)||!stored.settings.forecastAi?.[languageId]?.enabled||stored.settings.cloudSyncAccountId!==profile.settings.cloudSyncAccountId||JSON.stringify(forecastRequest(stored,languageId))!==JSON.stringify(payload))throw new Error('Настройки изменились - обнови прогноз');
      };
      const save=(record:ForecastAnalysis)=>{
        const value=latest.current.profile.settings.forecastAi??{};
        latest.current.updateSettings({forecastAi:{...value,[languageId]:{...value[languageId],enabled:true,analysis:record}}});
      };
      try{
        await confirm();timeout=setTimeout(()=>{timedOut=true;controller.abort();},tutorClientTimeoutMs(status.engine));
        const result=await tutorApi.ask(payload,status.session!,controller.signal);
        await confirm();
        if(result.providerKind!=='local'&&result.providerKind!=='cloud')throw new Error('Источник прогноза не подтверждён');
        const periods=forecastPeriods(result.text);
        save({signature,at:new Date().toISOString(),providerKind:result.providerKind,model:status.model,periods});
      }catch(reason){
        if(!controller.signal.aborted){const message=reason instanceof Error?reason.message:'Не удалось получить прогноз ИИ';setError(message);save({signature,at:new Date().toISOString(),providerKind:status.providerKind==='cloud'?'cloud':'local',error:message});}
        else if(active&&timedOut){const message='ИИ не успел рассчитать прогноз - попробуй обновить его';setError(message);save({signature,at:new Date().toISOString(),providerKind:status.providerKind==='cloud'?'cloud':'local',error:message});}
      }finally{if(timeout)clearTimeout(timeout);if(active)setBusy(false);}
    })(),1500);
    return()=>{active=false;clearTimeout(timer);if(timeout)clearTimeout(timeout);controller.abort();setBusy(false);};
  },[signature,settled,allowed,Boolean(analysis),status.available,status.session]);
  const retry=()=>{const values=profile.settings.forecastAi??{};updateSettings({forecastAi:{...values,[languageId]:{...values[languageId],enabled:true,revision:(values[languageId]?.revision??0)+1}}});setStatusRevision(value=>value+1);};
  return <section className="ai-forecast-goals">
    <h2>{t('Твои цели обучения')}</h2>
    {!allowed?<p>{t('Разреши анализ выбранным ИИ в настройках цели')}</p>:<>
      {busy&&<p role="status">{t('ИИ анализирует твой темп, ошибки и подсказки')}</p>}
      {!status.available&&!analysis?.periods&&<p>{t('Выбранный ИИ сейчас недоступен - проверь подключение в настройках')}</p>}
      {(analysis?.error||error)&&<p role="alert">{t(analysis?.error||error)}</p>}
      <div className="ai-periods">{(['day','week','month'] as const).map((period,index)=><article key={period} className="forecast-card"><h3>{[t('За один учебный день'),t('За неделю'),t('За месяц')][index]}</h3><p>{analysis?.periods?.[period]??t('Прогноз ИИ ещё не рассчитан')}</p></article>)}</div>
      {analysis?.periods&&<p className="settings-small-print">{t(analysis.providerKind==='local'?'Прогноз локального ИИ':'Прогноз облачного ИИ')} · {t('Это ориентир, а не гарантия освоения')}</p>}
      <Button variant="secondary" disabled={busy||saveState!=='saved'} onClick={retry}>{t('Обновить прогноз ИИ')}</Button>
    </>}
    <a className="text-link" href="#/settings?section=forecast&return=progress">{t('Настроить цель и ИИ')}</a>
  </section>;
}
