import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ChevronLeft,ChevronRight,Search} from 'lucide-react';
import {accountRequest} from './request';
import {AccountAvatar} from './avatar';
import {Sheet} from '../components/Sheet';
import {Button} from '../components/ui';
import {t,dateLocale} from '../i18n/locale';
import {getCourse} from '../content/catalog';
import {appearanceSettings,accentPalettes} from '../appearance/settings';
import type {Profile} from '../domain/types';
type Member={id:string;provider?:'google'|'email'|'github';username:string|null;activeName?:boolean;avatar?:string|null;lastSeen:number;activity:string;completed:number;attempts:number;passed:number};
type Detail={user:Omit<Member,'completed'|'attempts'|'passed'>;settings:Pick<Profile['settings'],'theme'|'interfaceLanguage'|'fontSize'|'wordWrap'|'editor'|'appearance'>|null;courseId:string|null;dailyGoal:unknown};
export function AccountDirectory({open,onClose,csrf,accountId}:{open:boolean;onClose:()=>void;csrf:string;accountId:string}){
  const [search,setSearch]=useState(''),[offset,setOffset]=useState(0),[members,setMembers]=useState<Member[]>([]),[more,setMore]=useState(false),[selected,setSelected]=useState<Detail|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const active=useRef(false),requestId=useRef(0);
  const load=async(query:string,start:number)=>{
    const id=++requestId.current;setBusy(true);setError('');
    try{const result=await accountRequest<{users:Member[];hasMore?:boolean}>('admin/users',{search:query,offset:start},csrf,accountId);if(active.current&&id===requestId.current){setMembers(result.users);setMore(result.hasMore===true);setOffset(start);setSelected(null);}}
    catch(reason){if(active.current&&id===requestId.current)setError((reason as Error).message);}
    finally{if(active.current&&id===requestId.current)setBusy(false);}
  };
  useEffect(()=>{active.current=open;if(open)void load('',0);return()=>{active.current=false;requestId.current++;};},[open,csrf,accountId]);
  const inspect=async(id:string)=>{
    const revision=++requestId.current;setBusy(true);setError('');
    try{const result=await accountRequest<Detail>('admin/user',{id},csrf,accountId);if(active.current&&revision===requestId.current)setSelected(result);}
    catch(reason){if(active.current&&revision===requestId.current)setError((reason as Error).message);}
    finally{if(active.current&&revision===requestId.current)setBusy(false);}
  };
  const style=selected?.settings?appearanceSettings(selected.settings.appearance):null;
  return <Sheet open={open} title={t('Аккаунты')} onClose={onClose} className="account-directory-sheet">
    {error&&<p role="alert">{t(error)}</p>}
    {selected?<>
      <Button variant="ghost" onClick={()=>setSelected(null)}><ArrowLeft size={18}/>{t('К списку')}</Button>
      <div className="directory-profile"><AccountAvatar name={selected.user.username??'?'} src={selected.user.avatar} large/><div><span className="directory-provider">{selected.user.provider==='email'?'e-mail':selected.user.provider==='google'?'Google':selected.user.provider==='github'?'GitHub':t('Аккаунт')}</span><h3>{selected.user.activeName===false?t('Ник ещё не выбран'):selected.user.username??t('Ник ещё не выбран')}</h3>{selected.user.activeName===false&&<p>{t('Ранее')}: {selected.user.username}</p>}</div></div>
      <dl className="directory-details">
        <dt>{t('Активный курс')}</dt><dd>{selected.courseId?(getCourse(selected.courseId)?.title??selected.courseId):t('Курс не выбран')}</dd>
        <dt>{t('Последняя активность')}</dt><dd>{new Date(selected.user.lastSeen).toLocaleString(dateLocale())}</dd>
        {selected.settings?<>
          <dt>{t('Тема')}</dt><dd>{t(selected.settings.theme==='light'?'Светлая':'Тёмная')}</dd>
          <dt>{t('Акцентный цвет')}</dt><dd>{style?accentPalettes[style.accent].title:'-'}</dd>
          <dt>{t('Язык интерфейса')}</dt><dd>{selected.settings.interfaceLanguage==='en'?'English':'Русский'}</dd>
          <dt>{t('Размер шрифта')}</dt><dd>{selected.settings.fontSize}</dd>
          <dt>{t('Перенос строк')}</dt><dd>{t(selected.settings.wordWrap?'Включён':'Выключен')}</dd>
          <dt>{t('Анимации')}</dt><dd>{t(style?.motion?'Включены':'Выключены')}</dd>
          <dt>{t('Скорость анимаций')}</dt><dd>{t(style?.motionSpeed==='slow'?'Неспешно':style?.motionSpeed==='fast'?'Быстро':'Обычно')}</dd>
          <dt>{t('Звуки')}</dt><dd>{t(style?.sounds.enabled?'Включены':'Выключены')}</dd>
        </>:<><dt>{t('Настройки')}</dt><dd>{t('Ещё не сохранены')}</dd></>}
      </dl>
    </>:<>
      <form className="directory-search" onSubmit={event=>{event.preventDefault();void load(search,0);}}><label>{t('Поиск по нику')}<input type="search" maxLength={24} value={search} onChange={event=>setSearch(event.target.value.replace(/[^\w]/g,''))}/></label><Button type="submit" disabled={busy}><Search size={17}/>{t('Найти')}</Button></form>
      <div className="directory-grid">{members.map(member=><button type="button" className="directory-member" key={member.id} disabled={busy} onClick={()=>void inspect(member.id)}>
        <AccountAvatar name={member.username??'?'} src={member.avatar}/><span><span className="directory-provider">{member.provider==='email'?'e-mail':member.provider==='google'?'Google':member.provider==='github'?'GitHub':t('Аккаунт')}</span><strong>{member.activeName===false?t('Ник ещё не выбран'):member.username??t('Ник ещё не выбран')}</strong>{member.activeName===false&&<small>{t('Ранее')}: {member.username}</small>}<span className="directory-stats"><small>{t('Завершено занятий')}: {member.completed}</small><small>{t('Успешных проверок')}: {member.passed}/{member.attempts}</small></span></span><ChevronRight size={18}/>
      </button>)}</div>
      {!busy&&!members.length&&<p>{t('Аккаунты не найдены')}</p>}
      <div className="directory-pages"><Button variant="secondary" disabled={busy||!offset} onClick={()=>void load(search,Math.max(0,offset-50))}><ChevronLeft size={18}/>{t('Назад')}</Button><Button variant="secondary" disabled={busy||!more} onClick={()=>void load(search,offset+50)}>{t('Далее')}<ChevronRight size={18}/></Button></div>
    </>}
    {busy&&<p role="status">{t('Загружаем аккаунты')}</p>}
  </Sheet>;
}
