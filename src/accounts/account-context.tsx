import {resetPending,setResetPending} from './reset-session';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLearning } from '../state/learning-context';
import { accountProgress, type AccountProgress } from './progress.js';
import { Sheet } from '../components/Sheet';
import { Button } from '../components/ui';
import { currentInterfaceLanguage, t } from '../i18n/locale';
import { pageFromRoute } from '../learning/navigation';
import {accountRequest as request} from './request';
import {useGoogleLogin,googleApi} from './google-login';
import {AccountProviders} from './providers';
import {mergePortableStates,portableState,preservePrivateCode,reconcileLegacyPortableState,type PortableState,type PortableStateConflict} from './portable-state.js';
import {mergeDynamicLearning} from '../learning/dynamic';
import {createProfile,loadScopedProfile,replaceLocalProfile} from '../storage/database';
import {importedProfile} from '../storage/profile-transfer';
import {appearanceSettings} from '../appearance/settings';
import {mergeAccountProgressWithLocal} from './progress.js';
import {AccountAvatar} from './avatar';
import {ProfileIdentityEditor} from './ProfileIdentityEditor';
import {EmailCodeInput} from './EmailCodeInput';
import {AccountIntegrations} from './integrations';
import {AccountDirectory} from './directory';
import { validateProjectLibrary, type ProjectLibrary } from '../learning/projects';
import { isAndroidPreview, isAndroidSharedServer, isCodePathPages } from '../platform/environment';
import { androidAccounts, androidSignIn } from './android-request';
import { recentEmail, rememberEmail } from './recent-email';
export interface ProjectSyncReply {revision:number;library:ProjectLibrary;conflict?:boolean;history:{revision:number;updatedAt:number}[]}

