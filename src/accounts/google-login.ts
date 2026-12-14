import {useCallback,useEffect,useRef,useState} from 'react';
import {accountRequest} from './request';
import {isAndroidPreview} from '../platform/environment';
type GoogleApi={initialize:(options:{client_id:string;nonce:string;auto_select:boolean;callback:(value:{credential:string})=>void})=>void;renderButton:(target:HTMLElement,options:Record<string,unknown>)=>void;disableAutoSelect:()=>void};
export const googleApi=()=> (window as unknown as {google?:{accounts?:{id?:GoogleApi}}}).google?.accounts?.id;
let loading:Promise<GoogleApi>|undefined;
function load(){
  if(googleApi())return Promise.resolve(googleApi()!);
  if(!loading)loading=new Promise<GoogleApi>((resolve,reject)=>{
    const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;
    const fail=()=>{
      clearTimeout(timer);
      script.onload=script.onerror=null;
      script.remove();
      loading=undefined;
      reject(new Error('Google не ответил - попробуй позже'));
    };
    const timer=window.setTimeout(fail,20000);
    script.onload=()=>{
      const api=googleApi();
      if(!api)return fail();
      clearTimeout(timer);
      script.onload=script.onerror=null;
      resolve(api);
    };
    script.onerror=fail;
    document.head.append(script);
  });
  return loading;
}
export function useGoogleLogin({enabled,clientId,onLogin}:{enabled:boolean;clientId:string;onLogin:(credential:string,csrf:string)=>Promise<void>}){
  const unsupported=isAndroidPreview();
  const [attempt,setAttempt]=useState(0),[ready,setReady]=useState(false),[error,setError]=useState('');
  const targets=useRef(new Map<HTMLElement, (()=>void)|undefined>()),renderer=useRef<((element:HTMLElement)=>void)|null>(null),login=useRef(onLogin);
  login.current=onLogin;
  const attach=useCallback((element:HTMLElement,onActivate?:()=>void)=>{
    targets.current.set(element,onActivate);renderer.current?.(element);
    return()=>{targets.current.delete(element);element.replaceChildren();};
  },[]);
  const retry=useCallback(()=>{setError('');setAttempt(value=>value+1);},[]);
  useEffect(()=>{
    if(!enabled||!clientId){setReady(false);setError('');return;}
    if(unsupported){setReady(false);setError('Google пока не подключён');return;}
    let active=true,expiresSoon=0,failed=false,submitted=false;
    const abort=new AbortController();
    setReady(false);renderer.current=null;
    for(const target of targets.current.keys())target.replaceChildren();
    // Retry a transient SDK load error once, before issuing any challenge.
    void load().catch(reason=>{
      if(!active||!navigator.onLine)throw reason;
      return load();
    }).then(async api=>{
      if(!active)return;
      const challenge=await accountRequest<{nonce:string;csrf:string}>('challenge',{},undefined,undefined,AbortSignal.any([abort.signal,AbortSignal.timeout(12000)]));
      if(!active)return;
      expiresSoon=Date.now()+600000;
      // Preserve the failed login message until the user tries again.
      api.initialize({client_id:clientId,nonce:challenge.nonce,auto_select:false,callback:response=>{
        if(!active||submitted)return;
        submitted=true;expiresSoon=0;setReady(false);setError('');
        void login.current(response.credential,challenge.csrf).catch(reason=>{if(active){setError(reason.message);setAttempt(value=>value+1);}});
      }});
      renderer.current=target=>{
        target.replaceChildren();
        api.renderButton(target,{type:'icon',theme:document.documentElement.dataset.theme==='dark'?'filled_black':'outline',size:'large',shape:'circle',click_listener:()=>{
          if(!active||!targets.current.has(target))return;
          // Do not replace the callback when focus returns from the popup.
          expiresSoon=Math.max(expiresSoon,Date.now()+60000);
          targets.current.get(target)?.();
        }});
      };
      for(const target of targets.current.keys())renderer.current(target);
      setReady(true);
    }).catch(reason=>{
      if(!active)return;
      failed=true;
      setError(reason instanceof Error ? reason.message : 'Google не ответил - попробуй позже');
    });
    // The login challenge expires after 15 minutes. Closing a popup without
    // choosing an account must not permanently suppress refresh on this tab.
    const refresh=()=>{
      if(!active||document.hidden||!document.hasFocus()||!expiresSoon||Date.now()<expiresSoon)return;
      expiresSoon=0;
      retry();
    };
    const online=()=>{if(active&&failed)retry();};
    const renew=window.setInterval(refresh,30000);
    window.addEventListener('online',online);
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',refresh);
    return()=>{
      active=false;abort.abort();window.clearInterval(renew);renderer.current=null;
      window.removeEventListener('online',online);
      window.removeEventListener('focus',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[enabled,clientId,attempt]);
  return {ready,error,retry,attach,unsupported};
}
