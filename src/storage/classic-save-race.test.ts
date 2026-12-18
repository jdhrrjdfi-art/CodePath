import 'fake-indexeddb/auto';
import {IDBFactory} from 'fake-indexeddb';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';

beforeEach(()=>{vi.resetModules();vi.stubGlobal('indexedDB',new IDBFactory());});
afterEach(()=>vi.unstubAllGlobals());
const oldAt='2026-11-20T10:00:00.000Z', firstAt='2026-12-17T18:10:00.000Z', secondAt='2026-12-17T18:11:00.000Z';
const attempt=(lessonId:string,at:string,passed=true)=>({lessonId,at,passed,failedTests:passed?[]:['output']});

it('keeps a completed classic lesson and its attempt when a stale tab saves settings',async()=>{
 const first=await import('./database'),seed=first.createProfile();
 seed.completed['previous-lesson']=oldAt;
 await first.saveProfile(seed);
 vi.resetModules();const second=await import('./database');
 const stale=(await second.loadProfile())!;
 await first.saveLearningProfile({...seed,completed:{'previous-lesson':firstAt,'new-classic-lesson':firstAt},
  attempts:[attempt('new-classic-lesson',firstAt)]});
 const saved=await second.saveLearningProfile({...stale,settings:{...stale.settings,fontSize:21}});
 expect(saved.settings.fontSize).toBe(21);
 expect(saved.completed).toEqual({'previous-lesson':firstAt,'new-classic-lesson':firstAt});
 expect(saved.attempts).toEqual([attempt('new-classic-lesson',firstAt)]);
 expect(await first.loadProfile()).toEqual(saved);
});

it('unions disjoint classic attempts across stale saves without duplicating the shared history',async()=>{
 const tabA=await import('./database'),seed=tabA.createProfile();
 seed.attempts=[attempt('existing',oldAt,false)];
 await tabA.saveProfile(seed);
 vi.resetModules();const tabB=await import('./database');
 const snapshot=(await tabB.loadProfile())!;
 await tabA.saveLearningProfile({...seed,completed:{'first-tab':firstAt},attempts:[...seed.attempts,attempt('first-tab',firstAt)]});
 const result=await tabB.saveLearningProfile({...snapshot,completed:{'second-tab':secondAt},attempts:[...snapshot.attempts,attempt('second-tab',secondAt)]});
 expect(result.completed).toEqual({'first-tab':firstAt,'second-tab':secondAt});
 expect(result.attempts).toEqual([attempt('existing',oldAt,false),attempt('first-tab',firstAt),attempt('second-tab',secondAt)]);
 await tabB.saveLearningProfile(result);
 expect((await tabA.loadProfile())?.attempts).toHaveLength(3);
});

it('does not preserve classic progress across an explicit profile replacement',async()=>{
 const db=await import('./database'),withHistory=db.createProfile();
 withHistory.completed['previous-lesson']=oldAt;
 withHistory.attempts=[attempt('previous-lesson',oldAt)];
 await db.saveProfile(withHistory);
 await db.replaceLocalProfile(db.createProfile());
 vi.resetModules();const reopened=await import('./database');
 const saved=await reopened.loadProfile();
 expect(saved?.completed).toEqual({});
 expect(saved?.attempts).toEqual([]);
});

it('keeps separate classic attempts with the same timestamp without inflating either count',async()=>{
 const db=await import('./database'),initial=db.createProfile();
 const failed=attempt('same-lesson',firstAt,false),passed=attempt('same-lesson',firstAt);
 await db.saveProfile({...initial,attempts:[failed]});
 let saved=await db.saveLearningProfile({...initial,completed:{'same-lesson':firstAt},attempts:[passed]});
 expect(saved.attempts).toEqual([failed,passed]);
 saved=await db.saveLearningProfile(saved);
 expect(saved.attempts).toEqual([failed,passed]);
});

it('a consent-only save still applies only consent when its caller has stale settings and progress',async()=>{
 const db=await import('./database'),stale=db.createProfile();
 const current={...stale,settings:{...stale.settings,fontSize:18},completed:{'previous-lesson':oldAt},
  attempts:[attempt('previous-lesson',oldAt)]};
 await db.saveProfile(current);
 const saved=await db.saveLearningProfile({...stale,settings:{...stale.settings,fontSize:42},aiConsent:{enabled:true,at:firstAt}},'general');
 expect(saved).toEqual({...current,aiConsent:{enabled:true,at:firstAt}});
});