export type AccountUser = { id: string; username: string | null; admin: boolean;provider?:'google'|'email'|'github'|'discord';linkedProviders?:string[];avatar?:string|null; tier?:'free'|'pro'; betaAccess?:boolean };
type AccountState = { mode:'loading'|'real'|'demo'|'error'; user:AccountUser|null; open:()=>void;openMenu:(anchor:HTMLElement)=>void;openEmail:()=>void;emailConfigured:boolean;googleConfigured:boolean;githubConfigured:boolean;discordConfigured:boolean;linkingConfigured:boolean;startLink:(provider:'github'|'discord')=>Promise<void>;openDirectory:()=>void;google:ReturnType<typeof useGoogleLogin>;resetSession:()=>Promise<void>;projects:(body:Record<string,unknown>,signal?:AbortSignal)=>Promise<ProjectSyncReply> };
const Context = createContext<AccountState | null>(null);
export function useAccounts() { const value=useContext(Context); if(!value) throw new Error('AccountProvider is required'); return value; }
export function AccountProvider({children}:{children:ReactNode}) {
  const learning=useLearning();
  const learningRef=useRef(learning);learningRef.current=learning;
  const [mode,setMode]=useState<AccountState['mode']>('loading');
  const [clientId,setClientId]=useState('');
  const [mobileGoogle,setMobileGoogle]=useState(false);
  const [githubConfigured,setGithubConfigured]=useState(false);
  const [discordConfigured,setDiscordConfigured]=useState(false);
  const [linkingConfigured,setLinkingConfigured]=useState(false);
  const [method,setMethod]=useState<'options'|'email'>('options');
  const [rememberedEmail,setRememberedEmail]=useState(recentEmail),[editEmail,setEditEmail]=useState(false);
  const [emailConfigured,setEmailConfigured]=useState(false),[email,setEmail]=useState(''),[emailCsrf,setEmailCsrf]=useState(''),[code,setCode]=useState('');
  const [resendAt,setResendAt]=useState(0),[clock,setClock]=useState(Date.now());
  const [emailVerified,setEmailVerified]=useState(false),emailVerifying=useRef(false);
  const [user,setUser]=useState<AccountUser|null>(null);
  const [csrf,setCsrf]=useState('');
  const [connectionError,setConnectionError]=useState('');
  const [bootstrapRetry,setBootstrapRetry]=useState(0);
  const userRef=useRef(user);userRef.current=user;
  const csrfRef=useRef(csrf);csrfRef.current=csrf;
  const [open,setOpen]=useState(false),[menuMode,setMenuMode]=useState(false),[menuAnchor,setMenuAnchor]=useState<HTMLElement|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [switching,setSwitching]=useState(false),[savedAccounts,setSavedAccounts]=useState<{slot:number|null;user:AccountUser}[]>([]);
  const [directoryOpen,setDirectoryOpen]=useState(false);
  const inFlight=useRef(false);
  const queuedSync=useRef(false);
  const syncError=useRef<string|null>(null);
  const replacingOnSignOut=useRef(false),profileRead=useRef<AbortController|null>(null),lastState=useRef<string|null>(null),lastStateAccountId=useRef<string|null>(null);
  const show=useCallback(()=>{setMenuMode(false);setError('');setSwitching(false);setMethod('options');setOpen(true);},[]);
  const showMenu=useCallback((anchor:HTMLElement)=>{setMenuAnchor(anchor);setMenuMode(true);setError('');setSwitching(false);setMethod('options');setOpen(true);},[]);
  const [registering,setRegistering]=useState(false);
  const showEmail=useCallback((signup=false)=>{
    setRegistering(signup);setMenuMode(false);setError('');setMethod('email');setOpen(true);
    if (emailCsrf && !userRef.current && !emailVerified && Date.now()<resendAt+540000) return;
    setEmailCsrf('');setCode('');setEmail(signup?'':rememberedEmail);setEditEmail(signup||!rememberedEmail);
  },[rememberedEmail,emailCsrf,emailVerified,resendAt]);
  useEffect(()=>{if(!open||method!=='email'||!emailCsrf)return;const timer=window.setInterval(()=>setClock(Date.now()),1000);return()=>window.clearInterval(timer);},[open,method,emailCsrf]);
  useEffect(()=>{
    const bridge=androidSignIn();
    if (!bridge) return;
    bridge.onmessage=event=>{
      if(event.data==='success'){
        setOpen(false);setError('');setMethod('options');setMenuMode(false);
        setBootstrapRetry(n=>n+1);
      }else if(event.data==='browser-dns'){
        setOpen(true);
        setError(document.documentElement.lang==='en'
          ? 'The browser cannot find cpdth.pages.dev. Try email sign-in or reconnect and try again.'
          : 'Браузер не находит cpdth.pages.dev. Попробуй вход по почте или повтори после смены сети.');
      }else{
        setOpen(true);setError('Вход не завершён. Выбери способ входа и попробуй ещё раз');
      }
    };
    bridge.postMessage('ready');
    return ()=>{bridge.onmessage=null;};
  },[]);
  useEffect(()=>{
    if (!androidAccounts() || mode!=='error') return;
    const retry=()=>{if(document.visibilityState==='visible' && navigator.onLine)setBootstrapRetry(n=>n+1);};
    window.addEventListener('online',retry);
    document.addEventListener('visibilitychange',retry);
    return ()=>{window.removeEventListener('online',retry);document.removeEventListener('visibilitychange',retry);};
  },[mode]);
  useEffect(()=>{
    setMode('loading');
    const abort=new AbortController();
    setConnectionError('');
    const deadline=window.setTimeout(()=>{
      abort.abort();
      setConnectionError(document.documentElement.lang==='en'?'CodePath timed out':'Сервер CodePath не ответил вовремя');
      setMode('error');
    },12000);
    // Configuration is public and independent of the existing session.
    const configRead=request<{configured:boolean;clientId?:string;emailConfigured?:boolean;githubConfigured?:boolean;discordConfigured?:boolean;linkingConfigured?:boolean}>('config',undefined,undefined,undefined,abort.signal);
    const sessionRead=()=>request<{user:AccountUser|null;csrf:string|null}>('me',undefined,undefined,undefined,abort.signal);
    void Promise.all([configRead,androidAccounts()?sessionRead():undefined]).then(async ([config,session])=>{
      if(abort.signal.aborted)return;
      if(!config.configured){setMode(androidAccounts() || isCodePathPages() ? 'error' : 'demo');return;}
      setMobileGoogle(Boolean(androidSignIn() && config.clientId));
      setClientId(androidAccounts() ? '' : config.clientId ?? '');
      setEmailConfigured(config.emailConfigured===true);
      setGithubConfigured(config.githubConfigured===true);
      setDiscordConfigured(config.discordConfigured===true);
      setLinkingConfigured(!androidAccounts() && config.linkingConfigured===true);
      const result=session ?? await sessionRead();
      if(abort.signal.aborted||resetPending())return;
      setUser(result.user);userRef.current=result.user;
      setCsrf(result.csrf??'');csrfRef.current=result.csrf??'';
      setMode('real');
      if(result.user&&window.location.hash.startsWith('#/onboarding'))window.location.hash='#/';
      if(result.user&&!result.user.username)setOpen(true);
      if(result.user&&new URLSearchParams(window.location.hash.split('?')[1]??'').get('profile')==='open')setOpen(true);
      if (!result.user && new URLSearchParams(window.location.search).get('auth') === 'error') {
        setMethod('options'); setMenuMode(false); setOpen(true);
        setError('Вход не завершён. Выбери способ входа и попробуй ещё раз');
        const url = new URL(window.location.href);
        url.searchParams.delete('auth');
        history.replaceState(history.state, '', url);
      }
      const signInResult=new URLSearchParams(window.location.hash.split('?')[1]??'').get('signin');
      if(signInResult==='discord-error'||signInResult==='github-error'){
        setMethod('options');setOpen(true);
        setError(signInResult==='discord-error'?'Не удалось привязать Discord. Попробуй ещё раз':'Не удалось войти через GitHub. Попробуй ещё раз');
      }
      if(!result.user&&new URLSearchParams(window.location.hash.split('?')[1]??'').get('signin')==='choose')setOpen(true);
    }).catch(reason=>{
      if(abort.signal.aborted)return;
      if(androidAccounts() && reason instanceof Error)setConnectionError(reason.message);
      abort.abort();setMode('error');
    }).finally(()=>window.clearTimeout(deadline));
    return()=>{window.clearTimeout(deadline);abort.abort();};
  },[bootstrapRetry]);
  const sync=useCallback(async()=>{
    const currentUser=userRef.current;
    const currentLearning=learningRef.current;
    if(resetPending()||!currentUser||!currentLearning.ready||currentLearning.storageSessionIssue)return;
    if(inFlight.current){queuedSync.current=true;return;}
    if(currentLearning.profile.settings.cloudSyncAccountId!==currentUser.id)return;
    inFlight.current=true;
    let retryConflict=false,sentMutationVersion=-1;
    try{
      // A portable snapshot acknowledged for one account says nothing about another account.
      if(lastStateAccountId.current!==currentUser.id){lastState.current=null;lastStateAccountId.current=currentUser.id;}
      const progress=accountProgress(currentLearning.profile),state=portableState(currentLearning.profile),signature=JSON.stringify(state);sentMutationVersion=currentLearning.profile.settings.localMutationVersion??0;
      const result=await request<{progress:AccountProgress;state?:PortableState|null;stateRevision?:number;conflict?:boolean}>('progress',{action:'merge',progress,...(signature!==lastState.current?{state,baseStateRevision:currentLearning.profile.settings.cloudStateRevision??0}:{})},csrfRef.current,currentUser.id);
      if(resetPending()||userRef.current?.id!==currentUser.id||learningRef.current.storageSessionIssue)return;
      const editedWhileSaving=JSON.stringify(portableState(learningRef.current.profile))!==signature;
      let stateToApply=editedWhileSaving||result.conflict?null:result.state;
      let conflicts:PortableStateConflict[]=[];
      if(result.conflict&&result.state){
        const latest=portableState(learningRef.current.profile);
        let base:PortableState|undefined;
        try{base=typeof currentLearning.profile.settings.lastSyncedSnapshot==='string'?JSON.parse(currentLearning.profile.settings.lastSyncedSnapshot) as PortableState:undefined;}catch{}
        const cloudMerge=mergePortableStates(base,state,result.state);
        const liveMerge=editedWhileSaving?mergePortableStates(state,latest,cloudMerge.state):cloudMerge;
        stateToApply=liveMerge.state;conflicts=[...cloudMerge.conflicts,...liveMerge.conflicts];
      }
      await learningRef.current.mergeCloudProgress(result.progress,stateToApply,result.stateRevision,conflicts);
      lastState.current=result.state===undefined?(result.conflict?null:signature):result.state===null?null:JSON.stringify(result.state);
      if(!result.conflict) await learningRef.current.acknowledgeCloudSnapshot(sentMutationVersion,signature,result.stateRevision??currentLearning.profile.settings.cloudStateRevision??0);
      retryConflict=result.conflict===true&&(result.stateRevision??currentLearning.profile.settings.cloudStateRevision??0)!==(currentLearning.profile.settings.cloudStateRevision??0);
      if(syncError.current){const resolved=syncError.current;setError(current=>current===resolved?'':current);syncError.current=null;}
    }catch(reason){const message=reason instanceof Error?reason.message:'Синхронизация не выполнена';syncError.current=message;setError(message);}
    finally{
      const latestSettings=learningRef.current.profile.settings;
      const newerUnsynced=(latestSettings.localMutationVersion??0)>sentMutationVersion&&(latestSettings.localMutationVersion??0)>(latestSettings.lastSyncedMutationVersion??0);
      const retry=retryConflict||queuedSync.current||newerUnsynced;queuedSync.current=false;inFlight.current=false;
      if(retry)window.setTimeout(()=>void sync(),1200);
    }
  },[]);
  // A focus refresh can return a new user object for the same session. Keep its
  // read, but cancel it as soon as the account or the writable profile changes.
  useEffect(()=>()=>{profileRead.current?.abort();profileRead.current=null;},
    [mode,learning.ready,learning.storageSessionIssue,learning.profile.settings.cloudSyncAccountId,user?.id]);
  useEffect(()=>{
    if(resetPending()||mode!=='real'||!learning.ready||learning.storageSessionIssue||replacingOnSignOut.current||profileRead.current)return;
    const bound=learning.profile.settings.cloudSyncAccountId;
    if(user?.id===bound||(!user&&!bound))return;
    const abort=new AbortController();profileRead.current=abort;
    const currentScope=()=>!abort.signal.aborted&&!resetPending()&&userRef.current?.id===user?.id&&!learningRef.current.storageSessionIssue;
    void (async()=>{
      if(!user){const guest=await loadScopedProfile('guest')??createProfile();if(currentScope())await replaceLocalProfile(guest);return;}
      const response=await request<{progress:AccountProgress;state?:PortableState|null;stateRevision?:number}>('progress',{action:'read'},csrfRef.current,user.id,abort.signal);
      if(!currentScope())return;
      const scoped=await loadScopedProfile('account:'+user.id);
      const cached=scoped?.settings.cloudSyncAccountId===user.id?scoped:undefined;
      const base=cached??(response.state?createProfile():bound?await loadScopedProfile('guest')??createProfile():learningRef.current.profile);
      let next=mergeAccountProgressWithLocal(base,response.progress);
      const localState=portableState(base),localVersion=base.settings.localMutationVersion,lastSyncedVersion=base.settings.lastSyncedMutationVersion;
      const hasSyncMetadata=Number.isSafeInteger(localVersion)&&Number.isSafeInteger(lastSyncedVersion);
      const hasPendingLocalChanges=(localVersion??0)>(lastSyncedVersion??0);
      let conflicts:ReturnType<typeof mergePortableStates>['conflicts']=[];
      let migratedLocalVersion=localVersion??0,migratedSyncedVersion=lastSyncedVersion??0,migratedSnapshot=base.settings.lastSyncedSnapshot;
      if(response.state&&cached&&!hasSyncMetadata&&!hasPendingLocalChanges){
        if(JSON.stringify(localState)===JSON.stringify(response.state)){
          const restored=preservePrivateCode(base,response.state);
          next={...next,...restored,dynamicLearning:mergeDynamicLearning(base.dynamicLearning,restored.dynamicLearning)};
          migratedSnapshot=JSON.stringify(response.state);migratedLocalVersion=migratedSyncedVersion=0;
        }else{
          const migrated=reconcileLegacyPortableState(localState,response.state,base.settings.cloudStateRevision??0,response.stateRevision??0);conflicts=migrated.conflicts;
          const restored=preservePrivateCode(base,migrated.state);
          next={...next,...restored};
          migratedSnapshot=JSON.stringify(response.state);migratedLocalVersion=migrated.pending?Math.max(1,localVersion??0):0;migratedSyncedVersion=0;
        }
      }else if(response.state&&!hasPendingLocalChanges){
        const restored=preservePrivateCode(base,response.state);
        next={...next,...restored,dynamicLearning:mergeDynamicLearning(base.dynamicLearning,restored.dynamicLearning),settings:response.state.settings};
        migratedSnapshot=JSON.stringify(response.state);migratedSyncedVersion=migratedLocalVersion;
      } else if(response.state&&hasPendingLocalChanges){
        let snapshot:PortableState|undefined;try{snapshot=typeof migratedSnapshot==='string'?JSON.parse(migratedSnapshot) as PortableState:undefined;}catch{}
        const reconciled=mergePortableStates(snapshot,localState,response.state);conflicts=reconciled.conflicts;
        // Reconcile portable fields first, then prefer the hydrated copies of matching attempts.
        const restored=preservePrivateCode(base,reconciled.state);
        next={...next,...restored,dynamicLearning:mergeDynamicLearning(restored.dynamicLearning,base.dynamicLearning)};
      }
      next=importedProfile(next);
      // Older cloud snapshots omitted customAccent even when the learner had
      // chosen one. Recover only from this account and upload it on next sync.
      const cachedAccent=appearanceSettings(cached?.settings.appearance).customAccent;
      if(cachedAccent && !next.settings.appearance?.customAccent){
        next.settings.appearance={...appearanceSettings(next.settings.appearance),customAccent:cachedAccent};
        migratedLocalVersion=Math.max(migratedLocalVersion,migratedSyncedVersion+1);
      }
      next.settings={...next.settings,forecastAi:cached?.settings.forecastAi,cloudSyncAccountId:user.id,cloudStateRevision:response.stateRevision??0,localMutationVersion:migratedLocalVersion,lastSyncedMutationVersion:migratedSyncedVersion,lastSyncedSnapshot:migratedSnapshot,syncConflicts:conflicts.length?[...(base.settings.syncConflicts??[]),...conflicts.map(conflict=>({...conflict,detectedAt:new Date().toISOString()}))].slice(-25):base.settings.syncConflicts};
      if(cached?.aiConsent)next.aiConsent=cached.aiConsent;
      if(currentScope())await replaceLocalProfile(next);
    })().catch(reason=>{if(!abort.signal.aborted){profileRead.current=null;setError(reason.message);}});
  },[mode,learning.ready,learning.storageSessionIssue,learning.profile.settings.cloudSyncAccountId,user]);
  const syncEnabled=Boolean(user&&learning.profile.settings.cloudSyncAccountId===user.id);
  useEffect(()=>{
    if(mode!=='real')return;
    let active=true;
    let revision=0;
    const refresh=()=>{
      // Popup focus can start a guest read just before the credential exchange.
      const previous=userRef.current, previousCsrf=csrfRef.current, read=++revision;
      void request<{user:AccountUser|null;csrf:string|null}>('me').then(result=>{
        if(!active||resetPending()||read!==revision||previous!==userRef.current||previousCsrf!==csrfRef.current)return;
        if(result.user?.id!==userRef.current?.id||!result.user?.admin)setDirectoryOpen(false);
        setUser(result.user);userRef.current=result.user;setCsrf(result.csrf??'');csrfRef.current=result.csrf??'';
      }).catch(()=>{});
    };
    window.addEventListener('focus',refresh);
    return()=>{active=false;window.removeEventListener('focus',refresh);};
  },[mode]);
  // Automatic only inside the active account scope; guest data is kept separately.
  const progressKey=JSON.stringify([learning.profile.completed,learning.profile.attempts,learning.profile.lessonLearning,learning.profile.lessonPractice,learning.profile.settings,learning.profile.learningPreferences,learning.profile.languageLearning,learning.profile.dynamicLearning,learning.profile.exerciseVariants,learning.profile.selectedCourseId,learning.profile.onboardingDraft]);
  useEffect(()=>{
    if(!syncEnabled||!learning.ready||learning.storageSessionIssue)return;
    const timer=window.setTimeout(()=>void sync(),1200);
    return()=>window.clearTimeout(timer);
  },[syncEnabled,learning.ready,learning.storageSessionIssue,progressKey,sync]);
  useEffect(()=>{
    if(!syncEnabled)return;
    const ping=()=>{
      const currentUser=userRef.current;
      if(resetPending()||document.visibilityState!=='visible'||!currentUser||learningRef.current.storageSessionIssue)return;
      const route=window.location.hash.split('?')[0].replace('#','').split('/')[1];
      void request('activity',{page:pageFromRoute(route)},csrfRef.current,currentUser.id).catch(()=>{});
      void sync();
    };
    const timer=window.setInterval(ping,60000);
    window.addEventListener('hashchange',ping);window.addEventListener('focus',ping);
    ping();
    return()=>{window.clearInterval(timer);window.removeEventListener('hashchange',ping);window.removeEventListener('focus',ping);};
  },[syncEnabled,sync]);
  const acceptLogin=(result:{user:AccountUser;csrf:string})=>{
    if(resetPending())return;
    setUser(result.user);userRef.current=result.user;setCsrf(result.csrf);csrfRef.current=result.csrf;
    setEmailCsrf('');setCode('');setMethod('options');setOpen(!result.user.username);
    if(window.location.hash.startsWith('#/onboarding'))window.location.hash='#/';
  };
  const login=async(credential:string,challengeCsrf:string)=>{
    setBusy(true);setError('');
    try{
      const current=userRef.current;
      const result=await request<{user:AccountUser;csrf:string}>('google',{credential,...(current?{link:true,sessionCsrf:csrfRef.current}:{})},challengeCsrf,current?.id);
      if(current){if(userRef.current?.id===current.id)setUser(result.user);}else acceptLogin(result);
    }finally{setBusy(false);}
  };
  const google=useGoogleLogin({enabled:mode==='real'&&(!user||open),clientId,onLogin:login});
  const startLink=async(provider:'github'|'discord')=>{
    const current=userRef.current;if(!current)throw new Error('Войди в аккаунт');
    const {url}=await request<{url:string}>(provider+'/link',{},csrfRef.current,current.id);
    const destination=new URL(url);
    if(provider==='github'?(destination.origin!=='https://github.com'||destination.pathname!=='/login/oauth/authorize'):(destination.origin!=='https://discord.com'||destination.pathname!=='/oauth2/authorize'))throw new Error('Некорректный адрес входа');
    window.location.assign(destination.href);
  };
  const verifyEmail=async(value:string)=>{
    if(emailVerifying.current||value.length!==6||!emailCsrf)return;
    emailVerifying.current=true;setBusy(true);setError('');
    const linkingUser=userRef.current;
    try{
      const result=await request<{user:AccountUser;csrf:string}>(linkingUser?'email/link/verify':'email/verify',{code:value,...(linkingUser?{sessionCsrf:csrfRef.current}:{})},emailCsrf,linkingUser?.id);
      if(resetPending()||(linkingUser&&userRef.current?.id!==linkingUser.id))return;
      setEmailVerified(true);rememberEmail(email);setRememberedEmail(email.trim().toLowerCase());
      await new Promise(resolve=>window.setTimeout(resolve,matchMedia('(prefers-reduced-motion: reduce)').matches?100:560));
      if(resetPending()||(linkingUser&&userRef.current?.id!==linkingUser.id))return;
      if(linkingUser){setUser(result.user);setEmailCsrf('');setCode('');setMethod('options');}
      else{window.location.hash='#/';acceptLogin(result);}
    }catch(reason){setError(reason instanceof Error?reason.message:'Не удалось проверить код');}
    finally{emailVerifying.current=false;setBusy(false);}
  };
  const startEmailCode=()=>{
    const current=userRef.current;
    return request<{csrf:string;retryAfter:number}>(current?'email/link/start':'email/start',{email:email.trim(),language:currentInterfaceLanguage()},current?csrfRef.current:undefined,current?.id);
  };
  const projects=useCallback(async(body:Record<string,unknown>,signal?:AbortSignal)=>{
    const id=userRef.current?.id;
    if(resetPending()||!id||learningRef.current.profile.settings.cloudSyncAccountId!==id||learningRef.current.storageSessionIssue)throw new Error('Войди в аккаунт для синхронизации проектов');
    const result=await request<ProjectSyncReply>('projects',body,csrfRef.current,id,signal);
    if(resetPending()||userRef.current?.id!==id||learningRef.current.profile.settings.cloudSyncAccountId!==id||learningRef.current.storageSessionIssue)throw new Error('Аккаунт изменился во время синхронизации');
    if(!Number.isSafeInteger(result.revision)||result.revision<0||!Array.isArray(result.history)||result.history.length>5||result.history.some(item=>!Number.isSafeInteger(item.revision)||item.revision<1||!Number.isFinite(item.updatedAt))||result.conflict!==undefined&&typeof result.conflict!=='boolean')throw new Error('Некорректный ответ синхронизации проектов');
    return {...result,library:validateProjectLibrary(result.library)};
  },[]);
  const resetSession=async()=>{
    if(busy)throw new Error('Дождись завершения входа или изменения аккаунта');
    setResetPending(true);googleApi()?.disableAutoSelect();
    try{
      const offlineAndroid = isAndroidPreview() && !isAndroidSharedServer() && !androidAccounts();
      const session = mode !== 'real' || offlineAndroid ? { user: null, csrf: null }
        : await request<{user:AccountUser|null;csrf:string|null}>('me');
      if(session.user)await request('logout',{all:true},session.csrf??'',session.user.id);
      setUser(null);userRef.current=null;setCsrf('');csrfRef.current='';setOpen(false);
    }catch(reason){setResetPending(false);throw reason;}
  };
  const signOut=async(switchAccount=false)=>{
    if(!user||busy)return;
    setBusy(true);setError('');
    try{
      await sync();await request('logout',{},csrf,user.id);
      // The profile replacement triggers a reload. Set its destination first and
      // keep the session effect from starting a second guest transaction.
      replacingOnSignOut.current=true;
      setUser(null);userRef.current=null;setCsrf('');setOpen(false);googleApi()?.disableAutoSelect();
      history.replaceState(history.state,'',switchAccount?'#/?signin=choose':'#/onboarding?welcome=1');
      await replaceLocalProfile(await loadScopedProfile('guest')??createProfile());
    }catch(reason){replacingOnSignOut.current=false;setOpen(true);setError(reason instanceof Error?reason.message:'Не удалось выйти');}
    finally{setBusy(false);}
  };
  const openSwitcher=async()=>{
    if(!user||busy)return;
    setBusy(true);setError('');
    try{const result=await request<{accounts?:{slot:number|null;user:AccountUser}[]}>('saved/list',{},csrf,user.id);setSavedAccounts(Array.isArray(result.accounts)?result.accounts:[]);setSwitching(true);}
    catch(reason){setError(reason instanceof Error?reason.message:'Не удалось загрузить аккаунты');}
    finally{setBusy(false);}
  };
  const addAccount=async()=>{
    if(!user||busy)return;
    setBusy(true);setError('');
    try{await sync();await request('saved/add',{},csrf,user.id);setUser(null);userRef.current=null;setCsrf('');csrfRef.current='';setSwitching(false);setMethod('options');googleApi()?.disableAutoSelect();await replaceLocalProfile(await loadScopedProfile('guest')??createProfile());}
    catch(reason){setError(reason instanceof Error?reason.message:'Не удалось добавить аккаунт');}
    finally{setBusy(false);}
  };
  const switchTo=async(slot:number)=>{
    if(!user||busy)return;
    setBusy(true);setError('');
    try{await sync();await request('saved/switch',{slot},csrf,user.id);window.location.reload();}
    catch(reason){setError(reason instanceof Error?reason.message:'Не удалось переключить аккаунт');setBusy(false);}
  };
  return <Context.Provider value={{mode,user,emailConfigured,googleConfigured:mobileGoogle||Boolean(clientId),githubConfigured,discordConfigured,linkingConfigured,startLink,resetSession,open:show,openMenu:showMenu,openEmail:()=>showEmail(),openDirectory:()=>{setOpen(false);setDirectoryOpen(true);},google,projects}}>{children}
    <Sheet open={open} mode={menuMode&&method==='options'?'popover':'modal'} anchorElement={menuAnchor} className={'account-profile-sheet'+(!user&&!menuMode?' account-guest-screen':'')+(method==='email'?' account-email-sheet':'')+(menuMode&&method==='options'?' account-profile-popover':'')} headerless={Boolean(user)&&method!=='email'} iconClose title={user?(method==='email'?t('Привязать почту'):(user.username??t('Выбери свой ник'))):t(method==='email'?(registering?'Регистрация':'Войти по почте'):'Вход и регистрация')} onClose={()=>setOpen(false)}>
      {mode==='error'&&<><p role="alert">{connectionError || t('Сервис аккаунтов временно недоступен')}</p><Button type="button" variant="secondary" onClick={()=>setBootstrapRetry(value=>value+1)}>{t('Повторить подключение')}</Button></>}
      {mode==='loading'&&open&&<p role="status">{t('Подключаем аккаунт')}</p>}
      {!user&&mode==='real'&&method==='options'&&<>
        <AccountProviders/>
        {emailConfigured&&<Button type="button" className="account-register" onClick={()=>showEmail(true)}>{t('Создать аккаунт по почте')}</Button>}
      </>}
      {mode==='real'&&method==='email'&&<form key={emailCsrf?'code':'address'} className="account-login-step" data-private onSubmit={event=>{
        event.preventDefault();setError('');
        if(emailCsrf){
          void verifyEmail(code);
        }else{
          setBusy(true);setEmailVerified(false);
          void startEmailCode().then(result=>{setEmailCsrf(result.csrf);setCode('');setResendAt(Date.now()+result.retryAfter*1000);setClock(Date.now());}).catch(reason=>setError(reason.message)).finally(()=>setBusy(false));
        }
      }}>
        {!emailCsrf?<>
          {rememberedEmail&&!editEmail ? <div className="remembered-account"><AccountAvatar name={rememberedEmail}/><div className="remembered-account-details"><strong>{rememberedEmail}</strong><button type="button" className="account-inline-action" disabled={busy} onClick={()=>{setEditEmail(true);setEmail('');setError('');}}>{t('Другая почта')}</button></div></div> : <label>{t('Твоя почта')}<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={event=>setEmail(event.target.value)} disabled={busy}/></label>}
          {!emailConfigured&&<p role="status">{t('Отправка кодов ещё не настроена')}</p>}
          <Button type="submit" disabled={busy||!emailConfigured}>{t(busy?'Отправляем код':rememberedEmail&&!editEmail?'Продолжить':'Получить код')}</Button>
        </>:<>
          <p>{t('Код отправлен на')} <strong>{email}</strong></p>
          <EmailCodeInput value={code} onChange={setCode} onComplete={value=>void verifyEmail(value)} disabled={busy} verified={emailVerified}/>
          {error&&code.length===6&&!emailVerified&&<Button type="submit" disabled={busy}>{t('Повторить проверку')}</Button>}
          <button type="button" className="account-inline-action" disabled={busy||clock<resendAt} onClick={()=>{
            setBusy(true);setError('');
            void startEmailCode().then(result=>{setEmailCsrf(result.csrf);setCode('');setResendAt(Date.now()+result.retryAfter*1000);setClock(Date.now());}).catch(reason=>setError(reason.message)).finally(()=>setBusy(false));
          }}>{t('Отправить ещё раз')}{clock<resendAt?' · '+Math.ceil((resendAt-clock)/1000):''}</button>
          <button type="button" className="account-inline-action" disabled={busy} onClick={()=>{setEmailCsrf('');setCode('');setEmail('');setEditEmail(true);setError('');}}>{t('Другая почта')}</button>
        </>}
      </form>}
      {switching&&user&&<section className="account-switcher"><h2>{t('Сменить аккаунт')}</h2>{savedAccounts.map(({slot,user:entry})=><button type="button" className="account-switch-option" key={entry.id} disabled={busy||entry.id===user.id||slot===null} onClick={()=>slot!==null&&void switchTo(slot)}><AccountAvatar name={entry.username??'?'} src={entry.avatar}/><span>{entry.username??t('Аккаунт')}</span>{entry.id===user.id&&<small>{t('Текущий')}</small>}</button>)}<Button variant="secondary" disabled={busy} onClick={()=>void addAccount()}>{t('Добавить аккаунт')}</Button><button type="button" className="account-inline-action" onClick={()=>setSwitching(false)}>{t('Назад')}</button></section>}
      {user&&method!=='email'&&!switching&&<ProfileIdentityEditor key={user.id} user={user} csrf={csrf} onChange={next=>{if(userRef.current?.id===next.id)setUser(next);}} onError={setError}/>}
      {user?.username&&method!=='email'&&!switching&&<AccountIntegrations/>}
      {error&&<p className="account-error" role="alert">{t(error)}</p>}
      {method==='email'&&<button type="button" className="account-inline-action" disabled={busy} onClick={()=>{if(emailCsrf){setEmailCsrf('');setCode('');setEditEmail(true);}else setMethod('options');setError('');}}>{t('Назад')}</button>}
      {user?.username&&method!=='email'&&!switching&&<section className="account-profile-progress">{user.admin&&<Button variant="secondary" onClick={()=>{setOpen(false);setDirectoryOpen(true);}}>{t('Аккаунты')}</Button>}<Button className="account-switcher-trigger" variant="secondary" disabled={busy} onClick={()=>void openSwitcher()}>{t('Сменить аккаунт')}</Button><button type="button" className="account-inline-action" disabled={busy} onClick={()=>void signOut()}>{t('Выйти из аккаунта')}</button></section>}
    </Sheet>
    {user?.admin&&<AccountDirectory open={directoryOpen} onClose={()=>setDirectoryOpen(false)} csrf={csrf} accountId={user.id}/>}
  </Context.Provider>;
}
