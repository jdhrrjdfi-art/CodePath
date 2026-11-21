let pending=false;
const listeners=new Set<()=>void>();
const channel=typeof BroadcastChannel!=='undefined'&&typeof window!=='undefined'?new BroadcastChannel('codepath-reset-intent-v1'):null;
function update(value:boolean){pending=value;for(const listener of listeners)listener();}
if(channel)channel.onmessage=event=>{if(typeof event.data==='boolean')update(event.data);};
export const resetPending=()=>pending;
export function setResetPending(value:boolean){update(value);channel?.postMessage(value);}
export function onResetIntent(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};}
