import {useGeneration} from '../state/generation-context';
import {loadProfile} from '../storage/database';
import {useState,useCallback,useEffect} from 'react';
import {AiSetup} from './AiSetup';
import {useLearning} from '../state/learning-context';
import {useAccounts} from '../accounts/account-context';
import {accountRequest} from '../accounts/request';
import {t} from '../i18n/locale';
import {isAndroidPreview} from '../platform/environment';
import {browserModels,loadBrowserModel,type BrowserModel} from '../ai/browser-model';
import {Button} from './ui';
import {Select} from './Select';
import {BrainCircuit,Cloud,ShieldCheck,Check} from 'lucide-react';
import './ai-setup.css';
const serverModels=[
 {id:'@cf/qwen/qwen3.8-27b',title:'Qwen 3.8 27B',group:'Alibaba · Qwen'},
 {id:'@cf/qwen/qwen2.5-coder-32b-instruct',title:'Qwen 2.5 Coder 32B',group:'Alibaba · Qwen'},
 {id:'@cf/meta/llama-3.3-70b-instruct-fp8-fast',title:'Llama 3.3 70B',group:'Meta · Llama'},
 {id:'@cf/google/gemma-4-26b-a4b-it',title:'Gemma 4 26B',group:'Google · Gemma'},
 {id:'@cf/ibm-granite/granite-4.0-h-micro',title:'Granite 4.0 Micro',group:'IBM · Granite'},
 {id:'@cf/openai/gpt-oss-20b',title:'GPT-OSS 20B',group:'OpenAI · GPT-OSS'},
];
export function AiSettings({ onboarding = false }: { onboarding?: boolean } = {}){
 const {profile,saveAiSetup}=useLearning(),account=useAccounts();
 const generation=useGeneration();
 const [choice,setChoice]=useState(profile.aiSetup??profile.aiSetupDemo);
 const [webAvailable,setWebAvailable]=useState<boolean|null>(null),[webBusy,setWebBusy]=useState(false),[webError,setWebError]=useState('');
 const [webChoice,setWebChoice]=useState<'local'|'builtin'|'api'|'none'>(profile.aiConsent?.enabled&&profile.aiSetup?.mode!=='none'?(profile.aiSetup?.mode==='local'&&profile.aiSetup.browserModel?'local':profile.aiSetup?.api?.provider==='cloudflare'?'builtin':'api'):'none');
 const [browserModel,setBrowserModel]=useState<BrowserModel>(profile.aiSetup?.browserModel??'Qwen3-0.6B-q4f32_1-MLC'),[modelProgress,setModelProgress]=useState(0);
 const [localReady,setLocalReady]=useState(false);
 const [serverModel,setServerModel]=useState(profile.aiSetup?.api?.provider==='cloudflare'?profile.aiSetup.api.model:'@cf/qwen/qwen3.8-27b');
 const [provider,setProvider]=useState<'openrouter'|'openai'|'google'|'anthropic'>('openrouter'),[model,setModel]=useState(''),[apiKey,setApiKey]=useState(''),[savedApi,setSavedApi]=useState<{provider:string;model:string;active:boolean}|null>(null);
 const beforeDisable=async()=>{if(!choice)return;await saveAiSetup({...choice,mode:'none'});const saved=await loadProfile();if(saved?.aiSetup?.mode!=='none'||saved.aiConsent?.enabled)throw new Error('Permission revocation not saved');await generation.stopForModeChange();};
 const ready=useCallback((value:boolean)=>{if(value&&choice)void saveAiSetup(choice);},[choice,saveAiSetup]);
 const publicPreview=!isAndroidPreview()&&typeof window!=='undefined'&&(window.location.hostname==='cpdth.pages.dev'||window.location.hostname.endsWith('.cpdth.pages.dev'));
 const auth=useCallback(async()=>{const result=await accountRequest<{user:{id:string}|null;csrf:string|null}>('me');if(!account.user||result.user?.id!==account.user.id||!result.csrf)throw new Error(t('Войди в аккаунт для подключения API'));return {id:result.user.id,csrf:result.csrf};},[account.user]);
 useEffect(()=>{if(!publicPreview)return;const controller=new AbortController();void fetch('/api/tutor/status',{signal:controller.signal,cache:'no-store'}).then(r=>r.json()).then(status=>setWebAvailable(status.available===true)).catch(()=>{if(!controller.signal.aborted)setWebAvailable(false);});return()=>controller.abort();},[publicPreview]);
 useEffect(()=>{if(!publicPreview||profile.aiSetup?.mode!=='local'||!profile.aiSetup.browserModel||!profile.aiConsent?.enabled)return;let live=true;void loadBrowserModel(profile.aiSetup.browserModel,value=>{if(live)setModelProgress(value);}).then(()=>{if(live)setLocalReady(true);}).catch(error=>{if(live)setWebError(error instanceof Error?error.message:t('Не удалось загрузить модель'));});return()=>{live=false;};},[publicPreview,profile.aiSetup?.mode,profile.aiSetup?.browserModel,profile.aiConsent?.enabled]);
 useEffect(()=>{if(!publicPreview||!account.user){setSavedApi(null);return;}let live=true;void auth().then(a=>accountRequest<{configured:boolean;provider:string|null;model:string|null;active:boolean}>('ai/config',{},a.csrf,a.id)).then(v=>{if(!live)return;if(v.configured&&v.provider&&v.model){setSavedApi({provider:v.provider,model:v.model,active:v.active});if(['openrouter','openai','google','anthropic'].includes(v.provider))setProvider(v.provider as typeof provider);setModel(v.model);}}).catch(()=>{});return()=>{live=false};},[publicPreview,account.user?.id,auth]);
 const webEnabled=profile.aiConsent?.enabled===true&&profile.aiSetup?.mode!=='none';
 const applyWeb=async()=>{if(webBusy)return;setWebBusy(true);setWebError('');try{
   if(webChoice==='local'){
    setModelProgress(0);await loadBrowserModel(browserModel,setModelProgress);setLocalReady(true);
    if(account.user){const a=await auth();await accountRequest('ai/select',{action:'disable'},a.csrf,a.id);if(savedApi)setSavedApi({...savedApi,active:false});}
    await saveAiSetup({mode:'local',modelId:'qwen3-06b-q8',browserModel},false);
   }else if(webChoice==='api'){
    const a=await auth();const reuse=!apiKey.trim()&&savedApi?.provider===provider&&savedApi.model===model.trim();await accountRequest('ai/select',reuse?{action:'use'}:{action:'connect',provider,model:model.trim(),key:apiKey.trim()},a.csrf,a.id);
    setApiKey('');setSavedApi({provider,model:model.trim(),active:true});
    await saveAiSetup({mode:'api',modelId:'qwen3-4b-q4km',api:{provider,model:model.trim(),apiBase:'',accountId:''}},false);
   }else{
    if(account.user){const a=await auth();await accountRequest('ai/select',{action:webChoice==='builtin'?'builtin':'disable'},a.csrf,a.id);if(savedApi)setSavedApi({...savedApi,active:false});}
    await saveAiSetup(webChoice==='none'?{mode:'none',modelId:'qwen3-4b-q4km'}:{mode:'api',modelId:'qwen3-4b-q4km',api:{provider:'cloudflare',model:serverModel,apiBase:'',accountId:''}},false);
    if(webChoice==='none')await generation.stopForModeChange();
   }
  }catch(reason){setWebError(reason instanceof Error?reason.message:t('Не удалось подключить'));}finally{setWebBusy(false);}};
 if(publicPreview){const connected=webChoice==='local'?localReady&&webEnabled&&profile.aiSetup?.mode==='local'&&profile.aiSetup.browserModel===browserModel:webChoice==='builtin'?webEnabled&&profile.aiSetup?.api?.provider==='cloudflare'&&profile.aiSetup.api.model===serverModel&&webAvailable===true:webChoice==='api'?webEnabled&&savedApi?.active===true&&profile.aiSetup?.api?.provider===savedApi.provider:false;
 return <section className="settings-section" id="ai-settings"><h2>{t('Настройки ИИ')}</h2><div className="ai-setup"><div className="ai-setup-options" role="radiogroup" aria-label={t('Режим ИИ')}>
  <button className="ai-setup-option" type="button" role="radio" aria-checked={webChoice==='local'} onClick={()=>{setWebChoice('local');setWebError('')}}><BrainCircuit size={26}/><strong>{t('На этом устройстве')}</strong><span>{t('Модель работает в браузере')}</span><span className="ai-setup-choice" aria-hidden="true">{webChoice==='local'&&<Check size={16}/>}</span></button>
  <button className="ai-setup-option" type="button" role="radio" aria-checked={webChoice==='builtin'} onClick={()=>{setWebChoice('builtin');setWebError('')}}><Cloud size={26}/><strong>{t('На сервере')}</strong><span>{t('Модель работает на серверах Cloudflare')}</span><span className="ai-setup-choice" aria-hidden="true">{webChoice==='builtin'&&<Check size={16}/>}</span></button>
  <button className="ai-setup-option" type="button" role="radio" aria-checked={webChoice==='api'} onClick={()=>{setWebChoice('api');setWebError('')}}><Cloud size={26}/><strong>{t('Через API')}</strong><span>{t('Свой ключ и модель')}</span><span className="ai-setup-choice" aria-hidden="true">{webChoice==='api'&&<Check size={16}/>}</span></button>
  {!onboarding && <button className="ai-setup-option" type="button" role="radio" aria-checked={webChoice==='none'} onClick={()=>{setWebChoice('none');setWebError('')}}><ShieldCheck size={26}/><strong>{t('Пока без ИИ')}</strong><span>{t('Уроки, редактор и обычные проверки')}</span><span className="ai-setup-choice" aria-hidden="true">{webChoice==='none'&&<Check size={16}/>}</span></button>}
 </div><section className="ai-setup-detail" data-private>{webChoice==='local'&&<><label>{t('Производитель')}<Select label={t('Производитель')} value={browserModels.find(item=>item.id===browserModel)?.group??browserModels[0].group} disabled={webBusy} onChange={value=>setBrowserModel(browserModels.find(item=>item.group===value)!.id)} options={[...new Set(browserModels.map(item=>item.group))].map(group=>({value:group,label:group}))}/></label><label>{t('Модель')}<Select label={t('Модель')} value={browserModel} disabled={webBusy} onChange={value=>setBrowserModel(value as BrowserModel)} options={browserModels.filter(item=>item.group===(browserModels.find(model=>model.id===browserModel)?.group??browserModels[0].group)).map(item=>({value:item.id,label:item.title+' · '+item.size}))}/></label>{webBusy&&<p role="status">{t('Загружаем модель')}: {modelProgress}%</p>}</>}{webChoice==='builtin'&&<><label>{t('Производитель')}<Select label={t('Производитель')} value={serverModels.find(item=>item.id===serverModel)?.group??serverModels[0].group} disabled={webBusy} onChange={value=>setServerModel(serverModels.find(item=>item.group===value)!.id)} options={[...new Set(serverModels.map(item=>item.group))].map(group=>({value:group,label:group}))}/></label><label>{t('Модель')}<Select label={t('Модель')} value={serverModel} disabled={webBusy} onChange={setServerModel} options={serverModels.filter(item=>item.group===(serverModels.find(model=>model.id===serverModel)?.group??serverModels[0].group)).map(item=>({value:item.id,label:item.title}))}/></label></>}{webChoice==='api'&&<><label>{t('Провайдер')}<Select label={t('Провайдер')} value={provider} onChange={value=>{setProvider(value as typeof provider);setApiKey('')}} options={[{value:'openrouter',label:'OpenRouter'},{value:'openai',label:'OpenAI'},{value:'google',label:'Google Gemini'},{value:'anthropic',label:'Anthropic'}]}/></label><label>{t('Модель')}<input value={model} maxLength={120} onChange={e=>setModel(e.target.value)} placeholder="model-id"/></label><label>{t('API-ключ')}<input type="password" value={apiKey} maxLength={512} autoComplete="off" onChange={e=>setApiKey(e.target.value)}/></label><p>{t('Ключ хранится зашифрованным в аккаунте. Запросы выполняются по условиям провайдера и могут быть платными.')}</p>{!account.user&&<p>{t('Войди в аккаунт для подключения API')}</p>}{savedApi&&<Button type="button" variant="secondary" disabled={webBusy} onClick={()=>{setWebBusy(true);setWebError('');void auth().then(a=>accountRequest('ai/select',{action:'remove'},a.csrf,a.id)).then(async()=>{setSavedApi(null);setApiKey('');await saveAiSetup({mode:'none',modelId:'qwen3-4b-q4km'},false);}).catch(e=>setWebError(e instanceof Error?e.message:t('Не удалось удалить ключ'))).finally(()=>setWebBusy(false));}}>{t('Удалить сохранённый ключ')}</Button>}</>}
 {(!onboarding || webChoice !== 'none') && <Button type="button" className={connected?'ai-connection-success':webError?'ai-connection-failed':''} disabled={webBusy||(webChoice==='builtin'&&webAvailable!==true)||(webChoice==='api'&&(!account.user||(!apiKey.trim()&&!(savedApi?.provider===provider&&savedApi.model===model.trim()))||!model.trim()))} onClick={()=>void applyWeb()}>{t(webBusy?'Подключаем…':webError?'Не удалось подключить':connected?'Подключено':webChoice==='none'?'Выключить ИИ':'Подключить')}</Button>}{webError&&<p role="alert" className="ai-connection-error">{webError}</p>}</section></div></section>;}
 return <section className="settings-section" id="ai-settings"><h2>{t('Настройки ИИ')}</h2><AiSetup beforeDisable={beforeDisable} value={choice} onChange={setChoice} onReady={ready}/></section>;
}
