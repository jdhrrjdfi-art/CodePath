import {describe,it,expect} from 'vitest';
import {exportedProfile,importedProfile} from './profile-transfer';
import type {Profile} from '../domain/types';
const profile:Profile={version:1,completed:{one:'2026-10-24T12:00:00Z'},attempts:[{lessonId:'one',at:'2026-10-24T12:00:00Z',passed:true,failedTests:[]}],aiConsent:{enabled:true,at:'2026-10-24T12:00:00Z'},settings:{theme:'light',interfaceLanguage:'en',fontSize:20,wordWrap:false,demoAccount:true,demoUsername:'old',cloudSyncAccountId:'private-account',cloudStateRevision:99}};
describe('guest history transfer',()=>{
  it('keeps bounded workspace preferences without copying injected content into portable settings',()=>{
    const settings={...profile.settings,workbench:{version:1,layout:'columns',source:'private draft',apiKey:'placeholder'}};
    const restored=importedProfile({...profile,settings});
    expect(restored.settings.workbench).toEqual({version:1,layout:'columns'});
    expect(exportedProfile({...profile,settings:{...profile.settings,workbench:{version:1,layout:'invalid'} as any}}).settings.workbench).toBeUndefined();
    expect(restored.attempts).toEqual(profile.attempts);
  });
  it('round-trips settings and results without importing account state or AI permission',()=>{
    const restored=importedProfile(JSON.parse(JSON.stringify(exportedProfile(profile))));
    expect(restored.completed).toEqual(profile.completed);expect(restored.attempts).toEqual(profile.attempts);
    expect(restored.settings).toMatchObject({theme:'light',interfaceLanguage:'en',fontSize:20,wordWrap:false});
    expect(restored.settings.cloudSyncAccountId).toBeUndefined();expect(restored.settings.demoAccount).toBeUndefined();expect(restored.aiConsent).toBeUndefined();
  });
  it('supports legacy raw exports while stripping forged authentication fields',()=>{
    const restored=importedProfile({...profile,settings:{...profile.settings,apiKey:'placeholder',admin:true}});
    expect(restored.settings.demoUsername).toBeUndefined();expect('apiKey' in restored.settings).toBe(false);expect('admin' in restored.settings).toBe(false);
  });
  it('rejects malformed history and prototype injection',()=>{
    expect(()=>importedProfile({version:1})).toThrow();
    expect(()=>importedProfile({...profile,completed:{one:'not-a-date'}})).toThrow();
    expect(()=>importedProfile(JSON.parse('{"__proto__":{"admin":true}}'))).toThrow();
  });
});
