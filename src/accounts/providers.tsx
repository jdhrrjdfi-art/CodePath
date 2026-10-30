import {GoogleLogo} from './google-logo';
import {useEffect,useRef} from 'react';
import {Mail,RotateCw} from 'lucide-react';
import {useAccounts} from './account-context';
import {t} from '../i18n/locale';

export function AccountProviders(){
  const account=useAccounts(),element=useRef<HTMLDivElement>(null);
  const attach=account.google.attach;
  useEffect(()=>{if(!element.current)return;return attach(element.current);},[attach]);
  return <section className="account-providers" aria-label={t('Войти через')}>
    <strong>{t('Войти через')}</strong>
    <div className="account-provider-icons">
      {!account.google.unsupported&&<div className="google-provider-icon" aria-busy={!account.google.ready}>
        {!account.google.ready&&<span className="google-provider-placeholder" aria-hidden="true"><GoogleLogo/></span>}
        <div ref={element}/>
      </div>}
      <button type="button" className="account-provider-icon" onClick={account.openEmail} aria-label={t('Войти по почте')} title={t('Войти по почте')}><Mail size={25}/></button>
    </div>
    {account.google.error&&<div className="account-provider-error"><span role={account.google.unsupported?'status':'alert'}>{t(account.google.error)}</span>{!account.google.unsupported&&<button type="button" className="icon-button" onClick={account.google.retry} aria-label={t('Обновить вход')} title={t('Обновить вход')}><RotateCw size={17}/></button>}</div>}
  </section>;
}
