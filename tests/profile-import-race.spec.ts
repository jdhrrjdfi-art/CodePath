import {test,expect} from '@playwright/test';
import {mockAiSetup} from './onboarding-helpers';
import {seedSyntheticProfile} from './controls-helpers';

const marker='profile-import-race-fixture';
const at='2026-12-17T18:00:00.000Z';

test('keeps a guest lesson saved by another tab immediately before history import commits',async({page})=>{
 test.setTimeout(60000);
 await mockAiSetup(page);
 await page.route('**/api/accounts/**',route=>route.fulfill({json:{configured:false}}));
 await seedSyntheticProfile(page);
 await page.evaluate(async ({marker,at})=>{
  const peer=window.open('about:blank','profile-import-race-peer');
  if(!peer)throw new Error('Could not create the isolated second tab');
  const other=await new Promise<IDBDatabase>((resolve,reject)=>{
   const opening=peer.indexedDB.open('codepath-ai');
   opening.onsuccess=()=>resolve(opening.result);
   opening.onerror=()=>reject(opening.error);
  });
  const fileText=File.prototype.text, transaction=IDBDatabase.prototype.transaction;
  let armed=false;
  File.prototype.text=async function(){
   const text=await fileText.call(this);
   if(this.name==='race-import.json')armed=true;
   return text;
  };
  IDBDatabase.prototype.transaction=function(names,mode,options){
   if(armed&&mode==='readwrite'&&names==='profile'){
    armed=false;
    // IndexedDB schedules this peer transaction before the import's write.
    const write=other.transaction('profile','readwrite'), profiles=write.objectStore('profile');
    const saved=profiles.get('local');
    saved.onsuccess=()=>{
     const profile=saved.result;
     profile.completed['saved-by-second-tab']=at;
     profile.attempts.push({lessonId:'saved-by-second-tab',at,passed:true,failedTests:[]});
     profiles.put(profile,'local');
    };
    write.oncomplete=()=>{localStorage.setItem(marker,'peer committed');other.close();peer.close();};
   }
   return transaction.call(this,names,mode,options);
  };
 },{marker,at});
 const imported={version:1,completed:{'imported-older-lesson':'2026-11-21T10:00:00.000Z'},attempts:[],
  settings:{theme:'light',interfaceLanguage:'en',fontSize:20,wordWrap:true}};
 const nextLoad=page.waitForEvent('load');
 await page.locator('input[type=file][accept=".json,application/json"]').setInputFiles({name:'race-import.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(imported))});
 await nextLoad;
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 const result=await page.evaluate(marker=>new Promise<{marker:string|null,profile:{completed:Record<string,string>,attempts:{lessonId:string}[]}}>((resolve,reject)=>{
  const request=indexedDB.open('codepath-ai');
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result,read=db.transaction('profile').objectStore('profile').get('local');
   read.onerror=()=>reject(read.error);
   read.onsuccess=()=>{resolve({marker:localStorage.getItem(marker),profile:read.result});db.close();};
  };
 }), marker);
 expect(result.marker).toBe('peer committed');
 expect(result.profile.completed).toMatchObject({'imported-older-lesson':imported.completed['imported-older-lesson'],'saved-by-second-tab':at});
 expect(result.profile.attempts.map(attempt=>attempt.lessonId)).toContain('saved-by-second-tab');
});
