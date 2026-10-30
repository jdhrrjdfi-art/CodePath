import {useRef,useState} from 'react';
import {Download,Upload} from 'lucide-react';
import {useLearning} from '../state/learning-context';
import {useAccounts} from '../accounts/account-context';
import {accountRequest} from '../accounts/request';
import {exportedProfile,importedProfile} from '../storage/profile-transfer';
import {replaceLocalProfile} from '../storage/database';
import {downloadJson} from './Workspace';
import {Button} from './ui';
import {t} from '../i18n/locale';

export function ProfileTransferControls(){
  const {profile}=useLearning(),account=useAccounts();
  const user=useRef(account.user);user.current=account.user;
  const bound=useRef(profile.settings.cloudSyncAccountId);bound.current=profile.settings.cloudSyncAccountId;
  const input=useRef<HTMLInputElement>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  return <>
    <div className="profile-transfer-actions">
      <Button variant="secondary" onClick={()=>{try{downloadJson('codepath-progress.json',exportedProfile(profile));}catch(reason){setError(reason instanceof Error?reason.message:'Не удалось скачать историю');}}}><Download size={16}/>{t('Скачать историю и настройки')}</Button>
      <Button variant="secondary" disabled={Boolean(account.user||profile.settings.cloudSyncAccountId)||busy||account.mode==='loading'} onClick={()=>input.current?.click()}><Upload size={16}/>{t('Импортировать')}</Button>
      <input ref={input} type="file" accept=".json,application/json" hidden aria-label={t('Файл истории CodePath')} onChange={event=>{
        const file=event.target.files?.[0];event.target.value='';if(!file)return;
        setBusy(true);setError('');
        void (async()=>{
          if(file.size>2000000)throw new Error('Файл истории слишком большой');
          const restored=importedProfile(JSON.parse(await file.text()));
          if(user.current||bound.current)throw new Error('Импорт доступен в гостевом режиме');
          if(account.mode==='real'){
            const current=await accountRequest<{user:unknown}>('me');
            if(current.user)throw new Error('Импорт доступен в гостевом режиме');
          }
          restored.aiConsent=profile.aiConsent;
          await replaceLocalProfile(restored);
        })().catch(reason=>{setError(reason instanceof SyntaxError?'Это не файл истории CodePath':reason.message);setBusy(false);});
      }}/>
    </div>
    <p className="settings-small-print">{t(account.user?'Настройки и прогресс сохраняются в аккаунте автоматически':'Без аккаунта можно сохранить историю и настройки в файл и импортировать их на другом устройстве')}</p>
    <p className="settings-small-print">{t('Файл переносит профиль обучения, но не выполняет вход в аккаунт - черновики редактора сохраняются отдельно')}</p>
    {error&&<p role="alert">{t(error)}</p>}
  </>;
}
