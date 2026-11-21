import {resetPending,setResetPending} from './reset-session';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLearning } from '../state/learning-context';
import { accountProgress, type AccountProgress } from './progress.js';
import { Sheet } from '../components/Sheet';
import { Button } from '../components/ui';
import { t } from '../i18n/locale';
import { pageFromRoute } from '../learning/navigation';
import {accountRequest as request} from './request';
import {useGoogleLogin,googleApi} from './google-login';
import {AccountProviders} from './providers';
import {portableState,preservePrivateCode,type PortableState} from './portable-state.js';
import {createProfile,loadScopedProfile,replaceLocalProfile} from '../storage/database';
import {importedProfile} from '../storage/profile-transfer';
import {mergeAccountProgressWithLocal} from './progress.js';
import {AccountAvatar,avatarFromFile} from './avatar';
import {AccountDirectory} from './directory';
import { validateProjectLibrary, type ProjectLibrary } from '../learning/projects';
import { isAndroidPreview, isAndroidSharedServer } from '../platform/environment';
export interface ProjectSyncReply {revision:number;library:ProjectLibrary;conflict?:boolean;history:{revision:number;updatedAt:number}[]}

type AccountUser = { id: string; username: string | null; admin: boolean;provider?:'google'|'email'|'github';avatar?:string|null };
type AccountState = { mode:'loading'|'real'|'demo'|'error'; user:AccountUser|null; open:()=>void;openEmail:()=>void;githubConfigured:boolean;openDirectory:()=>void;google:ReturnType<typeof useGoogleLogin>;resetSession:()=>Promise<void>;projects:(body:Record<string,unknown>,signal?:AbortSignal)=>Promise<ProjectSyncReply> };
const Context = createContext<AccountState | null>(null);
export function useAccounts() { const value=useContext(Context); if(!value) throw new Error('AccountProvider is required'); return value; }
export function AccountProvider({children}:{children:ReactNode}) {
  const learning=useLearning();
  const learningRef=useRef(learning);learningRef.current=learning;
  const [mode,setMode]=useState<AccountState['mode']>('loading');
  const [clientId,setClientId]=useState('');
  const [githubConfigured,setGithubConfigured]=useState(false);
  const [method,setMethod]=useState<'options'|'email'>('options');
  const [emailConfigured,setEmailConfigured]=useState(false),[email,setEmail]=useState(''),[emailCsrf,setEmailCsrf]=useState(''),[code,setCode]=useState('');
  const [resendAt,setResendAt]=useState(0),[clock,setClock]=useState(Date.now());
  const [user,setUser]=useState<AccountUser|null>(null);
  const [csrf,setCsrf]=useState('');
  const [bootstrapRetry,setBootstrapRetry]=useState(0);
  const userRef=useRef(user);userRef.current=user;
  const csrfRef=useRef(csrf);csrfRef.current=csrf;
  const [open,setOpen]=useState(false),[username,setUsername]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [directoryOpen,setDirectoryOpen]=useState(false);
  const avatarInput=useRef<HTMLInputElement>(null);
  const inFlight=useRef(false);
  const usernameSaving=useRef(false);
  const bootstrapping=useRef(false),lastState=useRef<string|null>(null);
  const show=useCallback(()=>{setError('');setMethod('options');setUsername(userRef.current?.username??'');setOpen(true);},[]);
  const showEmail=useCallback(()=>{setError('');setMethod('email');setOpen(true);},[]);
  useEffect(()=>{if(!open||method!=='email'||!emailCsrf)return;const timer=window.setInterval(()=>setClock(Date.now()),1000);return()=>window.clearInterval(timer);},[open,method,emailCsrf]);
  useEffect(()=>{
    setMode('loading');
    const abort=new AbortController();
    void request<{configured:boolean;clientId?:string;emailConfigured?:boolean;githubConfigured?:boolean}>('config',undefined,undefined,undefined,abort.signal).then(async config=>{
      if(!config.configured){setMode('demo');return;}
      setClientId(config.clientId!);
      setEmailConfigured(config.emailConfigured===true);
      setGithubConfigured(config.githubConfigured===true);
      const result=await request<{user:AccountUser|null;csrf:string|null}>('me',undefined,undefined,undefined,abort.signal);
      if(resetPending())return;
      setUser(result.user);setCsrf(result.csrf??'');setMode('real');
      if(result.user&&!result.user.username){setUsername('');setOpen(true);}
    }).catch(()=>{if(!abort.signal.aborted)setMode('error');});
    return()=>abort.abort();
  },[bootstrapRetry]);
  const sync=useCallback(async()=>{
    const currentUser=userRef.current;
    const currentLearning=learningRef.current;
    if(resetPending()||!currentUser||!currentLearning.ready||currentLearning.storageSessionIssue||inFlight.current)return;
    if(currentLearning.profile.settings.cloudSyncAccountId!==currentUser.id)return;
    inFlight.current=true;
    try{
      const progress=accountProgress(currentLearning.profile),state=portableState(currentLearning.profile),signature=JSON.stringify(state);
      const result=await request<{progress:AccountProgress;state?:PortableState|null;stateRevision?:number}>('progress',{action:'merge',progress,...(signature!==lastState.current?{state,baseStateRevision:currentLearning.profile.settings.cloudStateRevision??0}:{})},csrfRef.current,currentUser.id);
      if(resetPending()||userRef.current?.id!==currentUser.id||learningRef.current.storageSessionIssue)return;
      await learningRef.current.mergeCloudProgress(result.progress,result.state,result.stateRevision);
      lastState.current=result.state?JSON.stringify(result.state):signature;
    }catch(reason){setError(reason instanceof Error?reason.message:'Синхронизация не выполнена');}
    finally{inFlight.current=false;}
  },[]);
  useEffect(()=>{
    if(resetPending()||mode!=='real'||!learning.ready||learning.storageSessionIssue||bootstrapping.current)return;
    const bound=learning.profile.settings.cloudSyncAccountId;
    if(user?.id===bound||(!user&&!bound))return;
    bootstrapping.current=true;
    void (async()=>{
      if(!user){await replaceLocalProfile(await loadScopedProfile('guest')??createProfile());return;}
      const response=await request<{progress:AccountProgress;state?:PortableState|null;stateRevision?:number}>('progress',{action:'read'},csrfRef.current,user.id);
      if(resetPending()||userRef.current?.id!==user.id)return;
      const cached=await loadScopedProfile('account:'+user.id);
      const base=cached??(response.state?createProfile():bound?await loadScopedProfile('guest')??createProfile():learningRef.current.profile);
      let next=mergeAccountProgressWithLocal(base,response.progress);
      if(response.state&&(!cached||(cached.settings.cloudStateRevision??0)!==(response.stateRevision??0)))next={...next,...preservePrivateCode(base,response.state),settings:response.state.settings};
      next=importedProfile(next);
      next.settings={...next.settings,forecastAi:cached?.settings.forecastAi,cloudSyncAccountId:user.id,cloudStateRevision:response.stateRevision??0};
      if(cached?.aiConsent)next.aiConsent=cached.aiConsent;
      await replaceLocalProfile(next);
    })().catch(reason=>{bootstrapping.current=false;setError(reason.message);});
  },[mode,learning.ready,learning.storageSessionIssue,learning.profile.settings.cloudSyncAccountId,user]);
  const syncEnabled=Boolean(user&&learning.profile.settings.cloudSyncAccountId===user.id);
  useEffect(()=>{
    if(mode!=='real')return;
    let active=true;
    const refresh=()=>{
      void request<{user:AccountUser|null;csrf:string|null}>('me').then(result=>{
        if(!active)return;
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
    setUser(result.user);userRef.current=result.user;setCsrf(result.csrf);csrfRef.current=result.csrf;setUsername(result.user.username??'');
    setEmailCsrf('');setCode('');setOpen(!result.user.username);
  };
  const login=async(credential:string,challengeCsrf:string)=>{
    setBusy(true);setError('');
    try{
      const result=await request<{user:AccountUser;csrf:string}>('google',{credential},challengeCsrf);
      acceptLogin(result);
    }finally{setBusy(false);}
  };
  const google=useGoogleLogin({enabled:mode==='real'&&!user,clientId,onLogin:login});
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
      const offlineAndroid = isAndroidPreview() && !isAndroidSharedServer();
      const session = mode === 'demo' || offlineAndroid ? { user: null, csrf: null }
        : await request<{user:AccountUser|null;csrf:string|null}>('me');
      if(session.user)await request('logout',{},session.csrf??'',session.user.id);
      setUser(null);userRef.current=null;setCsrf('');csrfRef.current='';setOpen(false);
    }catch(reason){setResetPending(false);throw reason;}
  };
  return <Context.Provider value={{mode,user,githubConfigured,resetSession,open:show,openEmail:showEmail,openDirectory:()=>{setOpen(false);setDirectoryOpen(true);},google,projects}}>{children}
    <Sheet open={open} className="account-profile-sheet" title={user?(user.username??t('Выбери свой ник')):t(method==='email'?'Войти по почте':'Войти через')} onClose={()=>setOpen(false)}>
      {mode==='error'&&<><p role="alert">{t('Сервис аккаунтов временно недоступен')}</p><Button type="button" variant="secondary" onClick={()=>setBootstrapRetry(value=>value+1)}>{t('Повторить подключение')}</Button></>}
      {mode==='loading'&&open&&<p role="status">{t('Подключаем аккаунт')}</p>}
      {!user&&mode==='real'&&method==='options'&&<AccountProviders/>}
      {!user&&mode==='real'&&method==='email'&&<form data-private onSubmit={event=>{
        event.preventDefault();setBusy(true);setError('');
        if(emailCsrf){
          void request<{user:AccountUser;csrf:string}>('email/verify',{code},emailCsrf).then(acceptLogin).catch(reason=>setError(reason.message)).finally(()=>setBusy(false));
        }else{
          void request<{csrf:string;retryAfter:number}>('email/start',{email:email.trim()}).then(result=>{setEmailCsrf(result.csrf);setCode('');setResendAt(Date.now()+result.retryAfter*1000);setClock(Date.now());}).catch(reason=>setError(reason.message)).finally(()=>setBusy(false));
        }
      }}>
        {!emailCsrf?<>
          <label>{t('Твоя почта')}<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={event=>setEmail(event.target.value)} disabled={busy}/></label>
          {!emailConfigured&&<p role="status">{t('Отправка кодов ещё не настроена')}</p>}
          <Button type="submit" disabled={busy||!emailConfigured}>{t(busy?'Отправляем код':'Получить код')}</Button>
        </>:<>
          <p>{t('Код отправлен на')} <strong>{email}</strong></p>
          <label>{t('Код из письма')}<input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event=>setCode(event.target.value.replace(/\D/g,''))} disabled={busy}/></label>
          <Button type="submit" disabled={busy||code.length!==6}>{t('Войти')}</Button>
          <Button type="button" variant="secondary" disabled={busy||clock<resendAt} onClick={()=>{
            setBusy(true);setError('');
            void request<{csrf:string;retryAfter:number}>('email/start',{email:email.trim()}).then(result=>{setEmailCsrf(result.csrf);setCode('');setResendAt(Date.now()+result.retryAfter*1000);setClock(Date.now());}).catch(reason=>setError(reason.message)).finally(()=>setBusy(false));
          }}>{t('Отправить ещё раз')}{clock<resendAt?' · '+Math.ceil((resendAt-clock)/1000):''}</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={()=>{setEmailCsrf('');setCode('');setError('');}}>{t('Другая почта')}</Button>
        </>}
      </form>}
      {user&&<div className="profile-photo-editor">
        <AccountAvatar name={user.username??'?'} src={user.avatar} large/>
        <Button variant="secondary" disabled={busy} onClick={()=>avatarInput.current?.click()}>{t('Изменить фотографию')}</Button>
        {user.avatar&&<Button variant="ghost" disabled={busy} onClick={()=>{
          setBusy(true);setError('');void request<{user:AccountUser}>('avatar',{avatar:null},csrf,user.id).then(result=>setUser(result.user)).catch(reason=>setError(reason.message)).finally(()=>setBusy(false));
        }}>{t('Убрать фотографию')}</Button>}
        <input ref={avatarInput} type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label={t('Фотография профиля')} onChange={event=>{
          const file=event.target.files?.[0];event.target.value='';if(!file)return;
          setBusy(true);setError('');const id=user.id;
          void avatarFromFile(file).then(avatar=>request<{user:AccountUser}>('avatar',{avatar},csrf,id)).then(result=>{if(userRef.current?.id===id)setUser(result.user);}).catch(reason=>setError(reason.message)).finally(()=>setBusy(false));
        }}/>
      </div>}
      {user&&<form data-private onSubmit={event=>{
        event.preventDefault();
        if(usernameSaving.current||busy)return;
        if(!/^[A-Za-z0-9_]{3,24}$/.test(username)){setError('От 3 до 24 символов: латинские буквы, цифры и подчёркивание');return;}
        usernameSaving.current=true;
        setBusy(true);setError('');
        void request<{user:AccountUser}>('username',{username},csrf,user.id).then(result=>{setUser(result.user);setUsername(result.user.username!);setOpen(false);}).catch(reason=>setError(reason.message)).finally(()=>{usernameSaving.current=false;setBusy(false);});
      }}>
        <label>{t('Имя пользователя')}<span className="username-field"><span aria-hidden="true">@</span><input type="text" autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={25} value={username} disabled={busy} onChange={event=>{setUsername(event.target.value.replace(/^@+/,'').slice(0,24));setError('');}}/></span></label>
        <Button type="submit" disabled={busy}>{t('Сохранить')}</Button>
      </form>}
      {error&&<p className="account-error" role="alert">{t(error)}</p>}
      {user&&<section className="account-profile-progress"><Button variant="secondary" disabled={busy} onClick={()=>{
        setBusy(true);setError('');
        void (async()=>{await sync();await request('logout',{},csrf,user.id);setUser(null);userRef.current=null;setCsrf('');googleApi()?.disableAutoSelect();await replaceLocalProfile(await loadScopedProfile('guest')??createProfile());})().catch(reason=>setError(reason.message)).finally(()=>setBusy(false));
      }}>{t('Выйти из аккаунта')}</Button></section>}
    </Sheet>
    {user?.admin&&<AccountDirectory open={directoryOpen} onClose={()=>setDirectoryOpen(false)} csrf={csrf} accountId={user.id}/>}
  </Context.Provider>;
}
