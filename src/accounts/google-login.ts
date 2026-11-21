import {useCallback,useEffect,useRef,useState} from 'react';
import {accountRequest} from './request';
import {isAndroidSharedServer} from '../platform/environment';
type GoogleApi={initialize:(options:{client_id:string;nonce:string;auto_select:boolean;callback:(value:{credential:string})=>void})=>void;renderButton:(target:HTMLElement,options:Record<string,unknown>)=>void;disableAutoSelect:()=>void};
export const googleApi=()=> (window as unknown as {google?:{accounts?:{id?:GoogleApi}}}).google?.accounts?.id;
let loading:Promise<GoogleApi>|undefined;
function load(){
  if(googleApi())return Promise.resolve(googleApi()!);
  if(!loading)loading=new Promise<GoogleApi>((resolve,reject)=>{
    const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;
    const timer=window.setTimeout(()=>{script.remove();loading=undefined;reject(new Error('Google не ответил - попробуй позже'));},20000);
    script.onload=()=>{window.clearTimeout(timer);const api=googleApi();if(api)resolve(api);else{loading=undefined;reject(new Error('Google не ответил - попробуй позже'));}};
    script.onerror=()=>{window.clearTimeout(timer);script.remove();loading=undefined;reject(new Error('Google не ответил - попробуй позже'));};
    document.head.append(script);
  });
  return loading;
}
export function useGoogleLogin({enabled,clientId,onLogin}:{enabled:boolean;clientId:string;onLogin:(credential:string,csrf:string)=>Promise<void>}){
  const unsupported=isAndroidSharedServer();
  const [attempt,setAttempt]=useState(0),[ready,setReady]=useState(false),[error,setError]=useState('');
  const targets=useRef(new Map<HTMLElement, (()=>void)|undefined>()),renderer=useRef<((element:HTMLElement)=>void)|null>(null),login=useRef(onLogin);
  login.current=onLogin;
  const attach=useCallback((element:HTMLElement,onActivate?:()=>void)=>{
    targets.current.set(element,onActivate);renderer.current?.(element);
    return()=>{targets.current.delete(element);element.replaceChildren();};
  },[]);
  const retry=useCallback(()=>{setError('');setAttempt(value=>value+1);},[]);
  useEffect(()=>{
    if(!enabled)return;
    if(unsupported){setReady(false);setError('В этой APK вход Google ещё не подключён. Для аккаунта Google используй веб-версию.');return;}
    let active=true,popup=false;
    const abort=new AbortController();
    setReady(false);renderer.current=null;
    for(const target of targets.current.keys())target.replaceChildren();
    void load().then(async api=>{
      if(!active)return;
      const challenge=await accountRequest<{nonce:string;csrf:string}>('challenge',{},undefined,undefined,abort.signal);
      if(!active)return;
      api.initialize({client_id:clientId,nonce:challenge.nonce,auto_select:false,callback:response=>{
        if(!active)return;popup=false;setReady(false);setError('');
        void login.current(response.credential,challenge.csrf).catch(reason=>{if(active){setError(reason.message);setAttempt(value=>value+1);}});
      }});
      renderer.current=target=>{
        target.replaceChildren();
        api.renderButton(target,{type:'icon',theme:'outline',size:'large',shape:'circle',click_listener:()=>{
          if(!active||!targets.current.has(target))return;
          popup=true;
          targets.current.get(target)?.();
        }});
      };
      for(const target of targets.current.keys())renderer.current(target);
      setReady(true);
    }).catch(reason=>{if(active)setError(reason.message);});
    const renew=window.setInterval(()=>{if(active&&!popup&&document.visibilityState==='visible')setAttempt(value=>value+1);},600000);
    return()=>{active=false;abort.abort();window.clearInterval(renew);renderer.current=null;};
  },[enabled,clientId,attempt]);
  return {ready,error,retry,attach,unsupported};
}
