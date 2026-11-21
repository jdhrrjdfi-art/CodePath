import {GoogleLogo} from './google-logo';
import {GithubLogo} from './github-logo';
import {accountRequest} from './request';
import {useEffect,useRef,useState} from 'react';
import {Mail,RotateCw} from 'lucide-react';
import {useAccounts} from './account-context';
import {t} from '../i18n/locale';
import {surfaceMotion} from '../appearance/motion';
import {isAndroidPreview,isAndroidSharedServer} from '../platform/environment';

export function AccountProviders() {
  const account=useAccounts(),element=useRef<HTMLDivElement>(null);
  const attach=account.google.attach;
  const [githubBusy,setGithubBusy]=useState(false),[githubError,setGithubError]=useState(false);
  const offlineAndroid=isAndroidPreview()&&!isAndroidSharedServer();
  async function signInWithGithub(){
    if(githubBusy)return;
    setGithubBusy(true);setGithubError(false);
    try{
      const {url}=await accountRequest<{url:string}>('github/start',{});
      const destination=new URL(url);
      if(destination.origin!=='https://github.com'||destination.pathname!=='/login/oauth/authorize')throw new Error('Invalid provider URL');
      window.location.assign(destination.href);
    }catch{setGithubError(true);setGithubBusy(false);}
  }
  useEffect(()=>{
    const target=element.current;
    if(target)return attach(target,()=>surfaceMotion(target.parentElement,'select'));
  },[attach]);
  return <section className="account-providers" aria-label={t('Войти через')}>
    <strong>{t('Войти через')}</strong>
    <div className="account-provider-icons">
      {offlineAndroid ? <button type="button" className="account-provider-icon" disabled aria-label={t('Войти через Google')}><GoogleLogo/></button> :
      !account.google.unsupported&&<div className="google-provider-icon" aria-busy={!account.google.ready}>
        <span className="google-provider-placeholder" aria-hidden="true"><GoogleLogo/></span>
        <div ref={element}/>
      </div>}
      <button type="button" className="account-provider-icon" disabled={offlineAndroid} onClick={account.openEmail} aria-label={t('Войти по почте')} title={t('Войти по почте')}><Mail size={25}/></button>
      <button type="button" className="account-provider-icon" disabled={isAndroidPreview()||!account.githubConfigured||githubBusy}
        aria-label={t('Войти через GitHub')} title={t('Войти через GitHub')} onClick={()=>void signInWithGithub()}><GithubLogo/></button>
    </div>
    {githubError&&<p className="account-provider-error" role="alert">{t("Не удалось войти через GitHub. Попробуй ещё раз")}</p>}
    {account.google.error&&<div className="account-provider-error"><span role={account.google.unsupported?'status':'alert'}>{t(account.google.error)}</span>{!account.google.unsupported&&<button type="button" className="icon-button" onClick={account.google.retry} aria-label={t('Обновить вход')} title={t('Обновить вход')}><RotateCw size={17}/></button>}</div>}
  </section>;
}
