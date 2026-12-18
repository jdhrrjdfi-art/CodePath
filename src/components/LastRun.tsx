import {useEffect,useState} from 'react';
import {loadSourceDraft,saveSourceDraft} from '../storage/database';
import {t} from '../i18n/locale';
import {useLearning} from '../state/learning-context';

// Historical output is read-only. It never enters the running VM, checks or tutor.
export function LastRun({language,result,busy}:{language:string;result?:{stdout:string;stderr?:string;error?:string|null}|null;busy:boolean}){
  const [previous,setPrevious]=useState('');
  const {notifyStorageError}=useLearning();
  useEffect(()=>{
    let disposed=false;
    if(busy)return;
    if(result){
      const text=[result.stdout,result.stderr,result.error].filter(Boolean).join('\n').slice(0,64000);
      setPrevious(text);
      void saveSourceDraft(language,'playground-output',text).catch(()=>{if(!disposed)notifyStorageError();});
    }else{
      void loadSourceDraft(language,'playground-output').then(draft=>{
        if(!disposed)setPrevious(draft?.source??'');
      }).catch(()=>{if(!disposed)notifyStorageError();});
    }
    return ()=>{disposed=true;};
  },[language,result,busy,notifyStorageError]);
  return !busy&&!result&&previous?<details className="last-run"><summary>{t('Предыдущий вывод')}</summary><pre>{previous}</pre></details>:null;
}
