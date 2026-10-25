import { t } from '../i18n/locale';
import { isLocalAccountDemo } from '../platform/environment';
import { useLearning } from '../state/learning-context';
import { useState } from 'react';
import { Sheet } from './Sheet';
import { Button } from './ui';
import { useAccounts } from '../accounts/account-context';
import {AccountProviders} from '../accounts/providers';
import {AccountAvatar} from '../accounts/avatar';

function GoogleLogo() {
  return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
    <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-1.99 3.02v2.51h3.23c1.89-1.74 2.98-4.31 2.98-7.36Z" />
    <path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.41l-3.23-2.51c-.9.6-2.04.96-3.39.96-2.61 0-4.82-1.76-5.61-4.12H3.05v2.59A10 10 0 0 0 12 22Z" />
    <path fill="#FBBC05" d="M6.39 13.92a6 6 0 0 1 0-3.84V7.49H3.05a10 10 0 0 0 0 9.02l3.34-2.59Z" />
    <path fill="#EA4335" d="M12 5.96c1.47 0 2.79.51 3.82 1.51l2.87-2.87A9.64 9.64 0 0 0 12 2a10 10 0 0 0-8.95 5.49l3.34 2.59C7.18 7.72 9.39 5.96 12 5.96Z" />
  </svg>;
}

export function GoogleAccountPanel({ profileAccess = false, onlySignedIn = false }: { profileAccess?: boolean; onlySignedIn?: boolean }) {
  const account=useAccounts();
  const {profile}=useLearning();
  if(onlySignedIn && !(account.user || account.mode==='demo' && isLocalAccountDemo() && profile.settings.demoAccount)) return null;
  if(account.mode==='demo') return <DemoGoogleAccountPanel profileAccess={profileAccess}/>;
  const name=account.user?.username??t(account.user?'Выбери свой ник':'Разработчик');
  if(!profileAccess&&account.user)return null;
  return profileAccess?<button type="button" className="profile-identity" disabled={account.mode==='loading'} onClick={account.open}>
    <AccountAvatar name={account.user?name:t('Р')} src={account.user?.avatar}/><span>{name}<small>{account.user?<><span className="profile-account-line">{t('Аккаунт')}</span><span className="profile-account-line">{account.user.provider==='email'?'e-mail':'Google'}</span></>:t('Локальный профиль')}</small></span>
  </button>:<div className="google-account-panel"><AccountProviders/></div>;
}

function DemoGoogleAccountPanel({ profileAccess = false }: { profileAccess?: boolean }) {
  const { profile, updateSettings } = useLearning();
  const [open, setOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  const available = isLocalAccountDemo();
  const signedIn = available && profile.settings.demoAccount === true;
  const name = profile.settings.demoUsername || t('Демо-профиль');
  if (signedIn && !profileAccess) return null;
  const editProfile = () => { setUsername(profile.settings.demoUsername ?? ''); setError(''); setOpen(true); };
  return <>
    {profileAccess ? <button type="button" className="profile-identity" onClick={editProfile}>
      <span className="user-avatar">{signedIn ? name.slice(0, 1).toUpperCase() : t('Р')}</span>
      <span>{signedIn ? name : t('Разработчик')}<small>{signedIn ? t('Демо-профиль') : t('Локальный профиль')}</small></span>
    </button> : <div className="google-account-panel">
    <button type="button" className="google-account-button" disabled={!available} aria-label={t('Войти через Google - демо')} onClick={editProfile}>
      <span className="google-account-logo"><GoogleLogo /></span>
      <span className="google-account-copy"><strong>{t('Войти через Google')}</strong><small>{available ? t('Демо - без подключения к Google') : t('Вход пока недоступен')}</small></span>
    </button>
  </div>}
    <Sheet open={open} className="account-profile-sheet" title={signedIn ? name : t('Выбери свой ник')} onClose={() => setOpen(false)}>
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
