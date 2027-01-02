import {useRef,useState} from 'react';
import {Download,Upload} from 'lucide-react';
import {useLearning} from '../state/learning-context';
import {useAccounts} from '../accounts/account-context';
import {accountRequest} from '../accounts/request';
import {mergeBackupVariants} from '../storage/profile-import-variants';
import {exportedProfile,mergeBackupStudyTime,profileBackupBlob,readProfileBackup} from '../storage/profile-transfer';
import {replaceLocalProfile} from '../storage/database';
import {accountProgress,mergeAccountProgressWithLocal} from '../accounts/progress.js';
import {mergeDynamicLearning} from '../learning/dynamic';
import {saveDeviceJson} from '../ai/android-assistant';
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
      <Button variant="secondary" onClick={async()=>{
        setError('');
        try{
          const name='codepath-progress.json',blob=profileBackupBlob(profile);
          if(window.CodePathDeviceAssistant){
            // Keep the native bridge limit; unlike a fire-and-forget download, show a rejection.
            await saveDeviceJson(name,await blob.text());
          }else{
            const url=URL.createObjectURL(blob);
            try{const link=document.createElement('a');link.href=url;link.download=name;link.click();}
            finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
          }
        }catch(reason){setError(reason instanceof Error?reason.message:'Не удалось скачать историю');}
      }}><Download size={16}/>{t('Скачать историю и настройки')}</Button>
      <Button variant="secondary" disabled={busy||account.mode==='loading'} onClick={()=>input.current?.click()}><Upload size={16}/>{t('Импортировать')}</Button>
      <input ref={input} type="file" accept=".json,application/json" hidden aria-label={t('Файл истории CodePath')} onChange={event=>{
        const file=event.target.files?.[0];event.target.value='';if(!file)return;
        setBusy(true);setError('');
        void (async()=>{
          const expectedId=user.current?.id??null;
          const restored=await readProfileBackup(file);
          if(account.mode==='real'){
            const current=await accountRequest<{user:{id:string}|null}>('me',undefined,undefined,undefined,AbortSignal.timeout(12000)).catch(()=>{throw new Error('Сервис аккаунтов временно недоступен, попробуй позже');});
            if((current.user?.id??null)!==expectedId)throw new Error('Аккаунт изменился во время импорта');
          }
          await replaceLocalProfile(current=>{
            if(!current||(user.current?.id??null)!==expectedId||(bound.current??null)!==expectedId||(current.settings.cloudSyncAccountId??null)!==expectedId)throw new Error('Аккаунт изменился во время импорта');
            const next=mergeAccountProgressWithLocal(restored,accountProgress(current));
            // A history file adds progress; only reset deliberately discards saved work.
            next.dynamicLearning=mergeDynamicLearning(current.dynamicLearning,restored.dynamicLearning);
            next.exerciseVariants=mergeBackupVariants(current.exerciseVariants,restored.exerciseVariants);
            next.activeLearningSeconds=mergeBackupStudyTime(current.activeLearningSeconds,restored.activeLearningSeconds);
            // Imported files never replace session identity, consent or AI setup.
            next.aiConsent=current.aiConsent;next.aiSetup=current.aiSetup;next.aiSetupDemo=current.aiSetupDemo;
            next.settings.cloudSyncAccountId=current.settings.cloudSyncAccountId;
            next.settings.cloudStateRevision=current.settings.cloudStateRevision;
            // Reject an oversized union before writing a history that can no longer be exported.
            exportedProfile(next);
            return next;
          });
        })().catch(reason=>{setError(reason instanceof SyntaxError?'Это не файл истории CodePath':reason.message);setBusy(false);});
      }}/>
    </div>
    {busy&&<progress aria-label={t('Импортировать')}/>}
    {error&&<p role="alert">{t(error)}</p>}
  </>;
}
