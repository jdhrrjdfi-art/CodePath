import {setTimeout as sleep} from 'node:timers/promises';
const waitForExit=(child,signal)=>new Promise(resolve=>{
 const done=()=>{child.removeListener('exit',done);child.removeListener('error',done);signal.removeEventListener('abort',done);resolve();};
 child.once('exit',done);child.once('error',done);signal.addEventListener('abort',done,{once:true});
 if(signal.aborted||child.exitCode!==null&&child.exitCode!==undefined||child.signalCode)done();
});

// Reconnect only the private development link. No model requests, application
// restarts, account writes or ownership of pre-existing SSH processes here.
export function superviseTunnel({connect,healthy,pause=(ms,signal)=>sleep(ms,undefined,{signal}),log=()=>{}}){
 const controller=new AbortController(),{signal}=controller;let child=null,finishReady;
 const ready=new Promise(resolve=>{finishReady=resolve;});
 const done=(async()=>{
  let delay=1000;
  while(!signal.aborted){
   try{
    child=await connect({signal});
    if(signal.aborted){child?.kill();child=null;break;}
    finishReady(true);log('ready');delay=1000;
    if(child)await waitForExit(child,signal);
    else while(!signal.aborted&&await healthy())await pause(2000,signal);
   }catch{if(!signal.aborted){finishReady(false);log('unavailable');}}
   finally{child=null;}
   if(!signal.aborted){
    log('reconnecting');
    try{await pause(delay,signal);}catch{if(signal.aborted)break;}
    delay=Math.min(delay*2,30000);
   }
  }
  finishReady(false);
 })();
 return {ready,done,kill(){if(signal.aborted)return;const owned=child;controller.abort();owned?.kill();}};
}
