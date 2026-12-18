import { useEffect, useRef, useState } from 'react';
import { useAccounts, type ProjectSyncReply } from './account-context';
import { loadProjectLibrary, loadProjectSyncMeta, saveProjectSyncMeta } from '../storage/database';
import { mergeProjectLibrariesForSync, ProjectMergeCapacityError } from '../content/project-sync.mjs';
import { validateProjectLibrary, type ProjectLibrary } from '../learning/projects';

import { t } from '../i18n/locale';

const projectSyncDeadlineMs=12000;
const projectSyncTimeout='Сервер не ответил вовремя. Синхронизация проектов повторится автоматически.';

export function useProjectSync(scope:string,library:ProjectLibrary|null,onRemote:(value:ProjectLibrary,expectedRevision:number)=>Promise<boolean>){
  const account=useAccounts(),latest=useRef({library,onRemote});latest.current={library,onRemote};
  const [status,setStatus]=useState<string|ProjectMergeCapacityError>(''),[history,setHistory]=useState<ProjectSyncReply['history']>([]);
  const synchronize=useRef<()=>Promise<void>>(async()=>{}),inFlight=useRef(false),pending=useRef(false);
  useEffect(()=>{
    if(account.mode!=='real'||!account.user||scope!=='account:'+account.user.id)return;
    const controller=new AbortController();let retry:ReturnType<typeof setTimeout>|undefined;
    const valid=()=>{controller.signal.throwIfAborted();};
    // Every retry starts with a fresh read: a timed-out write may already be saved.
    const request=(body:Record<string,unknown>)=>account.projects(body,AbortSignal.any([controller.signal,AbortSignal.timeout(projectSyncDeadlineMs)]));
    const sync=async()=>{
      if(inFlight.current){pending.current=true;return;}
      if(!latest.current.library)return;
      inFlight.current=true;pending.current=false;
      try{
        const local=await loadProjectLibrary(scope),meta=await loadProjectSyncMeta(scope);valid();
        let remote=await request({action:'read'});valid();
        let merged:ProjectLibrary=local,conflicts=0,acceptedWithoutConflicts=false;
        for(let attempt=0;attempt<3;attempt++){
          const next=await mergeProjectLibrariesForSync(meta.base,local,validateProjectLibrary(remote.library));valid();
          merged=validateProjectLibrary(next.library);conflicts=next.conflicts;
          if(JSON.stringify(merged.projects)===JSON.stringify(remote.library.projects))break;
          remote=await request({action:'write',baseRevision:remote.revision,library:merged});valid();
          if(!remote.conflict){
            acceptedWithoutConflicts=conflicts===0&&JSON.stringify(remote.library.projects)===JSON.stringify(merged.projects);
            break;
          }
          if(attempt===2)throw new Error('Проекты меняются на другом устройстве. Повторим синхронизацию позже');
        }
        valid();
        const current=await loadProjectLibrary(scope);valid();
        const keepAcceptedBase=async()=>{
          valid();
          const same=JSON.stringify(remote.library.projects)===JSON.stringify(local.projects);
          // The server accepted this local snapshot, but the user has not yet
          // seen the independent remote changes. Acknowledge only local data.
          if(same||acceptedWithoutConflicts)await saveProjectSyncMeta(scope,{version:1,remoteRevision:remote.revision,base:same?remote.library:local});
        };
        if(current.revision!==local.revision||latest.current.library?.revision!==local.revision){
          await keepAcceptedBase();pending.current=true;return;
        }
        if(JSON.stringify(current.projects)!==JSON.stringify(merged.projects)){
          merged={...merged,revision:current.revision+1};
          if(!await latest.current.onRemote(merged,current.revision)){await keepAcceptedBase();pending.current=true;return;}
          valid();
        }
        await saveProjectSyncMeta(scope,{version:1,remoteRevision:remote.revision,base:remote.library});valid();
        setHistory(remote.history??[]);setStatus(conflicts?'Синхронизировано. Конфликтующие изменения сохранены отдельными копиями':'Проекты сохранены на сервере');
      }catch(error){if(!controller.signal.aborted)setStatus(error instanceof DOMException&&error.name==='TimeoutError'?projectSyncTimeout:error instanceof ProjectMergeCapacityError?error:(error as Error).message);}
      finally{inFlight.current=false;if(pending.current&&!controller.signal.aborted)retry=setTimeout(()=>void sync(),1200);}
    };
    synchronize.current=sync;void sync();
    const focus=()=>void sync(),interval=setInterval(focus,30000);window.addEventListener('focus',focus);window.addEventListener('online',focus);
    return()=>{controller.abort();clearTimeout(retry);clearInterval(interval);window.removeEventListener('focus',focus);window.removeEventListener('online',focus);synchronize.current=async()=>{};};
  },[scope,account.mode,account.user?.id,account.projects]);
  useEffect(()=>{const timer=setTimeout(()=>void synchronize.current(),1200);return()=>clearTimeout(timer);},[library?.revision]);
  const message=status instanceof ProjectMergeCapacityError
    ? t("Синхронизация приостановлена: в библиотеке максимум 20 проектов. Не хватает мест: {count}. Локальные и серверные версии не перезаписаны. Экспортируй в JSON и проверь копии проектов, которые можно убрать. После освобождения места синхронизация повторится автоматически.").replace('{count}',String(status.additionalSlots)) : status;
  return {status:message,history,readVersion:(revision:number)=>account.projects({action:'read',revision})};
}
