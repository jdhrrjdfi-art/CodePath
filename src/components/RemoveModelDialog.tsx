import { useLayoutEffect, useRef } from 'react';
import { useInterfaceLanguage } from '../i18n/locale';
import { exitSurface } from '../appearance/use-exit-presence';

export function RemoveModelDialog({title, cancel, remove}: { title:string; cancel:()=>void; remove:()=>void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const en = useInterfaceLanguage()==='en';
  const closing = useRef(false);
  const cancelExit = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(()=>{
    const el=ref.current!;
    el.showModal();
    return ()=>{cancelExit.current?.();el.close();};
  },[]);
  function close(action:()=>void) {
    if (closing.current) return;
    closing.current=true;
    const el=ref.current!;
    el.inert = true;
    cancelExit.current = exitSurface(el, () => { if (el.isConnected) action(); });
  }
  return <dialog className="remove-model-dialog" ref={ref} aria-labelledby="remove-model-caption"
    onCancel={e=>{e.preventDefault();close(cancel);}} onClick={e=>{
      if(e.target!==e.currentTarget)return;
      const b=e.currentTarget.getBoundingClientRect();
      if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close(cancel);
    }}>
    <h3 id="remove-model-caption">{en?'Delete ':'Удалить '}{title.split(' · ').slice(0,2).join(' ')}?</h3>
    <div className="native-model-actions">
      <button type="button" className="button button-secondary" onClick={()=>close(cancel)}>{en?'Cancel':'Отмена'}</button>
      <button type="button" className="button native-delete" onClick={()=>close(remove)}>{en?'Delete':'Удалить'}</button>
    </div>
  </dialog>;
}
