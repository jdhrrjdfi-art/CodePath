import type {ExerciseVariant, VariantCollection} from '../domain/variants';

// JSON backups may reorder object keys. Arrays (including check rows) retain their order.
function fingerprint(value:unknown):string {
  return JSON.stringify(value,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
}

function joinVariant(local:ExerciseVariant, backup:ExerciseVariant):ExerciseVariant {
  const {attempts:a,help:ah,...identityA}=local;
  const {attempts:b,help:bh,...identityB}=backup;
  // Never attach someone else's answer to a different exercise sharing an ID.
  if(fingerprint(identityA)!==fingerprint(identityB))throw new Error('Некорректный файл истории');
  const help={...bh,...ah,hintLevel:Math.max(ah.hintLevel,bh.hintLevel)};
  for(const k of ['solutionViewedAt','similarExampleViewedAt','relatedSolutionViewedAt'] as const){
    const x=ah[k],y=bh[k];if(x&&y) help[k]=Date.parse(x)<=Date.parse(y)?x:y;
  }
  // An attempt has no independent ID. Match equal copies by occurrence, not just by
  // timestamp: two different solutions can be checked in the same millisecond.
  const counts=new Map<string,number>();
  for(const item of a){const key=fingerprint(item);counts.set(key,(counts.get(key)??0)+1);}
  const added=b.filter(item=>{
    const key=fingerprint(item),count=counts.get(key)??0;
    if(!count)return true;
    counts.set(key,count-1);return false;
  });
  return {...local,help,attempts:[...a,...added].sort((x,y)=>Date.parse(x.at)-Date.parse(y.at))};
}

export function mergeBackupVariants(local?:VariantCollection,backup?:VariantCollection):VariantCollection|undefined {
  for(const collection of [local,backup]){
    if(!collection)continue;
    if(collection.version!==1||!collection.items||Array.isArray(collection.items)||
      !collection.activeByLesson||Array.isArray(collection.activeByLesson)||
      typeof collection.items!=='object'||typeof collection.activeByLesson!=='object'||
      Object.entries(collection.items).some(([id,v])=>v?.id!==id||!Array.isArray(v.attempts)||!v.help))
      throw new Error('Некорректный файл истории');
  }
  if(!local&&!backup)return undefined;
  const items={...local?.items};
  for(const [id,v] of Object.entries(backup?.items??{}))items[id]=Object.hasOwn(items,id)?joinVariant(items[id],v):v;
  // createVariant caps a collection at 200; do not silently trim either device.
  if(Object.keys(items).length>200)throw new Error('Файл истории слишком большой');
  return {version:1,items,activeByLesson:{...backup?.activeByLesson,...local?.activeByLesson}};
}
