import { useEffect, useRef, useState } from 'react';
import { LiveDebugger, type DebugState } from '../runtime/live-debugger';
import type { ExecutionInput } from '../runtime/server-execution';
import { Button } from './ui';
import { t, useInterfaceLanguage } from '../i18n/locale';
import { useLearning } from '../state/learning-context';

export function LiveDebuggerPanel({project,onSelectFile,onActiveChange,disabled=false}:{project:ExecutionInput;onSelectFile?:(file:string)=>void;onActiveChange?:(active:boolean)=>void;disabled?:boolean}){
  useInterfaceLanguage();
  const {profile}=useLearning();
  const scope=profile.settings.cloudSyncAccountId??'guest';
  const [state,setState]=useState<DebugState|null>(null),[error,setError]=useState(''),[lines,setLines]=useState(''),[busy,setBusy]=useState(false),[frameIndex,setFrameIndex]=useState(0);
  const active=useRef<LiveDebugger|null>(null),request=useRef<AbortController|null>(null),generation=useRef(0);
  const activity=useRef(onActiveChange);activity.current=onActiveChange;
  const signature=JSON.stringify(project);
  useEffect(()=>{generation.current++;request.current?.abort();void active.current?.close();active.current=null;activity.current?.(false);setState(null);setError('');setBusy(false);setFrameIndex(0);return()=>{generation.current++;request.current?.abort();void active.current?.close();activity.current?.(false);};},[signature,scope]);
  function breakpoints(){const result=lines.trim()?lines.split(',').map(value=>Number(value.trim())):[];if(result.length>100||new Set(result).size!==result.length||result.some(line=>!Number.isInteger(line)||line<1||line>project.files[project.entry].split('\n').length))throw new Error(t('Укажи номера строк через запятую'));return result;}
  async function start(){
    if(disabled||busy||active.current)return;const current=++generation.current,controller=new AbortController(),client=new LiveDebugger();request.current=controller;active.current=client;activity.current?.(true);setBusy(true);setError('');
    try{
      let next=await client.start(project,breakpoints(),controller.signal);
      if(current===generation.current)setBusy(false);
      while(!controller.signal.aborted&&current===generation.current){
        const snapshot=next;setState(previous=>previous?.id===snapshot.id&&previous.version>snapshot.version?previous:snapshot);setFrameIndex(index=>Math.min(index,Math.max(0,snapshot.frames.length-1)));
        if(next.state==='terminated')break;
        await new Promise<void>(resolve=>{const timer=setTimeout(finish,next.state==='paused'?1000:350);function finish(){clearTimeout(timer);controller.signal.removeEventListener('abort',finish);resolve();}controller.signal.addEventListener('abort',finish,{once:true});});
        controller.signal.throwIfAborted();next=await client.read(controller.signal);
      }
    }catch(problem){if(!controller.signal.aborted&&current===generation.current)setError((problem as Error).message);}
    finally{await client.close();if(current===generation.current){active.current=null;activity.current?.(false);setBusy(false);setState(previous=>previous?{...previous,state:'terminated',frames:[]}:previous);}}
  }
  async function command(name:string){
    if(!active.current||!request.current||busy)return;const current=generation.current;setBusy(true);setError('');
    try{const next=await active.current.command(name,request.current.signal,name==='breakpoints'?breakpoints():undefined);if(current===generation.current)setState(previous=>previous?.id===next.id&&previous.version>next.version?previous:next);}
    catch(problem){if(current===generation.current&&!request.current?.signal.aborted)setError((problem as Error).message);}
    finally{if(current===generation.current)setBusy(false);}
  }
  const frame=state?.frames[frameIndex],paused=state?.state==='paused';
  return <details className="live-debugger panel"><summary>{t('Живой отладчик')} · {project.language}</summary>
    <p>{t('Программа действительно останавливается. Можно менять точки останова, выполнять шаги и смотреть стек с переменными')}</p>
    <label>{t('Точки останова: номера строк через запятую')}<input value={lines} onChange={event=>setLines(event.target.value)} placeholder="3, 7" inputMode="text"/></label>
    <div className="action-group"><Button onClick={()=>void start()} disabled={disabled||busy||Boolean(active.current)}>{t('Начать отладку')}</Button><Button variant="secondary" disabled={!paused||busy} onClick={()=>void command('breakpoints')}>{t('Применить точки останова')}</Button></div>
    {state&&<><p role="status">{t(state.state==='paused'?'Программа приостановлена':state.state==='running'?'Программа выполняется':state.state==='queued'?'Ожидаем исполнитель':'Сеанс завершён')}</p>
      <div className="action-group">{[['continue','Продолжить'],['next','Шаг с обходом'],['stepIn','Шаг внутрь'],['stepOut','Шаг наружу']].map(([name,label])=><Button key={name} variant="secondary" disabled={!paused||busy} onClick={()=>void command(name)}>{t(label)}</Button>)}<Button variant="secondary" disabled={!active.current} onClick={()=>{request.current?.abort();void active.current?.close();setState(previous=>previous?{...previous,state:'terminated',reason:'canceled',frames:[]}:previous);}}>{t('Завершить отладку')}</Button></div>
      {paused&&<><label>{t('Стек вызовов')}<select value={frameIndex} onChange={event=>{const index=Number(event.target.value);setFrameIndex(index);const selected=state.frames[index];if(selected)onSelectFile?.(selected.file);}}>{state.frames.map((item,index)=><option key={index} value={index}>{item.name} · {item.file}:{item.line}</option>)}</select></label>{frame&&<table><caption>{frame.file}:{frame.line}</caption><thead><tr><th>{t('Имя')}</th><th>{t('Тип')}</th><th>{t('Значение')}</th></tr></thead><tbody>{frame.variables.map(variable=><tr key={variable.name}><th scope="row">{variable.name}</th><td>{variable.type}</td><td><code>{variable.value}</code></td></tr>)}</tbody></table>}</>}
      {(state.stdout||state.stderr||state.error)&&<pre>{state.stdout+state.stderr+(state.error??'')}</pre>}
    </>}{error&&<p role="alert">{error}</p>}<p>{t('Сеанс завершится после двух минут бездействия или пяти минут работы. Изменение кода останавливает отладку')}</p>
  </details>;
}
