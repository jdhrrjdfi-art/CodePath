import {useEffect,useRef,useState} from 'react';
import {Check,Mail,TriangleAlert} from 'lucide-react';
import {DiscordLogo} from './discord-logo';
import {useAccounts} from './account-context';
import {GoogleLogo} from './google-logo';
import {GithubLogo} from './github-logo';
import {t} from '../i18n/locale';

export function AccountIntegrations(){
  const account=useAccounts(),google=useRef<HTMLDivElement>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const providers=account.user?.linkedProviders??[account.user?.provider];
  const linked=(provider:string)=>providers.includes(provider as 'google'|'email'|'github'|'discord');
  const canLink=account.linkingConfigured;
  const configured=(provider:string)=>provider==='email'?account.emailConfigured:provider==='google'?account.googleConfigured:provider==='github'?account.githubConfigured:account.discordConfigured;
  useEffect(()=>{if(google.current&&canLink&&account.googleConfigured&&!linked('google'))return account.google.attach(google.current);},[account.google.attach,canLink,account.googleConfigured,account.user]);
  const link=async(provider:'github'|'discord')=>{setBusy(true);setError('');try{await account.startLink(provider);}catch(reason){setError(reason instanceof Error?reason.message:'Не удалось подключить');setBusy(false);}};
  // A live GIS error only describes the browser's ability to start a new
  // Google link. The server-confirmed linkedProviders list remains the source
  // of truth for an already linked identity.
  const googleLinkError=!linked('google')?account.google.error:'';
  const healthy=(provider:string)=>linked(provider);
  const cls=(provider:string)=>'profile-integration'+(healthy(provider)?' is-linked':'')+((!canLink||!configured(provider))&&!healthy(provider)?' is-unavailable':'');
  const mark=(provider:string)=>provider==='google'&&googleLinkError?<TriangleAlert className="integration-check" size={18} aria-label={t('Ошибка подключения')}/>:linked(provider)?<Check className="integration-check" size={18} aria-label={t('Подключено')}/>:!canLink||!configured(provider)?<small>{t('Не настроено')}</small>:null;
  return <section className="profile-integrations"><h3>{t('Интеграции')}</h3><div className="profile-integration-options">
    <button type="button" className={cls('email')} disabled={linked('email')||!canLink||!account.emailConfigured} onClick={account.openEmail}><Mail size={21}/><span>e-mail</span>{mark('email')}</button>
    {linked('google')||!canLink||!account.googleConfigured?<button type="button" className={cls('google')} disabled><GoogleLogo monochrome/><span>Google</span>{mark('google')}</button>:<div className={cls('google')+' profile-integration-google'}><div className="profile-google-link"><GoogleLogo monochrome/><div ref={google}/></div><span>Google</span></div>}
    <button type="button" className={cls('github')} disabled={busy||linked('github')||!canLink||!account.githubConfigured} onClick={()=>void link('github')}><GithubLogo/><span>GitHub</span>{mark('github')}</button>
    <button type="button" className={cls('discord')} disabled={busy||linked('discord')||!canLink||!account.discordConfigured} onClick={()=>void link('discord')}><DiscordLogo/><span>Discord</span>{mark('discord')}</button>
  </div>{!canLink&&<p className="profile-integrations-note">{t('Другие способы входа пока нельзя привязать к этому аккаунту')}</p>}{error&&<p role="alert">{t(error)}</p>}{googleLinkError&&<p role="alert">{t(googleLinkError)}</p>}</section>;
}
