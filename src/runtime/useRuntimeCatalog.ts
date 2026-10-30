import { useEffect,useState } from 'react';
import { executionCatalog,type RuntimeCatalog } from './server-execution';
export function useRuntimeCatalog(){
 const [catalog,setCatalog]=useState<RuntimeCatalog|null>(null);
 useEffect(()=>{const controller=new AbortController();void executionCatalog(AbortSignal.any([controller.signal,AbortSignal.timeout(3000)])).then(setCatalog).catch(()=>{});return()=>controller.abort();},[]);
 return catalog;
}
