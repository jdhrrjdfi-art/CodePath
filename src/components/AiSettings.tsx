import {suggestedApiModels} from '../ai/provider-models.mjs';
import {isCodePathPages} from '../platform/environment';
import {useGeneration} from '../state/generation-context';
import {loadProfile} from '../storage/database';
import {useState,useCallback,useEffect} from 'react';
import {AiSetup} from './AiSetup';
import {useLearning} from '../state/learning-context';
import {useAccounts} from '../accounts/account-context';
import {accountRequest} from '../accounts/request';
import {t} from '../i18n/locale';
import {isAndroidPreview} from '../platform/environment';
import {Button} from './ui';
import {Select} from './Select';
import {Check,Cloud,KeyRound} from 'lucide-react';
import './ai-setup.css';
export function AiSettings({ onboarding = false, onConnectionChange }: { onboarding?: boolean; onConnectionChange?: (ready: boolean) => void } = {}){
 const {profile,saveAiSetup}=useLearning(),account=useAccounts();
 const generation=useGeneration();
 const [choice,setChoice]=useState(profile.aiSetup??profile.aiSetupDemo);
 const [webAvailable,setWebAvailable]=useState<boolean|null>(null),[webBusy,setWebBusy]=useState(false),[webError,setWebError]=useState('');
 const [webChoice,setWebChoice]=useState<'builtin'|'api'>(profile.aiConsent?.enabled && profile.aiSetup?.mode === 'api' && profile.aiSetup.api?.provider && profile.aiSetup.api.provider !== 'cloudflare'?'api':'builtin');
 const serverModel='auto';
 const [provider,setProvider]=useState<'openrouter'|'openai'|'google'|'anthropic'>('openrouter'),[model,setModel]=useState(''),[apiKey,setApiKey]=useState(''),[savedApi,setSavedApi]=useState<{provider:string;model:string;active:boolean}|null>(null);
 const beforeDisable=async()=>{const previous=profile.aiSetup??choice;if(!previous)return;await saveAiSetup({...previous,mode:'none'});const saved=await loadProfile();if(saved?.aiSetup?.mode!=='none'||saved.aiConsent?.enabled)throw new Error('Permission revocation not saved');await generation.stopForModeChange();};
 const ready=useCallback((value:boolean)=>{if(value&&choice)void saveAiSetup(choice);if(onboarding)onConnectionChange?.(value);},[choice,saveAiSetup,onboarding,onConnectionChange]);
 const publicPreview=!isAndroidPreview()&&typeof window!=='undefined'&&(import.meta.env.MODE==='e2e'||isCodePathPages());
 const auth=useCallback(async()=>{const result=await accountRequest<{user:{id:string}|null;csrf:string|null}>('me');if(!account.user||result.user?.id!==account.user.id||!result.csrf)throw new Error(t('Войди в аккаунт для подключения API'));return {id:result.user.id,csrf:result.csrf};},[account.user]);
 useEffect(()=>{setApiKey('');setSavedApi(null);setProvider('openrouter');setModel(suggestedApiModels.openrouter??'');setWebError('');},[account.user?.id]);
 const [statusAttempt, setStatusAttempt] = useState(0);
 useEffect(() => {
   if (!publicPreview) return;
   const controller = new AbortController();
   const timeout = window.setTimeout(() => {
     controller.abort();
     setWebAvailable(false);
   }, 10000);
   setWebAvailable(null);
   const query = '?model=' + encodeURIComponent(serverModel);
   void fetch('/api/tutor/status' + query, { signal: controller.signal, cache: 'no-store' })
     .then(async response => response.ok && (await response.json()).available === true)
     .catch(() => false)
     .then(available => { if (!controller.signal.aborted) setWebAvailable(available); })
     .finally(() => window.clearTimeout(timeout));
   return () => { window.clearTimeout(timeout); controller.abort(); };
 }, [publicPreview, serverModel, statusAttempt]);
 useEffect(()=>{if(!publicPreview||!account.user){setSavedApi(null);return;}let live=true;void auth().then(a=>accountRequest<{configured:boolean;provider:string|null;model:string|null;active:boolean}>('ai/config',{},a.csrf,a.id)).then(v=>{if(!live)return;if(v.configured&&v.provider&&v.model){setSavedApi({provider:v.provider,model:v.model,active:v.active});if(['openrouter','openai','google','anthropic'].includes(v.provider))setProvider(v.provider as typeof provider);setModel(v.model);}}).catch(()=>{});return()=>{live=false};},[publicPreview,account.user?.id,auth]);
 const webEnabled=profile.aiConsent?.enabled===true&&profile.aiSetup?.mode!=='none';
 const consentControl = !onboarding && webEnabled ? <Button type="button" variant="secondary" disabled={webBusy} onClick={() => {
    setWebBusy(true);setWebError('');
    void beforeDisable().catch(reason=>setWebError(reason instanceof Error?reason.message:t('Не удалось применить настройку'))).finally(()=>setWebBusy(false));
 }}>{t('Отключить ИИ')}</Button> : null;
 const applyWeb=async()=>{if(webBusy)return;setWebBusy(true);setWebError('');try{
   if(webChoice==='api'){
    const a=await auth();const reuse=!apiKey.trim()&&savedApi?.provider===provider&&savedApi.model===model.trim();await accountRequest('ai/select',reuse?{action:'use'}:{action:'connect',provider,model:model.trim(),key:apiKey.trim()},a.csrf,a.id);
    setApiKey('');setSavedApi({provider,model:model.trim(),active:true});
    await saveAiSetup({mode:'api',modelId:'qwen3-4b-q4km',api:{provider,model:model.trim(),apiBase:'',accountId:''}},false);
   }else{
    if(account.user){const a=await auth();await accountRequest('ai/select',{action:webChoice==='builtin'?'builtin':'disable'},a.csrf,a.id);if(savedApi)setSavedApi({...savedApi,active:false});}
    await saveAiSetup({mode:'api',modelId:'qwen3-4b-q4km',api:{provider:'cloudflare',model:serverModel,apiBase:'',accountId:''}},false);
   }
   }catch(reason){setWebError(reason instanceof Error?reason.message:t('Не удалось подключить'));}finally{setWebBusy(false);}};
 const connected=webChoice==='builtin'?webEnabled&&profile.aiSetup?.api?.provider==='cloudflare'&&!savedApi?.active&&webAvailable===true:webEnabled&&savedApi?.active===true&&profile.aiSetup?.api?.provider===savedApi.provider&&savedApi.provider===provider&&savedApi.model===model.trim()&&!apiKey.trim()&&!webError;
 const defaultServerReady=onboarding&&!account.user&&!profile.aiSetup&&webChoice==='builtin'&&webAvailable===true;
 useEffect(()=>{if(publicPreview)onConnectionChange?.((connected || defaultServerReady) && !webBusy);},[publicPreview,connected,defaultServerReady,webBusy,onConnectionChange]);
 if(publicPreview){
  return <section className={'settings-section'+(onboarding?' onboarding-ai-settings':'')} id="ai-settings">{!onboarding&&<h2>{t('Настройки ИИ')}</h2>}<div className="ai-setup ai-settings-layout compact-ai"><div className="ai-setup-options" role="radiogroup" aria-label={t('Режим ИИ')}>
  <button className="ai-setup-option" type="button" role="radio" aria-checked={webChoice==='builtin'} disabled={webBusy} onClick={()=>{setWebChoice('builtin');setApiKey('');setWebError('')}}><Cloud size={26}/><strong>{t('На сервере')}</strong><span>{t('CodePath подбирает модель для запроса')}</span><span className="ai-setup-choice" aria-hidden="true">{webChoice==='builtin'&&<Check size={16}/>}</span></button>
  <button className="ai-setup-option" type="button" role="radio" aria-checked={webChoice==='api'} disabled={webBusy} onClick={()=>{setWebChoice('api');setWebError('')}}><KeyRound size={26}/><strong>{t('Через API')}</strong><span>{t('Свой ключ и модель')}</span><span className="ai-setup-choice" aria-hidden="true">{webChoice==='api'&&<Check size={16}/>}</span></button>
  </div><section className="ai-setup-detail ai-settings-controls" data-private><div className="ai-settings-fields">{webChoice==='api'&&<><label>{t('Провайдер')}<Select label={t('Провайдер')} value={provider} disabled={webBusy} onChange={value=>{setProvider(value as typeof provider);setModel(suggestedApiModels[value]??'');setApiKey('');setWebError('')}} options={[{value:'openrouter',label:'OpenRouter'},{value:'openai',label:'OpenAI'},{value:'google',label:'Google Gemini'},{value:'anthropic',label:'Anthropic'}]}/></label><label className="ai-settings-key">{t('API-ключ')}<input type="password" value={apiKey} maxLength={512} disabled={webBusy} autoComplete="new-password" onChange={e=>{setApiKey(e.target.value);setWebError('')}}/></label><label>{t('Модель')}<input value={model} maxLength={120} disabled={webBusy} onChange={e=>{setModel(e.target.value);setWebError('')}} placeholder="model-id"/></label>{account.user&&<p className="ai-settings-help">{t('Ключ хранится зашифрованным в аккаунте. Запросы выполняются по условиям провайдера и могут быть платными.')}</p>}{savedApi&&<Button className="ai-settings-remove" type="button" variant="secondary" disabled={webBusy} onClick={()=>{setWebBusy(true);setWebError('');void auth().then(a=>accountRequest('ai/select',{action:'remove'},a.csrf,a.id)).then(async()=>{setSavedApi(null);setApiKey('');await saveAiSetup({mode:'none',modelId:'qwen3-4b-q4km'},false);}).catch(e=>setWebError(e instanceof Error?e.message:t('Не удалось удалить ключ'))).finally(()=>setWebBusy(false));}}>{t('Удалить сохранённый ключ')}</Button>}</>}</div>{webChoice==='api'&&!account.user&&<p role="status">{t('Войди в аккаунт для подключения API')}</p>}{profile.aiSetup?.mode==='local'&&<p role="status" className="ai-settings-help">{t('Скачивание локальных моделей доступно только в приложении Android. Выбери сервер или API.')}</p>}{webChoice === 'builtin' && webAvailable === false && <div className="ai-connection-error" role="status">
    <p>{t('Не удалось связаться с ИИ. Проверь интернет или выбери другой способ подключения')}</p>
    <Button type="button" variant="secondary" onClick={() => setStatusAttempt(attempt => attempt + 1)}>{t('Проверить снова')}</Button>
  </div>}<div className="ai-settings-actions">{!(onboarding&&(connected||defaultServerReady))&&<Button type="button" className={connected?'ai-connection-success':webError?'ai-connection-failed':''} disabled={webBusy||(webChoice==='builtin'&&webAvailable!==true)||(webChoice==='api'&&(!account.user||(!apiKey.trim()&&!(savedApi?.provider===provider&&savedApi.model===model.trim()))||!model.trim()))} onClick={()=>void applyWeb()}>{t(webBusy?'Подключаем…':webError?'Не удалось подключить':connected?'Подключено':'Подключить')}</Button>}{consentControl}{webError&&<p role="alert" className="ai-connection-error">{webError}</p>}</div></section></div></section>;}
 return <section className={'settings-section'+(onboarding?' onboarding-ai-settings':'')} id="ai-settings">{!onboarding&&<h2>{t('Настройки ИИ')}</h2>}{consentControl}<AiSetup beforeDisable={beforeDisable} value={choice} onChange={setChoice} onReady={ready}/></section>;
}
