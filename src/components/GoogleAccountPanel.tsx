import { GoogleLogo } from '../accounts/google-logo';
import { t } from '../i18n/locale';
import { isLocalAccountDemo } from '../platform/environment';
import { useLearning } from '../state/learning-context';
import { useState } from 'react';
import { Sheet } from './Sheet';
import { Button } from './ui';
import { useAccounts } from '../accounts/account-context';
import {AccountProviders} from '../accounts/providers';
import {AccountAvatar} from '../accounts/avatar';


export function GoogleAccountPanel({ profileAccess = false, onlySignedIn = false }: { profileAccess?: boolean; onlySignedIn?: boolean }) {
  const account=useAccounts();
  const {profile}=useLearning();
  if(account.mode==='loading')return profileAccess?<span className="profile-identity" role="status">{t('Подключаем аккаунт')}</span>:null;
  if(onlySignedIn && !(account.user || account.mode==='demo' && isLocalAccountDemo() && profile.settings.demoAccount)) return null;
  if(account.mode==='demo') return <DemoGoogleAccountPanel profileAccess={profileAccess}/>;
  const name=account.user?.username??t(account.user?'Выбери свой ник':'Гость');
  if(!profileAccess&&account.user)return null;
  return profileAccess?<button type="button" className="profile-identity" aria-label={name} aria-haspopup="dialog" onClick={event=>account.openMenu(event.currentTarget)}>
    <AccountAvatar name={name} src={account.user?.avatar}/><span>{name}</span>
  </button>:<div className="google-account-panel"><AccountProviders/></div>;
}

function DemoGoogleAccountPanel({ profileAccess = false }: { profileAccess?: boolean }) {
  const { profile, updateSettings } = useLearning();
  const [open, setOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  const [anchor,setAnchor]=useState<HTMLElement|null>(null);
  const available = isLocalAccountDemo();
  const signedIn = available && profile.settings.demoAccount === true;
  const name = profile.settings.demoUsername || t('Демо-профиль');
  if (signedIn && !profileAccess) return null;
  const editProfile = (trigger?:HTMLElement) => { if(trigger)setAnchor(trigger);setUsername(profile.settings.demoUsername ?? ''); setError(''); setOpen(true); };
  return <>
    {profileAccess ? <button type="button" className="profile-identity" onClick={event=>editProfile(event.currentTarget)}>
      <span className="user-avatar">{signedIn ? name.slice(0, 1).toUpperCase() : t('Гость').slice(0,1)}</span>
      <span>{signedIn ? name : t('Гость')}</span>
    </button> : <div className="google-account-panel">
    <button type="button" className="google-account-button" disabled={!available} onClick={()=>editProfile()}>
      <span className="google-account-logo"><GoogleLogo /></span>
      <span className="google-account-copy"><strong>{t('Войти через Google')}</strong><small>{available ? t('Демо - без подключения к Google') : t('Вход пока недоступен')}</small></span>
    </button>
  </div>}
    <Sheet open={open} mode={profileAccess?'popover':'modal'} anchorElement={anchor} className={'account-profile-sheet'+(profileAccess?' account-profile-popover':'')} title={signedIn ? name : t('Выбери свой ник')} onClose={() => setOpen(false)}>
      <form data-private onSubmit={event => {
        event.preventDefault();
        const next = username.trim().replace(/^@+/, '');
        if (!/^[a-zA-Z0-9_]{3,24}$/.test(next)) { setError(t('От 3 до 24 символов: латинские буквы, цифры и подчёркивание')); return; }
        updateSettings({ demoAccount: true, demoUsername: next });
        setOpen(false);
      }}>
        <label>{t('Имя пользователя')}<span className="username-field"><span aria-hidden="true">@</span><input type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={25} value={username} onChange={event => { setUsername(event.target.value.replace(/^@+/, '').slice(0, 24)); setError(''); }} /></span></label>
        <p>{t('Ник сохраняется на этом устройстве - общая проверка занятости появится с настоящими аккаунтами')}</p>
        {error && <p role="alert">{error}</p>}
        <Button type="submit">{signedIn ? t('Сохранить') : t('Создать профиль')}</Button>
      </form>
      {signedIn && <section className="account-profile-progress">
        <h3>{t('Твой прогресс')}</h3>
        <p>{t('Завершено занятий')}: {Object.keys(profile.completed).length}</p>
        <p>{t('Проверок решений')}: {profile.attempts.length}</p>
        <p>{t('Успешных проверок')}: {profile.attempts.filter(attempt => attempt.passed).length}</p>
        <Button variant="secondary" onClick={() => { updateSettings({ demoAccount: false }); setOpen(false); }}>{t('Выйти из демо-профиля')}</Button>
      </section>}
    </Sheet>
  </>;
}
