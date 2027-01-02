import {useEffect,useRef,useState} from 'react';
import {Pencil} from 'lucide-react';
import {AccountAvatar,avatarFromFile} from './avatar';
import {accountRequest} from './request';
import type {AccountUser} from './account-context';
import {t} from '../i18n/locale';

export function ProfileIdentityEditor({user,csrf,onChange,onError}:{user:AccountUser;csrf:string;onChange:(user:AccountUser)=>void;onError:(error:string)=>void}){
  const [nickname,setNickname]=useState(user.username??'');
  const [editing,setEditing]=useState(!user.username);
  const [availability,setAvailability]=useState<'idle'|'checking'|'available'|'taken'|'error'>('idle');
  const [saving,setSaving]=useState(false),[uploading,setUploading]=useState(false),[nicknameError,setNicknameError]=useState('');
  const file=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    if(!editing)return;
    if(!/^[A-Za-z0-9_]{3,24}$/.test(nickname)){setAvailability('idle');return;}
    const controller=new AbortController();
    setAvailability('checking');
    const timer=window.setTimeout(()=>{
      void accountRequest<{available:boolean}>('username/check',{username:nickname},csrf,user.id,controller.signal)
        .then(result=>{if(!controller.signal.aborted)setAvailability(result.available?'available':'taken');})
        .catch(()=>{if(!controller.signal.aborted)setAvailability('error');});
    },250);
    return()=>{window.clearTimeout(timer);controller.abort();};
  },[nickname,editing,csrf,user.id]);
  const save=async()=>{
    if(saving||availability!=='available')return;
    setSaving(true);setNicknameError('');onError('');
    try{const result=await accountRequest<{user:AccountUser}>('username',{username:nickname},csrf,user.id);onChange(result.user);setEditing(false);}
    catch(reason){setNicknameError(reason instanceof Error?reason.message:'Не удалось сохранить ник');}
    finally{setSaving(false);}
  };
  const onboarding=!user.username;
  return <div className={'profile-identity-editor'+(onboarding?' profile-onboarding':'')} data-private>
    {onboarding&&<div className="profile-onboarding-heading"><h2>{t('Выбери свой ник')}</h2><p>{t('Так тебя будут видеть в CodePath')}</p></div>}
    {!onboarding&&<><button type="button" className="profile-avatar-edit" disabled={uploading} aria-label={t('Изменить фотографию')} onClick={()=>file.current?.click()}><AccountAvatar name={nickname||'?'} src={user.avatar} large/><span className="profile-avatar-pencil"><Pencil size={21}/></span></button>
    <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label={t('Фотография профиля')} onChange={event=>{const selected=event.target.files?.[0];event.target.value='';if(!selected)return;setUploading(true);onError('');void avatarFromFile(selected).then(avatar=>accountRequest<{user:AccountUser}>('avatar',{avatar},csrf,user.id)).then(result=>onChange(result.user)).catch(reason=>onError(reason.message)).finally(()=>setUploading(false));}}/></>}
    {editing?<form className="profile-name-form" onSubmit={event=>{event.preventDefault();void save();}}><label htmlFor="profile-nickname">{onboarding?t('Имя пользователя'):<span className="visually-hidden">{t('Имя пользователя')}</span>}</label><span className="username-field"><span aria-hidden="true">@</span><input id="profile-nickname" autoFocus type="text" autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={24} value={nickname} onChange={event=>{setNickname(event.target.value.replace(/^@+/,''));setNicknameError('');}}/></span><span className={'profile-name-status '+(availability==='available'?'is-available':availability==='taken'||nicknameError?'is-taken':'')} role="status" aria-live="polite">{nicknameError||(!nickname?'':nickname.length<3?t('От 3 до 24 символов: латинские буквы, цифры и подчёркивание'):availability==='available'?t('Ник свободен'):availability==='taken'?t('Ник занят'):availability==='checking'?t('Проверяем…'):availability==='error'?t('Не удалось проверить ник'):t('От 3 до 24 символов: латинские буквы, цифры и подчёркивание'))}</span><div className="profile-name-actions"><button className="button button-primary" type="submit" disabled={saving||availability!=='available'}>{t(saving?'Сохраняем…':onboarding?'Продолжить':'Сохранить')}</button>{!onboarding&&<button className="account-inline-action" type="button" onClick={()=>{setNickname(user.username??'');setEditing(false);}}>{t('Отмена')}</button>}</div></form>:<div className="profile-name-display"><strong>@{user.username}</strong><button type="button" className="profile-name-edit" aria-label={t('Изменить ник')} onClick={()=>{setNickname(user.username??'');setEditing(true);}}><Pencil size={19}/></button></div>}
  </div>;
}
