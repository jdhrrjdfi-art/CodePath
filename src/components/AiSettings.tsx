import {useGeneration} from '../state/generation-context';
import {loadProfile} from '../storage/database';
import {useState,useCallback} from 'react';
import {AiSetup} from './AiSetup';
import {AiConsentControl} from './TutorPanel';
import {useLearning} from '../state/learning-context';
import {t} from '../i18n/locale';
import {isAndroidPreview,isAndroidSharedServer} from '../platform/environment';
export function AiSettings(){
 const {profile,saveAiSetup}=useLearning();
 const generation=useGeneration();
 const [choice,setChoice]=useState(profile.aiSetup??profile.aiSetupDemo);
 const beforeDisable=async()=>{
  if(!choice)return;
  await saveAiSetup({...choice,mode:'none'});
  const saved=await loadProfile();
  if(saved?.aiSetup?.mode!=='none'||saved.aiConsent?.enabled)throw new Error('Permission revocation not saved');
  await generation.stopForModeChange();
 };
 const chooseMode=(next:NonNullable<typeof choice>)=>{
  setChoice(next);
 };
 const ready=useCallback((value:boolean)=>{if(value&&choice){void saveAiSetup(choice);}},[choice,saveAiSetup]);
 return <section className="settings-section" id="ai-settings"><h2>{t('Настройки ИИ')}</h2>
  <AiSetup beforeDisable={beforeDisable} value={choice} onChange={chooseMode} onReady={ready}/>
  {(!isAndroidPreview() || isAndroidSharedServer()) && <AiConsentControl/>}
 </section>;
}
