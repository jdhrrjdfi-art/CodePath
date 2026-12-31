import {GoogleLogo} from './google-logo';
import {GithubLogo} from './github-logo';
import {DiscordLogo} from './discord-logo';
import {accountRequest} from './request';
import {useEffect,useRef,useState} from 'react';
import {Mail,RotateCw} from 'lucide-react';
import {useAccounts} from './account-context';
import {t} from '../i18n/locale';
import {isAndroidPreview,isAndroidSharedServer} from '../platform/environment';
import { androidAccounts, androidSignIn } from './android-request';

export function AccountProviders() {
  const account=useAccounts(),element=useRef<HTMLDivElement>(null);
  const attach=account.google.attach;
  const [githubBusy,setGithubBusy]=useState(false),[githubError,setGithubError]=useState('');
  const offlineAndroid=isAndroidPreview()&&!isAndroidSharedServer();
  const appSignIn=androidSignIn();
  async function signInWithGithub(provider:'github'|'discord'='github'){
    if (appSignIn) { appSignIn.postMessage(provider); return; }
    if(githubBusy)return;
    setGithubBusy(true);setGithubError('');
    try{
      const {url}=await accountRequest<{url:string}>(provider+'/start',{},undefined,undefined,AbortSignal.timeout(12000));
      const destination=new URL(url);
      if(provider==='github'?(destination.origin!=='https://github.com'||destination.pathname!=='/login/oauth/authorize'):(destination.origin!=='https://discord.com'||destination.pathname!=='/oauth2/authorize'))throw new Error('Invalid provider URL');
      window.location.assign(destination.href);
    }catch{setGithubError(provider==='discord'?'Не удалось войти через Discord. Попробуй ещё раз':'Не удалось войти через GitHub. Попробуй ещё раз');setGithubBusy(false);}
  }
  useEffect(()=>{
    const restore=()=>setGithubBusy(false);
    window.addEventListener('pageshow',restore);
    return()=>window.removeEventListener('pageshow',restore);
  },[]);
  useEffect(()=>{
    const target=element.current;
    if(target)return attach(target);
  },[attach,account.googleConfigured]);
  return <section className="account-providers" aria-label={t('Войти через')}>
    <strong>{t('Войти через')}</strong>
    <div className="account-provider-icons">
      {appSignIn && account.googleConfigured && <button type="button" className="account-provider-icon"
        aria-label={t('Войти через Google')} title={t('Войти через Google')} onClick={()=>appSignIn.postMessage('google')}><GoogleLogo/></button>}
      {!isAndroidPreview() && account.googleConfigured&&!account.google.unsupported&&<div className="google-provider-icon" aria-busy={!account.google.ready}>
        <span className="google-provider-placeholder" aria-hidden="true"><GoogleLogo monochrome/></span>
        <div ref={element}/>
      </div>}
      <button type="button" className="account-provider-icon" disabled={offlineAndroid && !androidAccounts()} onClick={account.openEmail} aria-label={t('Войти по почте')} title={t('Войти по почте')}><Mail size={25}/></button>
      {(!isAndroidPreview() || appSignIn) && account.githubConfigured && <button type="button" className="account-provider-icon" disabled={githubBusy}
        aria-label={t('Войти через GitHub')} title={t('Войти через GitHub')} onClick={()=>void signInWithGithub()}><GithubLogo/></button>}
      {(!isAndroidPreview() || appSignIn) && account.discordConfigured && <button type="button" className="account-provider-icon" disabled={githubBusy}
        aria-label={t('Войти через Discord')} title={t('Войти через Discord')} onClick={()=>void signInWithGithub('discord')}><DiscordLogo/></button>}
    </div>
    {githubError&&<p className="account-provider-error" role="alert">{t(githubError)}</p>}
    {!isAndroidPreview()&&!account.google.unsupported&&account.google.error&&<div className="account-provider-error"><span role="alert">{t(account.google.error)}</span><button type="button" className="icon-button" onClick={account.google.retry} aria-label={t('Обновить вход')} title={t('Обновить вход')}><RotateCw size={17}/></button></div>}
  </section>;
}
