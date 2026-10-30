export async function accountRequest<T>(path:string,body?:unknown,csrf?:string,accountId?:string,signal?:AbortSignal):Promise<T>{
  const response=await fetch('/api/accounts/'+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',signal,headers:body===undefined?undefined:{'Content-Type':'application/json',...(csrf?{'X-CodePath-Csrf':csrf}:{}),...(accountId?{'X-CodePath-Account-Id':accountId}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  let result;
  try { result=await response.json(); }
  catch {
    if(signal?.aborted)throw signal.reason;
    throw new Error('Сервис аккаунтов временно недоступен, попробуй позже');
  }
  if(!response.ok)throw new Error(typeof result.error==='string'?result.error:'Сервис аккаунтов временно недоступен');
  return result;
}
