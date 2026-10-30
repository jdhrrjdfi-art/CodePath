import {useState,useCallback,useEffect,useRef} from 'react';
import {AiSetup} from './AiSetup';
import {AiConnection} from './AiConnection';
import {AiConsentControl} from './TutorPanel';
import {watchTutorStatus} from '../ai/client';
import type {TutorStatus} from '../ai/contracts';
import {useLearning} from '../state/learning-context';
import {t} from '../i18n/locale';
export function AiSettings(){
 const {profile,saveAiSetup}=useLearning();
 const [choice,setChoice]=useState(profile.aiSetup??profile.aiSetupDemo);
 const [status,setStatus]=useState<TutorStatus>({available:false,session:null});
 const checking=useRef<AbortController|null>(null);
 const refresh=useCallback(()=>{checking.current?.abort();const controller=new AbortController();checking.current=controller;void watchTutorStatus(setStatus,controller.signal).catch(()=>{if(!controller.signal.aborted)setStatus({available:false,session:null});});},[]);
 useEffect(()=>{refresh();return()=>checking.current?.abort();},[refresh]);
 const ready=useCallback((value:boolean)=>{if(value&&choice){saveAiSetup(choice);refresh();}},[choice,saveAiSetup,refresh]);
 return <section className="settings-section" id="ai-settings"><h2>{t('Настройки ИИ')}</h2>
  <AiSetup value={choice} onChange={setChoice} onReady={ready}/>
  <AiConsentControl/>
  <p>{t("При вопросе по заданию помощник получает условие, текущий код и результат; помощь после ошибки отправляется по твоему согласию")}</p>
  <AiConnection status={status} refresh={refresh}/>
 </section>;
}
